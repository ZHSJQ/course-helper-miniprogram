// 雨课堂：登录、课程、签到（扫码 / 位置 / 一键）、PPT 与答题。
// 对应原工程 lib/api/login.dart（RCLoginApi）、lib/api/course.dart（RCCourseApi）。

const http = require('../utils/http');
const store = require('../utils/store');
const settings = require('../utils/settings');
const K = require('../utils/const');
const log = require('../utils/log');

function baseUrl() {
  const server = settings.get('rcServer') || 'yuketang';
  return K.RC_SERVERS[server] || K.RC_SERVERS.yuketang;
}

function headers(userId, extra) {
  const h = K.rainClassroomHeaders(store.getUniqueId());
  h['content-type'] = 'application/json';
  return Object.assign(h, extra || {});
}

function token(userId) {
  const t = store.getRCToken(userId);
  if (!t) return { bearer: '', lessonToken: '', lessonId: '' };
  return {
    bearer: t.bearer || '',
    lessonToken: t.lessonToken || '',
    lessonId: t.lessonId || '',
  };
}

function saveToken(userId, patch) {
  const old = token(userId);
  store.setRCToken(userId, Object.assign({}, old, patch || {}));
}

// ------------------------------------------------------------ 登录

/**
 * 账号密码登录。
 * loginType: 2 = 密码登录（手机号或邮箱），3 = 短信验证码登录。
 * ticket / rand 来自腾讯防水墙，小程序里没有实现，传空尝试。
 */
async function login(loginType, account, passwordOrCode, ticket, rand) {
  const json = {
    type: loginType,
    phoneNumber: '',
    password: '',
    email: '',
    code: '',
    pushDeviceId: store.getUniqueId(),
    ticket: ticket || '',
    rand: rand || '',
  };

  if (loginType === 2) {
    json.password = passwordOrCode;
    if (account.indexOf('@') >= 0) {
      json.email = account;
    } else {
      json.type = 1;
      json.phoneNumber = account;
    }
  } else if (loginType === 3) {
    json.phoneNumber = account;
    json.code = passwordOrCode;
  }

  const res = await http.request({
    url: baseUrl() + '/api/v3/user/login/app',
    method: 'POST',
    body: json,
    bodyType: 'json',
    headers: headers(''),
    userId: '',
  });

  if (!res.ok || !res.data) return { ok: false, code: -1, message: res.error || '网络失败' };
  if (res.data.code === 0) return { ok: true, data: res.data.data };
  return { ok: false, code: res.data.code, message: res.data.msg || res.data.message || '' };
}

// 发送短信验证码（需要防水墙 ticket，小程序通常不可用）
async function sendCode(phone, ticket, rand) {
  const res = await http.request({
    url: baseUrl() + '/api/v3/user/code/send',
    method: 'POST',
    body: { phoneNumber: phone, email: '', ticket: ticket || '', rand: rand || '' },
    bodyType: 'json',
    headers: headers(''),
    userId: '',
  });
  if (!res.ok) return null;
  return res.data;
}

// 扫码登录：拿二维码（pre-info 返回 qrContent / qrImage / token）
async function getLoginQRCode() {
  // 必须 GET：这个接口用 POST 会回 405（实测）。
  const res = await http.request({
    url: baseUrl() + '/api/v3/user/login/pre-info',
    method: 'GET',
    headers: headers(''),
    userId: '',
    timeout: 20000,
  });
  if (!res.ok || !res.data || res.data.code !== 0) {
    log.warn(
      '雨课堂 pre-info 失败：' + baseUrl() + ' status=' + (res.statusCode || 0) +
        ' body=' + String(res.raw || res.error || '').replace(/\s+/g, ' ').slice(0, 120)
    );
    return null;
  }
  const d = res.data.data || {};
  let image = d.qrImage || '';
  if (image && image.indexOf('data:') !== 0 && image.indexOf('http') !== 0) {
    image = 'data:image/png;base64,' + image;
  }
  return { token: d.token || '', image: image, content: d.qrContent || '' };
}

