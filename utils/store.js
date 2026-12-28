// 本地存储：账号列表、当前会话、各账号 Cookie。
// 对应原工程 lib/session/account.dart + lib/session/cookie.dart + lib/utils/storage.dart。

const ACCOUNTS_KEY = 'ch_accounts';
const SESSION_KEY = 'ch_current_session';
const COOKIE_PREFIX = 'ch_cookies_';
const TEMP_KEY = '__temp__';
const UNIQUE_ID_KEY = 'ch_unique_id';

function readJSON(key, fallback) {
  try {
    const v = wx.getStorageSync(key);
    if (v === '' || v === undefined || v === null) return fallback;
    return v;
  } catch (e) {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    wx.setStorageSync(key, value);
    return true;
  } catch (e) {
    return false;
  }
}

// ---------------------------------------------------------------- Cookie

// 临时桶：登录完成前使用 userId === ''
function getCookies(userId) {
  const key = COOKIE_PREFIX + (userId || TEMP_KEY);
  return readJSON(key, []);
}

function setCookies(userId, cookies) {
  const key = COOKIE_PREFIX + (userId || TEMP_KEY);
  return writeJSON(key, cookies);
}

function clearCookies(userId) {
  try {
    wx.removeStorageSync(COOKIE_PREFIX + (userId || TEMP_KEY));
  } catch (e) {
    // 忽略
  }
}

// 登录成功后把临时 Cookie 迁移到该账号
function saveTempCookies(userId) {
  const temp = getCookies('');
  if (temp.length === 0) return;
  setCookies(userId, temp);
  clearCookies('');
}

// ---------------------------------------------------------------- 账号

function getAccounts() {
  return readJSON(ACCOUNTS_KEY, []);
}

function saveAccounts(list) {
  return writeJSON(ACCOUNTS_KEY, list);
}

function getCurrentSession() {
  return readJSON(SESSION_KEY, null);
}

function setCurrentSession(uid) {
  if (!uid) {
    try {
      wx.removeStorageSync(SESSION_KEY);
    } catch (e) {
      // 忽略
    }
    return;
  }
  writeJSON(SESSION_KEY, uid);

  // 当前账号置顶
  const list = getAccounts();
  const index = list.findIndex((a) => a.uid === uid);
  if (index > 0) {
    const item = list.splice(index, 1)[0];
    list.unshift(item);
    saveAccounts(list);
  }
}

function getAccountById(uid) {
  return getAccounts().find((a) => a.uid === uid) || null;
}

function getCurrentUser() {
  const uid = getCurrentSession();
  if (!uid) return null;
  return getAccountById(uid);
}

// 新增或更新账号
function addAccount(user) {
  const list = getAccounts();
  const index = list.findIndex((a) => a.uid === user.uid);
  if (index >= 0) {
    list[index] = user;
  } else {
    list.push(user);
  }
  saveAccounts(list);
  saveTempCookies(user.uid);
  if (!getCurrentSession()) {
    setCurrentSession(user.uid);
  }
}

function removeAccount(uid) {
  const list = getAccounts().filter((a) => a.uid !== uid);
  saveAccounts(list);
  clearCookies(uid);
  if (getCurrentSession() === uid) {
    setCurrentSession(list.length > 0 ? list[0].uid : null);
  }
}

// ---------------------------------------------------------------- 设备标识

// 对应 ApiService.uniqueId：首次生成后持久化
function getUniqueId() {
  let id = readJSON(UNIQUE_ID_KEY, null);
  if (!id) {
    const crypto = require('./crypto');
    id = crypto.uuidV4().replace(/-/g, '');
    writeJSON(UNIQUE_ID_KEY, id);
  }
  return id;
}

// ------------------------------------------------------------ 雨课堂 token
// bearer / lessonToken 需要跟着 lessonId 绑定，避免跨课堂复用旧 token。

const RC_TOKEN_PREFIX = 'ch_rc_token_';

function setRCToken(uid, token) {
  if (!uid) return false;
  const data = Object.assign({}, token || {});
  data.updateTime = Date.now();
  return writeJSON(RC_TOKEN_PREFIX + uid, data);
}

function getRCToken(uid) {
  if (!uid) return null;
  return readJSON(RC_TOKEN_PREFIX + uid, null);
}

function clearRCToken(uid) {
  if (!uid) return;
  try {
    wx.removeStorageSync(RC_TOKEN_PREFIX + uid);
  } catch (e) {
    // 忽略
  }
}


// 登录阶段用的是临时桶（userId === ''），登录成功拿到 uid 后要把 Cookie 迁过去，
// 否则后续按 uid 发请求时读不到登录态。
function promoteCookies(uid) {
  if (!uid) return;
  const temp = getCookies('');
  if (!temp || temp.length === 0) return;
  const existing = getCookies(uid);
  setCookies(uid, mergeCookieLists(existing, temp));
  setCookies('', []);
}

function mergeCookieLists(base, extra) {
  const map = {};
  (base || []).concat(extra || []).forEach((c) => {
    if (!c || !c.name) return;
    map[c.name] = c;
  });
  return Object.keys(map).map((k) => map[k]);
}

// ---------------------------------------------------------- 自动登录凭证
// 只做可逆混淆，避免密码以明文躺在 storage 里被直接看到。
const CRED_KEY = 'login_cred_v1';
const CRED_SALT = 'courseHelper.LOGIN';

function xorHex(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i) ^ CRED_SALT.charCodeAt(i % CRED_SALT.length);
    out += ('0000' + c.toString(16)).slice(-4);
  }
  return out;
}

function unxorHex(hex) {
  if (!hex) return '';
  let out = '';
  for (let i = 0; i + 4 <= hex.length; i += 4) {
    const c = parseInt(hex.slice(i, i + 4), 16) ^ CRED_SALT.charCodeAt((i / 4) % CRED_SALT.length);
    out += String.fromCharCode(c);
  }
  return out;
}

function saveCredential(platform, username, password) {
  try {
    const all = readJSON(CRED_KEY, {});
    all[platform] = { u: username, p: xorHex(password || ''), t: Date.now() };
    wx.setStorageSync(CRED_KEY, JSON.stringify(all));
  } catch (e) {
    // 忽略
  }
}

function getCredential(platform) {
  try {
    const all = readJSON(CRED_KEY, {});
    const item = all[platform];
    if (!item || !item.u) return null;
    return { username: item.u, password: unxorHex(item.p) };
  } catch (e) {
    return null;
  }
}

function clearCredential(platform) {
  try {
    const all = readJSON(CRED_KEY, {});
    if (platform) delete all[platform];
    else {
      wx.removeStorageSync(CRED_KEY);
      return;
    }
    wx.setStorageSync(CRED_KEY, JSON.stringify(all));
  } catch (e) {
    // 忽略
  }
}

module.exports = {
  getCookies: getCookies,
  setCookies: setCookies,
  clearCookies: clearCookies,
  saveTempCookies: saveTempCookies,
  getAccounts: getAccounts,
  saveAccounts: saveAccounts,
  getCurrentSession: getCurrentSession,
  setCurrentSession: setCurrentSession,
  getAccountById: getAccountById,
  getCurrentUser: getCurrentUser,
  addAccount: addAccount,
  removeAccount: removeAccount,
  getUniqueId: getUniqueId,
  setRCToken: setRCToken,
  getRCToken: getRCToken,
  clearRCToken: clearRCToken,
  saveCredential: saveCredential,
  getCredential: getCredential,
  clearCredential: clearCredential,
  promoteCookies: promoteCookies,
};
