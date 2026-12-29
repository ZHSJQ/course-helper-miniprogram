// 学习通签到（五种签到方式 + 群聊签到）。
// 对应原工程 lib/api/sign_in.dart。

const http = require('../utils/http');
const store = require('../utils/store');
const crypto = require('../utils/crypto');
const K = require('../utils/const');

const SIGN_URL = 'https://mobilelearn.chaoxing.com/pptSign/stuSignajax';
const GROUP_SIGN_URL = 'https://mobilelearn.chaoxing.com/sign/stuSignajax';
const BASE = 'https://mobilelearn.chaoxing.com';

function headers() {
  return K.chaoxingHeaders(store.getUniqueId());
}

function deviceCode() {
  return K.deviceCode();
}

// 位置签到的两个加密字段：
// location      —— 明文 JSON
// locationResult —— 带 signToken 的 JSON，signToken = md5(排序后的 data+cxtime+cxcid + sc)
function buildLocation(user, address, latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const deviceInfo = (user && user.deviceInfo) || {};
  const cid = deviceInfo.cid || '';
  const sc = deviceInfo.sc || '';
  const cxtime = String(Date.now());

  const signConfigMap = {
    data:
      '{"latitude":' + lat + ',"longitude":' + lng + ',"address":"' + String(address).replace(/"/g, '\\"') + '"}',
    cxtime: cxtime,
    cxcid: cid,
  };
  const sortedKeys = Object.keys(signConfigMap).sort();
  let buffer = '';
  sortedKeys.forEach((key) => {
    buffer += key + signConfigMap[key];
  });
  buffer += sc;
  const signToken = crypto.md5Hash(buffer);

  const location = JSON.stringify({
    result: 1,
    address: address,
    longitude: lng,
    latitude: lat,
  });

  const locationResult = JSON.stringify({
    result: 1,
    latitude: lat,
    longitude: lng,
    mockData: { strategy: 0, probability: -1 },
    locType: 161,
    address: address,
    signConfig: { signToken: signToken, cxcid: cid, cxtime: cxtime },
  });

  return { location: location, locationResult: locationResult };
}

/**
 * 普通签到（可带照片）
 * 不带照片走 GET，带照片（objectId）走 POST。
 */
async function normalSign(userId, courseId, activeId, options) {
  const opts = options || {};
  const user = store.getAccountById(userId) || {};
  const base = {
    activeId: activeId,
    courseId: courseId,
    uid: userId,
    clientip: '',
    latitude: '-1',
    longitude: '-1',
    appType: '15',
    fid: '0',
    name: user.name || '',
    deviceCode: deviceCode(),
  };
  if (opts.validate) base.validate = opts.validate;

  if (opts.objectId) {
    base.objectId = opts.objectId;
    const res = await http.request({
      url: SIGN_URL,
      method: 'POST',
      body: base,
      headers: headers(),
      userId: userId,
      raw: true,
    });
    return res.raw;
  }

  const res = await http.request({
    url: SIGN_URL,
    params: base,
    headers: headers(),
    userId: userId,
    raw: true,
  });
  return res.raw;
}

// 校验手势 / 签到码。返回 null 表示通过，否则返回错误文案
async function checkSignCode(activeId, signCode, userId) {
  const res = await http.request({
    url: BASE + '/widget/sign/pcStuSignController/checkSignCode',
    params: { activeId: activeId, signCode: signCode },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok || !res.data) return '校验失败';
  return res.data.errorMsg || null;
}

/**
 * 手势 / 签到码签到。signCode 为手势序列（如 1235789）或数字签到码。
 */
async function codeSign(userId, courseId, activeId, signCode, options) {
  const opts = options || {};
  const user = store.getAccountById(userId) || {};
  const form = {
    activeId: activeId,
    courseId: courseId,
    uid: userId,
    clientip: '',
    latitude: '-1',
    longitude: '-1',
    appType: '15',
    fid: '0',
    name: user.name || '',
    signCode: signCode,
    deviceCode: deviceCode(),
  };
  if (opts.validate) form.validate = opts.validate;

  if (opts.address && opts.latitude !== undefined && opts.longitude !== undefined) {
    form.latitude = Number(opts.latitude).toFixed(6);
    form.longitude = Number(opts.longitude).toFixed(6);
    const loc = buildLocation(user, opts.address, opts.latitude, opts.longitude);
    form.location = loc.location;
    form.locationResult = loc.locationResult;
  }

  const res = await http.request({
    url: SIGN_URL,
    method: 'POST',
    body: form,
    headers: headers(),
    userId: userId,
    raw: true,
  });
  return res.raw;
}

// 位置签到
async function locationSign(userId, courseId, activeId, address, latitude, longitude, options) {
  const opts = options || {};
  const user = store.getAccountById(userId) || {};
  const form = {
    name: user.name || '',
    address: address,
    activeId: activeId,
    courseId: courseId,
    uid: userId,
    clientip: '',
    latitude: Number(latitude).toFixed(6),
    longitude: Number(longitude).toFixed(6),
    fid: '0',
    appType: '15',
    ifTiJiao: '1',
    deviceCode: deviceCode(),
    vpProbability: '-1',
    vpStrategy: '',
    currentFaceId: '',
    ifCFP: '0',
    faceEnc: '',
  };
  if (opts.validate) form.validate = opts.validate;
  if (opts.faceId) {
    form.currentFaceId = opts.faceId;
    form.ifCFP = '1';
  }
  if (opts.faceEnc) form.faceEnc = opts.faceEnc;

  const loc = buildLocation(user, address, latitude, longitude);
  form.locationResult = loc.locationResult;

  const res = await http.request({
    url: SIGN_URL,
    method: 'POST',
    body: form,
    headers: headers(),
    userId: userId,
    raw: true,
  });
  return res.raw;
}

// 二维码签到（enc 来自二维码链接；需要验证码时首次返回 validate_XXX）
async function qrCodeSign(userId, courseId, activeId, enc, options) {
  const opts = options || {};
  const user = store.getAccountById(userId) || {};
  const form = {
    enc: enc,
    name: user.name || '',
    activeId: activeId,
    uid: userId,
    clientip: '',
    location: '',
    latitude: '-1',
    longitude: '-1',
    fid: '0',
    appType: '15',
    deviceCode: deviceCode(),
    vpProbability: '',
    vpStrategy: '',
    currentFaceId: '',
    ifCFP: '0',
    courseId: courseId,
    faceEnc: '',
  };

  if (opts.address && opts.latitude !== undefined && opts.longitude !== undefined) {
    const loc = buildLocation(user, opts.address, opts.latitude, opts.longitude);
    form.location = loc.location;
    form.locationResult = loc.locationResult;
  }
  if (opts.enc2 && opts.validate) {
    form.enc2 = opts.enc2;
    form.validate = opts.validate;
  }
  if (opts.faceId) {
    form.currentFaceId = opts.faceId;
    form.ifCFP = '1';
  }
  if (opts.faceEnc) form.faceEnc = opts.faceEnc;

  const res = await http.request({
    url: SIGN_URL,
    method: 'POST',
    body: form,
    headers: headers(),
    userId: userId,
    raw: true,
  });
  return res.raw;
}

// 签到详情（二维码有效期校验）
async function getSignDetail(activeId, code, userId) {
  let url = BASE + '/newsign/signDetail?activePrimaryId=' + activeId + '&type=1';
  if (code) url += '&msg=' + code;

  const res = await http.request({ url: url, headers: headers(), userId: userId });
  if (!res.ok || !res.data) return null;
  return res.data;
}

// 签到参与状态（status：0 未签到，1 已签到，其它见 SIGN_STATUS_TEXTS）
async function getAttendInfo(activeId, userId) {
  const res = await http.request({
    url: BASE + '/v2/apis/sign/getAttendInfo',
    params: { activeId: activeId, moreClassAttendEnc: '' },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok || !res.data || res.data.result !== 1) return null;
  return res.data.data;
}

// 签到回执
async function getSignReceipt(activeId, userId) {
  const res = await http.request({
    url: BASE + '/sign/signReceipt2',
    params: { activeId: activeId },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

// ------------------------------------------------------------ 群聊签到

async function getGroupSignDetail(activeId, userId) {
  const res = await http.request({
    url: BASE + '/sign/getSignDetail',
    params: { id: activeId },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

async function groupSign(userId, activeId, options) {
  const opts = options || {};
  const user = store.getAccountById(userId) || {};
  const params = {
    activeId: activeId,
    uid: userId,
    clientip: '',
  };

  if (opts.objectId) {
    params.objectId = opts.objectId;
  } else if (opts.address) {
    params.address = opts.address;
    params.latitude = Number(opts.latitude).toFixed(6);
    params.longitude = Number(opts.longitude).toFixed(6);
    params.fid = '';
    params.ifTiJiao = '1';
  }

  const res = await http.request({
    url: GROUP_SIGN_URL,
    params: params,
    headers: headers(),
    userId: userId,
    raw: true,
  });
  return res.raw;
}

// 群聊签到参与列表（教师端接口，仅用于查看是否签到）
async function getGroupAttendList(activeId, userId) {
  const res = await http.request({
    url: BASE + '/widget/sign/group/pcTeaSignGroupController/getAttendList',
    params: { activeId: activeId },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok || !res.data) return null;
  // 原版直接取响应体顶层的 yiqianList；有的版本多包一层 data，两处都认
  const body = res.data;
  if (body.yiqianList) return body;
  if (body.data && body.data.yiqianList) return body.data;
  if (body.data) return body.data;
  return body;
}

async function getGroupAttendCount(activeId, userId) {
  const res = await http.request({
    url: BASE + '/widget/sign/group/pcTeaSignGroupController/getCount',
    params: { activeId: activeId },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok || !res.data || res.data.result !== 1) return null;
  return res.data.data;
}

module.exports = {
  SIGN_URL: SIGN_URL,
  buildLocation: buildLocation,
  normalSign: normalSign,
  checkSignCode: checkSignCode,
  codeSign: codeSign,
  locationSign: locationSign,
  qrCodeSign: qrCodeSign,
  getSignDetail: getSignDetail,
  getAttendInfo: getAttendInfo,
  getSignReceipt: getSignReceipt,
  getGroupSignDetail: getGroupSignDetail,
  groupSign: groupSign,
  getGroupAttendList: getGroupAttendList,
  getGroupAttendCount: getGroupAttendCount,
};