// 扫码登录：长轮询，服务端 30 秒后才回，超时返回 false
async function loginQRCode(token) {
  const res = await http.request({
    url: baseUrl() + '/api/v3/user/login',
    method: 'POST',
    body: { token: token },
    bodyType: 'json',
    headers: headers(''),
    timeout: 32000,
    userId: '',
  });
  if (!res.ok || !res.data) return { ok: false };
  if (res.data.code === 0) return { ok: true, data: res.data.data };
  return { ok: false, code: res.data.code, message: res.data.msg || '' };
}

// ------------------------------------------------ 扫码登录（微信开放平台）
// 与「浏览器里能登进去」的是同一条链路：拿 state → 取微信扫码 uuid → 轮询授权 →
// 回调换取会话。原来的 pre-info 二维码是公众号 H5 的码，扫完还要在微信里
// 再登一次，且那条会话不会绑到我们轮询的 token 上（实测一直 50001 超时）。

async function getWechatQR() {
  const askParam = () =>
    http.request({
      url: baseUrl() + '/api/v3/user/login/wechat-auth-param',
      method: 'POST',
      body: {},
      bodyType: 'json',
      headers: headers(''),
      userId: '',
    });

  let paramRes = await askParam();
  // status=0 是网络层自己失败（域名校验/连接被断），再试一次再判定
  if (paramRes.statusCode === 0) {
    log.warn('wechat-auth-param 首次失败：' + String(paramRes.error || '').slice(0, 80));
    await new Promise((r) => setTimeout(r, 500));
    paramRes = await askParam();
  }
  if (!paramRes.ok || !paramRes.data || paramRes.data.code !== 0) {
    log.warn(
      'wechat-auth-param 失败：status=' + (paramRes.statusCode || 0) +
        ' err=' + String(paramRes.error || '').slice(0, 60) +
        ' body=' + String(paramRes.raw || '').slice(0, 100)
    );
    return null;
  }
  const d = paramRes.data.data || {};
  if (!d.appId || !d.state || !d.redirectUri) {
    log.warn('wechat-auth-param 字段缺失：' + JSON.stringify(d).slice(0, 120));
    return null;
  }

  const redirect = d.redirectUri + '?path=%2Fauthorize%2Fwx-qrlogin%3Fsuccess%3D1';
  const url =
    'https://open.weixin.qq.com/connect/qrconnect?appid=' + encodeURIComponent(d.appId) +
    '&scope=snsapi_login&redirect_uri=' + encodeURIComponent(redirect) +
    '&state=' + encodeURIComponent(d.state) +
    '&login_type=jssdk&self_redirect=true&f=xml';

  const xmlRes = await http.request({ url: url, method: 'GET', userId: '', raw: true, timeout: 20000 });
  const xml = String(xmlRes.raw || xmlRes.data || '');
  const m = xml.match(/<uuid><!\[CDATA\[([^\]]+)\]\]><\/uuid>/);
  if (!m) {
    log.warn('qrconnect 没返回 uuid：' + xml.replace(/\s+/g, ' ').slice(0, 140));
    return null;
  }
  const uuid = m[1];
  log.info('微信扫码 uuid=' + uuid + '，域名=' + baseUrl());
  return {
    state: d.state,
    uuid: uuid,
    // 微信这边固定用这个地址出图，返回 JPEG
    image: 'https://open.weixin.qq.com/connect/qrcode/' + uuid,
  };
}

/**
 * 长轮询扫码状态（服务端约 25 秒才回）。
 * 返回 {errcode, code, done}
 * errcode: 408 未扫 / 404 已扫待确认 / 405 已确认并带回 code / 402 已取消
 */
async function pollWechatQR(uuid) {
  const res = await http.request({
    url: 'https://lp.open.weixin.qq.com/connect/l/qrconnect?uuid=' + encodeURIComponent(uuid),
    method: 'GET',
    userId: '',
    raw: true,
    timeout: 30000,
  });
  const html = String(res.raw || res.data || '');
  const codeMatch = html.match(/window\.wx_code='([^']+)'/);
  const errMatch = html.match(/window\.wx_errcode=(\d+)/);
  return {
    errcode: errMatch ? String(errMatch[1]) : '',
    code: codeMatch ? codeMatch[1] : '',
    body: html.slice(0, 100),
  };
}

