// 学习通登录与用户信息。
// 移植自原工程 lib/api/login.dart 的 CXLoginApi。

const http = require('../utils/http');
const crypto = require('../utils/crypto');
const store = require('../utils/store');
const K = require('../utils/const');
const log = require('../utils/log');

const PASSPORT = 'https://passport2.chaoxing.com';
const PASSPORT_API = 'https://passport2-api.chaoxing.com';
const SSO = 'https://sso.chaoxing.com';

function headers() {
  return K.chaoxingHeaders(store.getUniqueId());
}

/**
 * 账号密码登录（Web 通道）。
 * 用户名和密码都用 AES-CBC 加密，密钥和 IV 相同。
 * 登录前使用临时 Cookie 桶（userId 传空字符串）。
 */
async function loginWeb(username, password) {
  const body = {
    fid: '-1',
    uname: crypto.aesCbcEncrypt(username, K.Constant.webLoginKey),
    password: crypto.aesCbcEncrypt(password, K.Constant.webLoginKey),
    t: 'true',
    forbidotherlogin: '0',
    validate: '',
  };

  return http.request({
    url: PASSPORT + '/fanyalogin',
    method: 'POST',
    body: body,
    bodyType: 'form',
    headers: headers(),
    userId: '',
  });
}

// 发送短信验证码
async function sendCaptcha(phone) {
  const time = String(Date.now());
  const enc = crypto.md5Hash(phone + K.Constant.sendCaptchaKey + time);

  return http.request({
    url: PASSPORT_API + '/api/sendcaptcha',
    method: 'POST',
    body: { to: phone, countrycode: '86', time: time, enc: enc },
    bodyType: 'form',
    headers: headers(),
    userId: '',
  });
}

/**
 * APP 通道登录（手机号 + 验证码）。
 * logininfo 是把 {uname, code} 做 AES-ECB 后的密文。
 */
async function loginApp(loginType, username, code) {
  const logininfo = crypto.aesEcbEncrypt(
    JSON.stringify({ uname: username, code: code }),
    K.Constant.appLoginKey
  );

  const body = {
    logininfo: logininfo,
    loginType: loginType,
    roleSelect: 'true',
    entype: '1',
  };
  if (loginType === '2') body.countrycode = '86';

  return http.request({
    url: PASSPORT_API + '/v11/loginregister?cx_xxt_passport=json',
    method: 'POST',
    body: body,
    bodyType: 'form',
    headers: headers(),
    userId: '',
  });
}

/**
 * 获取用户信息。
 * deviceInfo 用 RSA 公钥加密后提交；返回的 clientId 用同一公钥「解密」。
 * 注意：这里的 rsaDecrypt 是用公钥做幂运算，服务端用私钥签发，方向与 rsaEncrypt 相反。
 */
async function getUserInfo(userId) {
  const deviceId = store.getUniqueId();
  const deviceInfo = {
    app_name: 'com.chaoxing.mobile',
    app_ver: '6.7.4',
    board: 'caiman',
    brand: 'google',
    cdid: deviceId,
    cdtype: 'Pixel 9 Pro',
    cpu_ar: 'arm64-v8a,armeabi-v7a,armeabi',
    device_id: deviceId,
    dpi: '440',
    hardware: 'caiman',
    mediaDrmId: '',
    oaid: '1004',
    os_lang: '',
    os_name: 'REL',
    os_ver: '16',
    platform: 'android',
    resolution: '1080*2243',
    time_stamp: Date.now(),
  };

  const res = await http.request({
    url: SSO + '/apis/login/userLogin4Uname.do',
    method: 'POST',
    body: { data: crypto.rsaEncrypt(JSON.stringify(deviceInfo), K.Constant.rsaKey) },
    bodyType: 'form',
    headers: headers(),
    userId: userId,
  });

  if (!res.ok || !res.data || res.data.result !== 1) {
    log.error('获取用户信息失败', res.data || res.error);
    return { ok: false, res: res, user: null };
  }

  const data = res.data.msg || {};
  const user = {
    uid: data.puid === undefined || data.puid === null ? '' : String(data.puid),
    name: data.name || '未知用户',
    avatar: data.pic || '',
    phone: data.phone || '未知手机号',
    school: data.schoolname || '未知学校',
    platform: 'chaoxing',
    deviceInfo: null,
    status: true,
  };

  // clientId 用 RSA 公钥解密，得到设备信息（签到时要用其中的 cid / sc）
  if (data.clientId) {
    const plain = crypto.rsaDecrypt(data.clientId, K.Constant.rsaKey);
    if (plain) {
      try {
        user.deviceInfo = JSON.parse(plain);
      } catch (e) {
        user.deviceInfo = null;
      }
    }
  }

  return { ok: true, res: res, user: user };
}

// ------------------------------------------------------------ 扫码登录

// 获取扫码登录的 uuid 与 enc
async function getQRCodeData(userId) {
  const res = await http.request({
    url: PASSPORT + '/refreshQRCode',
    method: 'POST',
    headers: headers(),
    userId: userId || '',
  });
  if (!res.ok || !res.data) {
    log.warn(
      'refreshQRCode 失败：status=' + (res.statusCode || 0) + ' ' + (res.error || '') +
        ' body=' + String(res.raw || '').replace(/\s+/g, ' ').slice(0, 120)
    );
    return null;
  }
  if (!res.data.uuid) {
    log.warn('refreshQRCode 无 uuid：body=' + JSON.stringify(res.data).slice(0, 120));
    return null;
  }
  log.info('refreshQRCode 成功：uuid=' + String(res.data.uuid).slice(0, 8) + '…');
  return res.data;
}

// 二维码图片地址
// 注意：不能带 &type=3。Flutter 桌面版能跑通的那条链路用的是 uuid + fid=-1（见其 login.dart），
// 带 type=3 时服务端不返回可扫的学习通登录码。
function getQRImageUrl(uuid) {
  return PASSPORT + '/createqr?uuid=' + uuid + '&fid=-1';
}

// 轮询扫码授权状态。返回 {done, data, raw}
// 等待期间服务端会回 status=false，不打印每次，只在内容变化/成功时记一条，避免日志被刷掉。
let lastAuthRaw = '';

async function checkQRAuthStatus(uuid, enc) {
  const res = await http.request({
    url: PASSPORT + '/getauthstatus/v2',
    method: 'POST',
    body: {
      enc: enc,
      uuid: uuid,
      doubleFactorLogin: '0',
      forbidotherlogin: '0',
    },
    bodyType: 'form',
    headers: headers(),
    userId: '',
  });
  if (!res.ok || !res.data) {
    log.warn(
      'getauthstatus 失败：status=' + (res.statusCode || 0) + ' ' + (res.error || '') +
        ' body=' + String(res.raw || '').replace(/\s+/g, ' ').slice(0, 120)
    );
    return { done: false, data: null, raw: '' };
  }
  const done = res.data.status === true || res.data.result === 1;
  const raw = JSON.stringify(res.data).slice(0, 200);
  if (done || raw !== lastAuthRaw) {
    log.info('getauthstatus：' + raw);
    lastAuthRaw = raw;
  }
  return { done: done, data: res.data, raw: raw };
}

module.exports = {
  loginWeb: loginWeb,
  sendCaptcha: sendCaptcha,
  loginApp: loginApp,
  getUserInfo: getUserInfo,
  getQRCodeData: getQRCodeData,
  getQRImageUrl: getQRImageUrl,
  checkQRAuthStatus: checkQRAuthStatus,
};
