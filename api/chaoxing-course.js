// 学习通课程与活动列表。
// 对应原工程 lib/api/course.dart 的 CXCourseApi + lib/models/course.dart / active.dart。

const http = require('../utils/http');
const store = require('../utils/store');
const K = require('../utils/const');
const log = require('../utils/log');

const BASE_MOOC = 'https://mooc1-api.chaoxing.com';
const BASE_MOBILE = 'https://mobilelearn.chaoxing.com';

function headers(userId) {
  return K.chaoxingHeaders(store.getUniqueId());
}

/**
 * 课程列表。
 * 只有 content.course 存在、且 content.state == 0（进行中）的课程才会保留。
 */
async function getCourses(userId) {
  const res = await http.request({
    url: BASE_MOOC + '/mycourse/backclazzdata',
    params: { view: 'json', getTchClazzType: 1, mcode: '' },
    headers: headers(userId),
    userId: userId,
  });

  if (!res.ok || !res.data || res.data.result !== 1) {
    log.warn('获取课程列表失败', res.data || res.error);
    return null;
  }

  const channels = res.data.channelList || [];
  const courses = [];
  channels.forEach((channel) => {
    const content = channel && channel.content;
    if (!content || !content.course || !content.course.data || !content.course.data.length) return;
    const courseData = content.course.data[0];
    courses.push({
      courseId: String(courseData.id),
      classId: String(content.id),
      cpi: content.cpi === undefined || content.cpi === null ? '' : String(content.cpi),
      image: courseData.imageurl || '',
      name: courseData.name || '未知课程',
      teacher: courseData.teacherfactor || '未知教师',
      note: content.name || '',
      schools: courseData.schools || '',
      state: content.state === 0,
      beginDate: content.beginDate || '',
      endDate: content.endDate || '',
    });
  });

  return courses.filter((c) => c.state);
}

// 加入课程时间，任务活动列表的必需参数
async function getJoinClassTime(userId, courseId, classId, cpi) {
  const user = store.getAccountById(userId);
  const res = await http.request({
    url: BASE_MOOC + '/gas/clazzperson',
    params: {
      courseid: courseId,
      clazzid: classId,
      userid: user ? user.uid : '',
      personid: cpi,
      view: 'json',
      fields: 'clazzid,popupagreement,personid,clazzname,createtime',
    },
    headers: headers(userId),
    userId: userId,
  });

  if (!res.ok || !res.data || !res.data.data || !res.data.data.length) return '';
  return res.data.data[0].createtime || '';
}

// 任务活动列表（App 接口，带 inf_enc 签名）
async function getTaskActivityList(userId, courseId, classId, cpi, joinClassTime) {
  const params = {
    courseId: courseId,
    classId: classId,
    uid: userId,
    cpi: cpi,
    joinclasstime: joinClassTime,
  };
  const signed = Object.assign({}, params, K.encParams(params));

  const res = await http.request({
    url: BASE_MOBILE + '/ppt/activeAPI/taskactivelist',
    params: signed,
    headers: headers(userId),
    userId: userId,
  });
  if (!res.ok || !res.data) {
    log.warn('获取任务活动列表失败', res.data || res.error);
    return null;
  }
  return res.data;
}

// extraInfo 有时是对象，有时是 JSON 字符串，统一成对象，方便页面直接取字段
function normalizeExtras(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  const text = String(value).trim();
  if (text.charAt(0) !== '{') return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

// 任务活动列表（Web 接口，能拿到 otherId / nameFour）
async function getTaskActivityListWeb(userId, courseId, classId) {
  const res = await http.request({
    url: BASE_MOBILE + '/v2/apis/active/student/activelist',
    params: {
      fid: '0',
      courseId: courseId,
      classId: classId,
      showNotStartedActive: '0',
      _: String(Date.now()),
    },
    headers: headers(userId),
    userId: userId,
  });
  if (!res.ok || !res.data) {
    log.warn('获取 Web 活动列表失败', res.data || res.error);
    return null;
  }
  return res.data;
}

// 时间戳格式化成「今天 14:32」这类文本
function formatTime(ms) {
  const n = Number(ms) || 0;
  if (!n) return '';
  const d = new Date(n);
  const p = (x) => (x < 10 ? '0' + x : '' + x);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const time = p(d.getHours()) + ':' + p(d.getMinutes());
  if (sameDay) return time;
  return d.getMonth() + 1 + '月' + d.getDate() + '日 ' + time;
}

/**
 * 合并两个活动列表。
 * App 接口给活动主体，Web 接口补 otherId（签到方式）和 nameFour（描述）。
 */
async function getActiveList(userId, courseId, classId, cpi) {
  const joinClassTime = (await getJoinClassTime(userId, courseId, classId, cpi)) || '';
  const results = await Promise.all([
    getTaskActivityList(userId, courseId, classId, cpi, joinClassTime),
    getTaskActivityListWeb(userId, courseId, classId),
  ]);

  const taskData = results[0];
  const webData = results[1];
  if (!taskData || !webData || !webData.data) return null;

  const webList = (webData.data.activeList || []).slice();
  const webMap = {};
  webList.forEach((item) => {
    webMap[String(item.id)] = item;
  });

  const list = [];
  (taskData.activeList || []).forEach((raw) => {
    const type = Number(raw.activeType) || 0;
    const active = {
      id: String(raw.id),
      type: type,
      typeLabel: K.activeTypeLabel(type),
      name: raw.nameOne || '',
      description: raw.nameTwo || '',
      startTime: raw.startTime || 0,
      timeText: formatTime(raw.startTime),
      url: raw.url || '',
      attendNum: raw.attendNum || 0,
      status: raw.status === 1,
      extras: normalizeExtras(raw.extraInfo),
      signType: null,
    };

    const other = webMap[active.id];
    if (other) {
      if (active.status && !active.description) {
        active.description = other.nameFour || '';
      }
      if (type === 2 || type === 74 || type === 54) {
        if (other.otherId !== undefined && other.otherId !== null) {
          active.signType = K.signTypeFromIndex(parseInt(other.otherId, 10));
        }
      }
    }
    list.push(active);
  });

  return list;
}

module.exports = {
  BASE_MOOC: BASE_MOOC,
  BASE_MOBILE: BASE_MOBILE,
  getCourses: getCourses,
  getJoinClassTime: getJoinClassTime,
  getTaskActivityList: getTaskActivityList,
  getTaskActivityListWeb: getTaskActivityListWeb,
  getActiveList: getActiveList,
  formatTime: formatTime,
};