// 用 code + state 换会话：服务端会 302 并下发 Cookie
async function wechatCallback(state, code) {
  const params = {
    path: '/authorize/wx-qrlogin?success=1',
    code: code,
    state: state,
  };
  const call = (manual) =>
    http.request({
      url: baseUrl() + '/api/v3/user/login/wechat-web-callback',
      method: 'GET',
      params: params,
      headers: headers(''),
      userId: '',
      raw: true,
      timeout: 20000,
      manualRedirect: manual,
    });

  // 拦截重定向：会话 Cookie 挂在 302 那一跳上，跟随跳转很容易把它丢掉
  let res = await call(true);
  let count = reportCallback('微信回调(拦截)', res);

  // 老基础库不支持 redirect:manual 时，退回正常跟随再试一次
  if (count === 0) {
    res = await call(false);
    count = reportCallback('微信回调(跟随)', res);
  }

  return { ok: res.ok, cookies: count, hasSetCookie: count > 0 };
}

// 打印一次回调的落 Cookie 情况：这行日志能直接判定问题出在哪一环
function reportCallback(tag, res) {
  const cookies = store.getCookies('');
  const header = res.header || {};
  const keys = Object.keys(header);
  const hasSetCookie = keys.some((k) => k.toLowerCase() === 'set-cookie');
  log.info(
    tag +
      '：status=' +
      (res.statusCode || 0) +
      '，Set-Cookie=' +
      (hasSetCookie ? '有' : '无') +
      '，Cookie=' +
      cookies.map((c) => c.name).join(',') +
      (res.location ? '，跳转=' + res.location : '') +
      '，响应头=' +
      keys.join(',').slice(0, 80)
  );
  return cookies.length;
}

// 用户信息
async function getUserInfo(userId) {
  const res = await http.request({
    url: baseUrl() + '/v/course_meta/user_info',
    headers: headers(userId),
    userId: userId,
  });
  if (!res.ok || !res.data || !res.data.data || !res.data.data.user_profile) {
    const body = res.data ? JSON.stringify(res.data).slice(0, 160) : (res.error || '无响应体');
    log.warn('雨课堂取用户信息失败：status=' + (res.statusCode || '-') + ' body=' + body);
    return null;
  }

  const p = res.data.data.user_profile;
  return {
    uid: String(p.user_id),
    name: p.name || '未知用户',
    avatar: p.avatar || p.avatar_96 || '',
    phone: p.phone_number || '',
    school: p.school || '',
    platform: 'yuketang',
    deviceInfo: null,
    status: true,
  };
}

// ------------------------------------------------------------ 课程

async function getCourses(userId) {
  const res = await http.request({
    url: baseUrl() + '/v/course_meta/learning_list/',
    headers: headers(userId),
    userId: userId,
  });
  if (!res.ok || !res.data || !Array.isArray(res.data.data)) return null;
  return res.data.data;
}

// 正在上课的课堂
async function getOnLesson(userId) {
  const res = await http.request({
    url: baseUrl() + '/api/v3/classroom/on-lesson',
    headers: headers(userId),
    userId: userId,
  });
  if (!res.ok || !res.data || res.data.code !== 0) return null;
  const data = res.data.data || {};
  return data.onLessonClassrooms || [];
}

