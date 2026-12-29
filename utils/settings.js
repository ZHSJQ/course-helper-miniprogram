// 全局设置与课程设置。
// 对应原工程：全局偏好（lib/pages/global_settings.dart）+ CourseSetting（lib/setting/course_setting.dart）。

const GLOBAL_KEY = 'ch_settings';
const COURSE_KEY = 'ch_course_settings';

// 默认值对齐 Flutter 端
const DEFAULTS = {
  // 雨课堂
  rcServer: 'changjiang', // 默认长江雨课堂；yuketang | pro | changjiang | huanghe
  useSource91: true, // 一键直签 source=91（服务端遗留兼容，随时可能失效）
  // AI 自动答题（PPT 课堂）
  enableAiAnswer: false,
  aiProvider: 'deepseek',
  aiUrl: 'https://api.deepseek.com/chat/completions',
  aiKey: '', // 当前服务商的 Key（兼容旧字段，实际以 aiKeys 为准）
  aiModel: 'deepseek-flash',
  // 两家各存一套，切换服务商互不覆盖
  aiKeys: { deepseek: '', bigmodel: '' },
  aiModels: { deepseek: 'deepseek-flash', bigmodel: 'glm-4.7-flash' },
  aiDelaySeconds: 0, // 0 = 收到题立刻答；N = 剩余 N 秒时提交
  aiForceImage: false, // 强制附带 PPT 图片，供多模态模型识别图片选项
  // 位置签到
  locationJitter: true, // 半径内随机漂移，降低固定坐标特征
  locationJitterRatio: 0.6,
  // 随堂练习
  quizAutoFill: true, // 用接口返回的正确答案自动填充
  quizAutoSubmit: false, // 打开页面后自动提交
};

function readRaw(key) {
  try {
    const v = wx.getStorageSync(key);
    if (!v || typeof v !== 'object') return {};
    return v;
  } catch (e) {
    return {};
  }
}

function get(key) {
  const raw = readRaw(GLOBAL_KEY);
  if (raw[key] === undefined || raw[key] === null) return DEFAULTS[key];
  return raw[key];
}

function getAll() {
  return Object.assign({}, DEFAULTS, readRaw(GLOBAL_KEY));
}

function set(key, value) {
  const raw = readRaw(GLOBAL_KEY);
  raw[key] = value;
  try {
    wx.setStorageSync(GLOBAL_KEY, raw);
  } catch (e) {
    return false;
  }
  return true;
}

function setAll(patch) {
  const raw = Object.assign(readRaw(GLOBAL_KEY), patch || {});
  try {
    wx.setStorageSync(GLOBAL_KEY, raw);
  } catch (e) {
    return false;
  }
  return true;
}

// ------------------------------------------------------------ 课程设置
// { [courseId]: { location: {address, latitude, longitude}, imageObjectIds: [] } }

function getCourseSettings(courseId) {
  if (!courseId) return null;
  const all = readRaw(COURSE_KEY);
  return all[courseId] || null;
}

function saveCourseSettings(courseId, patch) {
  if (!courseId) return false;
  const all = readRaw(COURSE_KEY);
  all[courseId] = Object.assign({}, all[courseId] || {}, patch || {});
  try {
    wx.setStorageSync(COURSE_KEY, all);
  } catch (e) {
    return false;
  }
  return true;
}

function saveCourseLocation(courseId, location) {
  return saveCourseSettings(courseId, { location: location });
}

function saveCourseImages(courseId, objectIds) {
  return saveCourseSettings(courseId, { imageObjectIds: objectIds });
}

module.exports = {
  DEFAULTS: DEFAULTS,
  get: get,
  getAll: getAll,
  set: set,
  setAll: setAll,
  getCourseSettings: getCourseSettings,
  saveCourseSettings: saveCourseSettings,
  saveCourseLocation: saveCourseLocation,
  saveCourseImages: saveCourseImages,
};
