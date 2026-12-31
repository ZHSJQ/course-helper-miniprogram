// 密钥常量、请求头、接口地址与类型映射。
// 移植自原工程 lib/utils/encrypt.dart（Constant）、lib/api/api_service.dart（HeadersManager）、
// lib/models/active.dart（ActiveType / SignType）。

const crypto = require('./crypto');

const Constant = {
  schildSalt: 'ipL$TkeiEmfy1gTXb2XHrdLN0a@7c^vu',
  getFaceSalt: 'uWwjeEKsri',
  webLoginKey: 'u2oh6Vu^HWe4_AES',
  sendCaptchaKey: 'jsDyctOCnay7uotq',
  appLoginKey: 'z4ok6lu^oWp4_AES',
  deviceCodeKey: 'QrCbNY@MuK1X8HGw',
  rsaKey:
    'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC79d8Ot0hCbxxSISC6x8SCwTBspFSzlLKHJUYqoFNu1TSRaw4hEYkOnvEaL1VyoxV6HXcDrzwYvaFZaZaPQPFnfCHZy5dQwxcmifgSHqS+oKXw40Ys4cVIqnU5d90S7EWSRdBglX489jlqVaNcQSkDx2TYmC+DbAq9FV/BU09ISQIDAQAB',
  infEncToken: '4faa8662c59590c6f43ae9fe5b002b42',
  infEncKey: 'Z(AfY@XS',
  imKey: 'SL2(M/eD',
  cxCaptchaId: 'Qt9FIw9o4pwRjOyqM6yizZBh682qN2TU',
  tCaptchaAppId: '2091064951',
  tencentMapKey: 'ATDBZ-MQSLT-RHPXA-LXJ6U-KRVS3-THFLM',
};

const BRAND = 'google';
const DEVICE_MODEL = 'Pixel 9 Pro';
const SYSTEM_VERSION = '16';
const BUILD_NUMBER = '1610';
const INCREMENTAL = '14624737';
const SYSTEM_HTTP_AGENT =
  'Dalvik/2.1.0 (Linux; U; Android 16; Pixel 9 Pro Build/BP4A.260205.002)';
const CX_PRODUCT_ID = '3';
const CX_VERSION = '6.7.4';
const CX_VERSION_CODE = '10940';
const CX_API_VERSION = '314';
const RC_VERSION = '1.3.7';

let cachedUa = null;

// 学习通 UA。schild 是对 UA 主体做的 MD5 签名。
// 注意：小程序会用自己的 UA 覆盖该请求头，这里的生成逻辑仍保留，便于对照排查。
function chaoxingUserAgent(uniqueId) {
  if (cachedUa) return cachedUa;
  const body =
    '(device:' + DEVICE_MODEL + ') Language/zh_CN com.chaoxing.mobile/ChaoXingStudy_' +
    CX_PRODUCT_ID + '_' + CX_VERSION + '_android_phone_' + CX_VERSION_CODE + '_' +
    CX_API_VERSION + ' (@Kalimdor)_' + uniqueId;
  const schild = crypto.md5Hash('(schild:' + Constant.schildSalt + ') ' + body);
  cachedUa = SYSTEM_HTTP_AGENT + ' (schild:' + schild + ') ' + body;
  return cachedUa;
}

function chaoxingHeaders(uniqueId) {
  return {
    'User-Agent': chaoxingUserAgent(uniqueId),
    'Accept-Language': 'zh_CN',
    Connection: 'keep-alive',
    'content-type': 'application/x-www-form-urlencoded',
  };
}

// 雨课堂请求头：x-client / xtbz 等字段是服务端识别客户端的关键
function rainClassroomHeaders(uniqueId) {
  // 微信会把 user-agent 当"不安全头"直接丢掉（控制台报 Refused to set unsafe header），
  // 设了也不生效，只会让日志变红；客户端身份靠下面的 xtua / xtbz / x-client 表达。
  return {
    brand: BRAND + ' ' + DEVICE_MODEL,
    uuid: '',
    buildnumber: BUILD_NUMBER,
    xtua: 'client=app&tag=' + RC_VERSION + '&platform=Android',
    systemversion: SYSTEM_VERSION,
    incremental: INCREMENTAL,
    accept: 'application/json',
    'x-app-flow': 'v3',
    version: RC_VERSION,
    isphysicaldevice: 'true',
    xtbz: 'ykt',
    'x-client': 'app',
  };
}

// 雨课堂服务器
const RC_SERVERS = {
  yuketang: 'https://www.yuketang.cn',
  pro: 'https://pro.yuketang.cn',
  changjiang: 'https://changjiang.yuketang.cn',
  huanghe: 'https://huanghe.yuketang.cn',
};

// 设备指纹：伪装 OAID 后做 AES-ECB
function deviceCode() {
  return crypto.aesEcbEncrypt(crypto.uuidV4(), Constant.deviceCodeKey);
}

// inf_enc 签名参数
function encParams(params) {
  const enc = {
    _c_0_: crypto.uuidV4().replace(/-/g, ''),
    token: Constant.infEncToken,
    _time: String(Date.now()),
  };
  const merged = Object.assign({}, params, enc);
  const query = Object.keys(merged)
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(String(merged[k])))
    .join('&');
  enc.inf_enc = crypto.md5Hash(query + '&DESKey=' + Constant.infEncKey);
  return enc;
}

// ---------------------------------------------------------------- 类型映射

const ACTIVE_TYPES = {
  0: '未知',
  2: '签到',
  4: '抢答',
  5: '主题讨论',
  11: '选人',
  14: '问卷',
  17: '直播',
  19: '作业',
  23: '评分',
  35: '分组任务',
  40: 'PPT课堂',
  42: '随堂练习',
  43: '投票',
  45: '通知',
  46: '学生反馈',
  47: '计时器',
  49: '白板',
  51: '同步课堂',
  54: '定时签到',
  56: '超星课堂',
  59: '抽签',
  64: '腾讯会议',
  68: '互动练习',
  74: '签退',
  77: 'AI实践',
};

// 签到方式：otherId → 内部类型
const SIGN_TYPES = {
  0: 'normal',
  2: 'qrcode',
  3: 'pattern',
  4: 'location',
  5: 'code',
};

const SIGN_TYPE_LABELS = {
  normal: '普通签到',
  qrcode: '二维码签到',
  pattern: '手势签到',
  location: '位置签到',
  code: '签到码签到',
};

const SIGN_STATUS_TEXTS = {
  1: '签到成功',
  2: '教师代签',
  4: '请假',
  5: '缺勤',
  7: '病假',
  8: '事假',
  9: '迟到',
  10: '早退',
  11: '签到已过期',
  12: '公假',
};

function activeTypeLabel(type) {
  return ACTIVE_TYPES[type] || '未知';
}

function signTypeFromIndex(index) {
  return SIGN_TYPES[Number(index)] || null;
}

module.exports = {
  Constant: Constant,
  RC_SERVERS: RC_SERVERS,
  ACTIVE_TYPES: ACTIVE_TYPES,
  SIGN_TYPES: SIGN_TYPES,
  SIGN_TYPE_LABELS: SIGN_TYPE_LABELS,
  SIGN_STATUS_TEXTS: SIGN_STATUS_TEXTS,
  activeTypeLabel: activeTypeLabel,
  signTypeFromIndex: signTypeFromIndex,
  chaoxingHeaders: chaoxingHeaders,
  chaoxingUserAgent: chaoxingUserAgent,
  rainClassroomHeaders: rainClassroomHeaders,
  deviceCode: deviceCode,
  encParams: encParams,
};