// 合并出「正在上课的课程」
async function getOnLessonCourses(userId) {
  const results = await Promise.all([getCourses(userId), getOnLesson(userId)]);
  const courses = results[0];
  const onLesson = results[1];
  if (!courses || !onLesson) return null;

  const courseMap = {};
  courses.forEach((c) => {
    courseMap[String(c.course_id)] = c;
  });

  const list = [];
  onLesson.forEach((item) => {
    const course = courseMap[String(item.courseId)];
    if (!course) return;
    list.push({
      courseId: String(course.course_id),
      classId: String(course.classroom_id || ''),
      name: course.course_name || '未知课程',
      teacher: (course.teacher && course.teacher.name) || '未知教师',
      image: (course.teacher && course.teacher.avatar) || '',
      note: course.classroom_name || '',
      lessonId: String(item.lessonId),
      state: true,
    });
  });
  return list;
}

// ------------------------------------------------------------ 签到

/**
 * 签到。
 * source: 默认按设置走 91（一键直签）或 21（新版，需 ticket）
 * 返回 {code, message}
 */
async function checkIn(userId, lessonId, options) {
  const opts = options || {};
  const use91 = settings.get('useSource91');
  const source = opts.source !== undefined ? opts.source : use91 ? 91 : 21;

  const body = {
    source: source,
    lessonId: lessonId,
    joinIfNotIn: !!opts.joinIfNotIn,
  };
  if (opts.ticket) body.ticket = opts.ticket;

  const res = await http.request({
    url: baseUrl() + '/api/v3/lesson/checkin',
    method: 'POST',
    body: body,
    bodyType: 'json',
    headers: headers(userId),
    userId: userId,
  });

  if (!res.ok || !res.data) {
    return { code: -1, message: res.error || '网络失败', source: source };
  }

  const code = res.data.code;
  if (code === 0) {
    const bearer = (res.header && (res.header['set-auth'] || res.header['Set-Auth'])) || token(userId).bearer;
    const lessonToken = (res.data.data && res.data.data.lessonToken) || '';
    saveToken(userId, { bearer: bearer, lessonToken: lessonToken, lessonId: lessonId });
    return { code: 0, message: '签到成功', source: source, lessonToken: lessonToken };
  }

  return {
    code: code,
    message: res.data.msg || res.data.message || ('签到失败 code=' + code),
    source: source,
  };
}

/**
 * 扫码签到：/app/scan → /app/qr-code/verify → /lesson/checkin（source=21 + ticket）
 * 扫码固定走新版链路，不受 useSource91 影响。
 */
async function scanAndCheckIn(userId, qrCodeUrl) {
  const scanRes = await http.request({
    url: baseUrl() + '/api/v3/app/scan',
    method: 'POST',
    body: { url: qrCodeUrl },
    bodyType: 'json',
    headers: headers(userId),
    userId: userId,
  });

  if (!scanRes.ok || !scanRes.data) return { code: -1, message: scanRes.error || '扫码失败' };
  if (scanRes.data.code !== 0) {
    return { code: scanRes.data.code, message: scanRes.data.msg || '二维码无效' };
  }

  const lessonId = scanRes.data.data && scanRes.data.data.value;
  if (!lessonId) return { code: -1, message: '二维码未返回课堂 ID' };

  const verifyRes = await http.request({
    url: baseUrl() + '/api/v3/app/qr-code/verify',
    method: 'POST',
    body: { qrContent: qrCodeUrl, qrTime: Date.now() },
    bodyType: 'json',
    headers: headers(userId),
    userId: userId,
  });

  if (!verifyRes.ok || !verifyRes.data) return { code: -1, message: verifyRes.error || '校验失败' };
  if (verifyRes.data.code !== 0) {
    return { code: verifyRes.data.code, message: verifyRes.data.msg || '二维码校验失败' };
  }

  const ticket = (verifyRes.data.data && verifyRes.data.data.ticket) || '';
  log.info('雨课堂扫码拿到 ticket', { lessonId: lessonId, ticket: ticket ? '已获取' : '空' });

  const result = await checkIn(userId, String(lessonId), {
    ticket: ticket,
    source: 21,
    joinIfNotIn: true,
  });
  result.lessonId = String(lessonId);
  return result;
}

