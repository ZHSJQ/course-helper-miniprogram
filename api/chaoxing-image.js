// 图片上传（学习通云盘）与人脸复用。
// 对应原工程 lib/api/image.dart（CXImageApi）与 lib/api/face.dart。

const http = require('../utils/http');
const store = require('../utils/store');
const crypto = require('../utils/crypto');
const K = require('../utils/const');
const log = require('../utils/log');

function pad(n, len) {
  let s = String(n);
  while (s.length < len) s = '0' + s;
  return s;
}

function timestampName() {
  const d = new Date();
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1, 2) +
    pad(d.getDate(), 2) +
    pad(d.getHours(), 2) +
    pad(d.getMinutes(), 2) +
    pad(d.getSeconds(), 2) +
    pad(d.getMilliseconds(), 3)
  );
}

/**
 * 上传本地图片到学习通云盘，返回 objectId。
 * 原工程会先用 CRC 查重，小程序里不做这一步（只是省流量，不影响结果）。
 */
async function uploadImage(filePath, userId) {
  const tokenRes = await http.request({
    url: 'https://pan-yz.chaoxing.com/api/token/uservalid',
    headers: K.chaoxingHeaders(store.getUniqueId()),
    userId: userId,
  });
  if (!tokenRes.ok || !tokenRes.data || !tokenRes.data._token) {
    log.error('获取云盘 token 失败', tokenRes.data || tokenRes.error);
    return null;
  }
  const token = tokenRes.data._token;

  const res = await http.uploadFile({
    url: 'https://pan-yz.chaoxing.com/upload?_from=mobilelearn&_token=' + token,
    filePath: filePath,
    name: 'file',
    formData: { puid: userId },
    headers: K.chaoxingHeaders(store.getUniqueId()),
    userId: userId,
  });

  if (!res.ok || !res.data || !res.data.data || !res.data.data.objectId) {
    log.error('上传图片失败', res.data || res.error);
    return null;
  }
  return res.data.data.objectId;
}

// objectId → 图片地址
function getImageUrl(objectId) {
  return 'https://p.ananas.chaoxing.com/star4/' + objectId + '/origin.jpg';
}

function getImageUrlWithSize(objectId, width, height) {
  const size = width && height ? width + '_' + height + 'c' : 'origin';
  return 'https://p.cldisk.com/star4/' + objectId + '/' + size + '.jpg';
}

function getAvatarUrlByUid(uid, size) {
  return 'https://photo.chaoxing.com/p/' + uid + '_' + (size || 120);
}

// ------------------------------------------------------------ 人脸

/**
 * 取历史人脸图片并重新上传一份，规避「人脸重复使用」检测。
 * 小程序无法修改 EXIF，这里退化为「下载后重新上传」，失败时回退原始 objectId。
 */
async function getFaceId(userId) {
  const user = store.getAccountById(userId) || {};
  const enc = crypto.md5Hash((user.uid || userId) + K.Constant.getFaceSalt);

  const res = await http.request({
    url: 'https://passport2-api.chaoxing.com/api/getUserFaceid',
    params: { enc: enc },
    headers: K.chaoxingHeaders(store.getUniqueId()),
    userId: userId,
  });

  if (!res.ok || !res.data || res.data.result !== 1 || !res.data.data) return null;
  const imageUrl = res.data.data.http;
  const originalObjectId = res.data.data.objectid;
  if (!imageUrl) return null;

  const file = await http.download(imageUrl, userId);
  if (!file.ok || !file.path) {
    log.warn('人脸图片下载失败，使用原始 objectId');
    return originalObjectId;
  }

  const newObjectId = await uploadImage(file.path, userId);
  return newObjectId || originalObjectId;
}

/**
 * 人脸签到的加密参数。
 * faceResult 的 signToken = md5(排序后的键值拼接 + sc)
 */
async function getFaceEnc(userId, activeId, faceId) {
  const user = store.getAccountById(userId) || {};
  const deviceInfo = user.deviceInfo || {};
  const cxtime = String(Date.now());

  const faceResult = {
    currentFaceId: faceId,
    LiveDetectionStatus: '1',
    collectStatus: '1',
    cxcid: deviceInfo.cid || '',
    cxtime: cxtime,
  };

  const sortedKeys = Object.keys(faceResult).sort();
  let buffer = '';
  sortedKeys.forEach((key) => {
    buffer += key + (faceResult[key] === undefined || faceResult[key] === null ? '' : faceResult[key]);
  });
  buffer += deviceInfo.sc || '';
  faceResult.signToken = crypto.md5Hash(buffer);

  const res = await http.request({
    url: 'https://mobilelearn.chaoxing.com/pptSign/check-face-result',
    params: {
      DB_STRATEGY: 'PRIMARY_KEY',
      STRATEGY_PARA: 'activeId',
      activeId: activeId,
      faceResult: JSON.stringify(faceResult),
    },
    headers: K.chaoxingHeaders(store.getUniqueId()),
    userId: userId,
  });

  if (!res.ok || !res.data || res.data.status !== 1) return null;
  return res.data.enc || null;
}

module.exports = {
  uploadImage: uploadImage,
  getImageUrl: getImageUrl,
  getImageUrlWithSize: getImageUrlWithSize,
  getAvatarUrlByUid: getAvatarUrlByUid,
  getFaceId: getFaceId,
  getFaceEnc: getFaceEnc,
};
