// 学习通滑块验证码（对应原工程 lib/api/captcha.dart）。
// 两个 JSONP 接口：先取配置拿 serviceTime，再取缺口图；拖动后提交 x 换取 validate。

const http = require('../utils/http');
const crypto = require('../utils/crypto');

const CAPTCHA_ID = 'Qt9FIw9o4pwRjOyqM6yizZBh682qN2TU';
const HOST = 'https://captcha.chaoxing.com';
const JSONP_RE = /cx_captcha_function\(([\s\S]*)\)\s*;?\s*$/;

let state = { timestamp: 0, iv: '' };

// 与原版一致：uuid v4 字符串，用于拼签名
function uuid() {
  const hex = '0123456789abcdef';
  const arr = [];
  for (let i = 0; i < 36; i += 1) arr.push(hex[Math.floor(Math.random() * 16)]);
  arr[14] = '4';
  const num = parseInt(arr[19], 16) || 0;
  arr[19] = hex[(num & 3) | 8];
  [8, 13, 18, 23].forEach((pos) => {
    arr[pos] = '-';
  });
  return arr.join('');
}

function parseJsonp(text) {
  if (!text) return null;
  const m = JSONP_RE.exec(String(text).trim());
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch (e) {
    return null;
  }
}

async function fetchJsonp(url, params) {
  const res = await http.request({
    url: url,
    params: params,
    headers: {},
    userId: '',
    raw: true,
  });
  if (!res.ok || !res.raw) return null;
  return parseJsonp(res.raw);
}

/** 取滑块验证码：返回 { token, shadeImage, cutoutImage, originalWidth } */
async function getCaptchaImages(referer) {
  const timestamp = Date.now();
  state = { timestamp: timestamp, iv: '' };

  const conf = await fetchJsonp(HOST + '/captcha/get/conf', {
    callback: 'cx_captcha_function',
    captchaId: CAPTCHA_ID,
    _: String(timestamp),
  });
  if (!conf || !conf.t) return null;

  const serviceTime = conf.t;
  const captchaKey = crypto.md5Hash(String(serviceTime) + uuid());
  const token = crypto.md5Hash(serviceTime + CAPTCHA_ID + 'slide' + captchaKey) + ':' + (serviceTime + 300000);
  state.iv = crypto.md5Hash(CAPTCHA_ID + 'slide' + timestamp + uuid());

  const image = await fetchJsonp(HOST + '/captcha/get/verification/image', {
    callback: 'cx_captcha_function',
    captchaId: CAPTCHA_ID,
    type: 'slide',
    version: '1.1.20',
    captchaKey: captchaKey,
    token: token,
    referer: referer || '',
    iv: state.iv,
    _: String(timestamp + 1),
  });
  if (!image || !image.token) return null;

  const vo = image.imageVerificationVo || {};
  return {
    token: image.token,
    shadeImage: vo.shadeImage || '',
    cutoutImage: vo.cutoutImage || '',
    originalWidth: Number(vo.originalWidth) || 0,
  };
}

/** 提交滑块位置，成功返回 validate 字符串 */
async function submitCaptcha(xValue, token, referer) {
  if (!state.iv || !state.timestamp) return null;

  const res = await http.request({
    url: HOST + '/captcha/check/verification/result',
    params: {
      callback: 'cx_captcha_function',
      captchaId: CAPTCHA_ID,
      type: 'slide',
      token: token,
      textClickArr: JSON.stringify([{ x: Math.round(xValue) }]),
      coordinate: '[]',
      runEnv: '10',
      version: '1.1.20',
      t: 'a',
      iv: state.iv,
      _: String(state.timestamp + 2),
    },
    headers: { Referer: referer || '' },
    userId: '',
    raw: true,
  });
  if (!res.ok || !res.raw) return null;

  const result = parseJsonp(res.raw);
  if (!result || result.error !== 0 || result.result !== true) return null;
  try {
    const extra = JSON.parse(result.extraData || '{}');
    return extra.validate || null;
  } catch (e) {
    return null;
  }
}

module.exports = {
  getCaptchaImages: getCaptchaImages,
  submitCaptcha: submitCaptcha,
};