// 位置签到资格（需要 bearer）
async function getLocationEligibility(userId) {
  const t = token(userId);
  if (!t.bearer) return null;
  const res = await http.request({
    url: baseUrl() + '/api/v3/lesson/location-checkin/eligibility',
    headers: headers(userId, { authorization: 'Bearer ' + t.bearer }),
    userId: userId,
  });
  if (!res.ok || !res.data) return null;
  return res.data.data;
}

// 提交位置签到（source=27）
async function submitLocation(userId, lessonId, latitude, longitude, address) {
  const t = token(userId);
  if (!t.bearer) return { code: -1, message: '缺少 bearer，请先完成一次普通签到或扫码' };

  const res = await http.request({
    url: baseUrl() + '/api/v3/lesson/location-checkin/submit',
    method: 'POST',
    body: {
      lat: Number(latitude).toFixed(6),
      lng: Number(longitude).toFixed(6),
      lessonId: lessonId,
      source: 27,
      address: address,
    },
    bodyType: 'json',
    headers: headers(userId, { authorization: 'Bearer ' + t.bearer }),
    userId: userId,
  });

  if (!res.ok || !res.data) return { code: -1, message: res.error || '网络失败' };
  return { code: res.data.code, message: res.data.msg || '', data: res.data.data };
}

// ------------------------------------------------------------ PPT 与答题

async function getPresentation(userId, presentationId) {
  const t = token(userId);
  if (!t.bearer) return null;
  const res = await http.request({
    url: baseUrl() + '/api/v3/lesson/presentation/fetch?presentation_id=' + presentationId,
    headers: headers(userId, { authorization: 'Bearer ' + t.bearer }),
    userId: userId,
  });
  if (!res.ok || !res.data) return null;
  return res.data.data;
}

/**
 * 提交答案。
 * problemType: 1 单选 / 2 多选 / 3 投票 / 4 填空 / 5 主观
 * retry=true 时走 /problem/retry，并把单题包成 problems 数组
 */
async function answerProblem(userId, problemId, problemType, options) {
  const opts = options || {};
  const t = token(userId);
  if (!t.bearer) return null;

  const url = opts.retry
    ? baseUrl() + '/api/v3/lesson/problem/retry'
    : baseUrl() + '/api/v3/lesson/problem/answer';

  let result;
  if (problemType === 5) {
    const pics = [];
    (opts.imageUrls || []).forEach((imageUrl) => {
      pics.push({ pic: imageUrl, thumb: imageUrl + '?imageView2/2/w/568' });
    });
    if (pics.length === 0) pics.push({ pic: '', thumb: '' });
    result = { content: opts.content || '', pics: pics, videos: [] };
  } else {
    result = opts.options || [];
  }

  let body = {
    problemId: problemId,
    dt: opts.time || Date.now(),
    problemType: problemType,
    result: result,
  };
  if (opts.retry) {
    body = { problems: [Object.assign({}, body, { retry_times: null })] };
  }

  const res = await http.request({
    url: url,
    method: 'POST',
    body: body,
    bodyType: 'json',
    headers: headers(userId, { authorization: 'Bearer ' + t.bearer }),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

// WebSocket 地址（课堂实时消息）
function wsUrl() {
  const server = settings.get('rcServer') || 'yuketang';
  return server === 'yuketang' ? 'wss://www.yuketang.cn/wsapp/' : 'wss://' + server + '.yuketang.cn/wsapp/';
}

module.exports = {
  baseUrl: baseUrl,
  getLoginQRCode: getLoginQRCode,
  loginQRCode: loginQRCode,
  getWechatQR: getWechatQR,
  pollWechatQR: pollWechatQR,
  wechatCallback: wechatCallback,
  wsUrl: wsUrl,
  token: token,
  login: login,
  sendCode: sendCode,
  getUserInfo: getUserInfo,
  getCourses: getCourses,
  getOnLesson: getOnLesson,
  getOnLessonCourses: getOnLessonCourses,
  checkIn: checkIn,
  scanAndCheckIn: scanAndCheckIn,
  getLocationEligibility: getLocationEligibility,
  submitLocation: submitLocation,
  getPresentation: getPresentation,
  answerProblem: answerProblem,
};
