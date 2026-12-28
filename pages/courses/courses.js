// 课程列表。学习通走 backclazzdata，雨课堂只列「正在上课」的课堂。
// 对应原工程 lib/pages/courses/list.dart。

const store = require('../../utils/store');
const log = require('../../utils/log');
const cxCourse = require('../../api/chaoxing-course');
const yuketang = require('../../api/yuketang');
const day = require('../../utils/day');

// 课程卡首字母色块：同一门课颜色固定，列表一眼能分辨
const TINTS = [
  'linear-gradient(135deg,#6d9bff,#3b6bff)',
  'linear-gradient(135deg,#7ad3a3,#22a06b)',
  'linear-gradient(135deg,#ffb37a,#f2762e)',
  'linear-gradient(135deg,#b18cff,#7c5cff)',
  'linear-gradient(135deg,#ff9bb3,#e8437a)',
  'linear-gradient(135deg,#6fd0e0,#1490a6)',
];

function tintOf(text) {
  const name = String(text || '课');
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) sum += name.charCodeAt(i);
  return TINTS[sum % TINTS.length];
}

function decorate(list) {
  return (list || []).map((c) =>
    Object.assign({}, c, {
      initial: String(c.name || '课').trim().slice(0, 1),
      tint: tintOf(c.name),
    })
  );
}

Page({
  data: {
    hi: null,
    initial: '课',
    platform: 'chaoxing',
    platformLabel: '学习通',
    user: null,
    courses: [],
    loading: false,
    error: '',
    lastRefresh: '',
    rcServer: 'yuketang',
  },

  onLoad() {
    this.refreshHi();
    this.loadCourses();
  },

  onShow() {
    this.refreshHi();
  },

  // 问候卡：日期 / 星期 / 今天什么日子 / 一句祝福，按本地时间实时算
  refreshHi() {
    this.setData({ hi: day.getDayInfo() });
  },

  syncAvatar(user) {
    const name = String((user && user.name) || '').trim();
    const initial = name ? name.slice(-1) : '课';
    if (this.data.initial !== initial) this.setData({ initial: initial });
  },

  onPullDownRefresh() {
    this.loadCourses().then(() => wx.stopPullDownRefresh());
  },

  async loadCourses() {
    const user = store.getCurrentUser();
    if (!user) {
      this.setData({ error: '未登录，请先返回首页添加账号' });
      return;
    }

    this.setData({
      loading: true,
      error: '',
      user: user,
      platform: user.platform,
      platformLabel: user.platform === 'yuketang' ? '雨课堂' : '学习通',
    });
    this.syncAvatar(user);

    try {
      if (user.platform === 'yuketang') {
        const courses = await yuketang.getOnLessonCourses(user.uid);
        this.setData({
          courses: decorate(courses),
          loading: false,
          error: courses ? '' : '获取雨课堂课程失败，请确认登录状态',
          lastRefresh: this.nowText(),
        });
      } else {
        const courses = await cxCourse.getCourses(user.uid);
        this.setData({
          courses: decorate(courses),
          loading: false,
          error: courses ? '' : '获取课程失败，登录可能已失效',
          lastRefresh: this.nowText(),
        });
      }
    } catch (e) {
      log.error('加载课程异常', e && e.message);
      this.setData({ loading: false, error: '加载异常：' + (e && e.message ? e.message : e) });
    }
  },

  nowText() {
    const d = new Date();
    const p = (n) => (n < 10 ? '0' + n : '' + n);
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  },

  onTapCourse(e) {
    const index = e.currentTarget.dataset.index;
    const course = this.data.courses[index];
    if (!course) return;

    if (this.data.platform === 'yuketang') {
      wx.showActionSheet({
        itemList: ['进入 PPT 课堂', '扫码签到', '位置签到'],
        success: (res) => {
          if (res.tapIndex === 0) {
            this.openPpt(course);
          } else if (res.tapIndex === 1) {
            wx.navigateTo({ url: '/pages/rcSign/rcSign?mode=scan' });
          } else {
            wx.navigateTo({
              url:
                '/pages/rcSign/rcSign?mode=location&lessonId=' +
                (course.lessonId || '') +
                '&title=' +
                encodeURIComponent(course.name || ''),
            });
          }
        },
      });
      return;
    }

    const url =
      '/pages/actives/actives?courseId=' +
      course.courseId +
      '&classId=' +
      course.classId +
      '&cpi=' +
      encodeURIComponent(course.cpi || '') +
      '&name=' +
      encodeURIComponent(course.name || '');
    wx.navigateTo({ url: url });
  },

  openPpt(course) {
    if (!course.lessonId) {
      wx.showToast({ title: '这堂课没有 lessonId', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url:
        '/pages/ppt/ppt?lessonId=' +
        course.lessonId +
        '&title=' +
        encodeURIComponent(course.name || '课堂'),
    });
  },

  // 单门课的设置：签到位置 + 预存签到照片（对应 Flutter 版 courses/settings.dart）
  onCourseSettings(e) {
    const index = e.currentTarget.dataset.index;
    const course = this.data.courses[index];
    if (!course) return;
    wx.navigateTo({
      url:
        '/pages/courseSettings/courseSettings?courseId=' +
        encodeURIComponent(course.courseId || '') +
        '&courseName=' +
        encodeURIComponent(course.name || ''),
    });
  },

  goSettings() {
    wx.navigateTo({ url: '/pages/settings/settings' });
  },
});
