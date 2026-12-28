// 网络层：封装 wx.request，手动管理 Cookie。
// 小程序不会自动保存和发送 Cookie，必须自己从响应头解析 Set-Cookie 并在后续请求里带上。

const store = require('./store');

const DEFAULT_TIMEOUT = 15000;

// 拼接 URL 查询串
function buildUrl(url, params) {
  if (!params) return url;
  const parts = [];
  Object.keys(params).forEach((key) => {
    const value = params[key];
    if (value === undefined || value === null) return;
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
  });
  if (parts.length === 0) return url;
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + parts.join('&');
}

// 从 Set-Cookie 头里提取 name=value 对。
// 响应头可能是数组，也可能是逗号分隔的单个字符串；Expires 里的逗号需要跳过，
// 因此只在「逗号 + 空白 + token=」的位置切分。
function parseSetCookie(header) {
  if (!header) return [];
  const raw = Array.isArray(header) ? header : [header];
  const out = [];

  raw.forEach((line) => {
    // 逗号后紧跟 token= 才算新 Cookie 的起点，避免切碎 Expires=Wed, 21 Oct 2015 07:28:00 GMT
    const cookies = String(line).split(/,(?=\s*[^=;,\s]+=)/);

    cookies.forEach((cookie) => {
      // 先按分号切出第一段 name=value
      const segments = cookie.split(';');
      const first = segments[0] || '';
      const eq = first.indexOf('=');
      if (eq <= 0) return;
      const name = first.slice(0, eq).trim();
      const value = first.slice(eq + 1).trim();
      if (!name) return;
      // 只保留未过期的 Cookie
      let expired = false;
      segments.slice(1).forEach((attr) => {
        const t = attr.trim().toLowerCase();
        if (t.indexOf('max-age=') === 0 && Number(t.slice(8)) <= 0) expired = true;
      });
      if (!expired) out.push({ name: name, value: value });
    });
  });

  return out;
}

// 合并多个 Set-Cookie 头：后出现的同名 Cookie 覆盖先出现的
function mergeSetCookie(header, existing) {
  const parsed = parseSetCookie(header);
  if (parsed.length === 0) return existing;
  const map = {};
  existing.forEach((c) => {
    map[c.name] = c.value;
  });
  parsed.forEach((c) => {
    map[c.name] = c.value;
  });
  return Object.keys(map).map((k) => ({ name: k, value: map[k] }));
}

// 把 "a=1; b=2" 这样的 Cookie 串解析成 [{name, value}]
function parseCookieString(text) {
  if (!text) return [];
  return String(text)
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.indexOf('=') > 0)
    .map((part) => ({
      name: part.slice(0, part.indexOf('=')).trim(),
      value: part.slice(part.indexOf('=') + 1).trim(),
    }))
    .filter((c) => c.name && c.name.toLowerCase() !== 'cookie');
}

function cookieHeader(cookies) {
  return cookies.map((c) => c.name + '=' + c.value).join('; ');
}

/**
 * 发送请求。
 * @param {Object} options
 *   url      完整 URL 或相对路径（相对路径需要 baseUrl）
 *   method   GET / POST
 *   params   查询参数
 *   body     请求体对象，form 时按 x-www-form-urlencoded 编码，json 时 JSON.stringify
 *   headers  额外请求头
 *   userId   账号 uid；空字符串表示使用临时 Cookie 桶（登录前）
 *   baseUrl  相对路径的前缀
 *   bodyType 'form' | 'json'
 *   timeout  超时毫秒
 *   raw      true 时返回原始字符串，不尝试 JSON 解析
 *   manualRedirect true 时拦截 3xx 跳转，只取那一跳的响应头与 Cookie
 */
function request(options) {
  const method = (options.method || 'GET').toUpperCase();
  const userId = options.userId === undefined ? '' : options.userId;
  const bodyType = options.bodyType || 'form';
  const baseUrl = options.baseUrl || '';
  const fullUrl = buildUrl(baseUrl + options.url, options.params);

  const cookies = store.getCookies(userId);

  const header = Object.assign(
    {
      'content-type':
        bodyType === 'json'
          ? 'application/json'
          : 'application/x-www-form-urlencoded',
    },
    options.headers || {}
  );
  if (cookies.length > 0) {
    header.Cookie = cookieHeader(cookies);
  }

  let data;
  if (options.body !== undefined && options.body !== null) {
    if (typeof options.body === 'string') {
      data = options.body;
    } else if (bodyType === 'json') {
      data = JSON.stringify(options.body);
    } else {
      const parts = [];
      Object.keys(options.body).forEach((key) => {
        const value = options.body[key];
        if (value === undefined || value === null) return;
        parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
      });
      data = parts.join('&');
    }
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      resolve(payload);
    };

    // 把响应里的 Cookie 收进桶里：优先用 wx 解析好的 res.cookies，再补 Set-Cookie 头
    const saveCookies = (resHeader, resCookies) => {
      let merged = cookies;
      const setCookie =
        resHeader && (resHeader['set-cookie'] || resHeader['Set-Cookie']);
      if (setCookie) merged = mergeSetCookie(setCookie, merged);
      if (resCookies && resCookies.length) merged = mergeSetCookie(resCookies, merged);
      if (merged !== cookies) store.setCookies(userId, merged);
      return merged;
    };

    const config = {
      url: fullUrl,
      method: method,
      header: header,
      data: data,
      timeout: options.timeout || DEFAULT_TIMEOUT,
      dataType: 'other', // 自己做 JSON 解析，避免小程序把非 JSON 响应判为失败
      responseType: 'text',
      success(res) {
        saveCookies(res.header, res.cookies);

        let parsed = res.data;
        if (!options.raw && typeof res.data === 'string') {
          const text = res.data.trim();
          if (text && (text[0] === '{' || text[0] === '[')) {
            try {
              parsed = JSON.parse(text);
            } catch (e) {
              parsed = res.data;
            }
          }
        }

        finish({
          ok: res.statusCode >= 200 && res.statusCode < 400,
          statusCode: res.statusCode,
          header: res.header || {},
          data: parsed,
          raw: res.data,
          cookies: store.getCookies(userId),
        });
      },
      fail(err) {
        finish({
          ok: false,
          statusCode: 0,
          header: {},
          data: null,
          raw: '',
          error: err && err.errMsg ? err.errMsg : 'request failed',
          cookies: store.getCookies(userId),
        });
      },
    };

    // manual：拦截重定向，拿到 302 那一跳的响应头（回调的 Cookie 就挂在那一跳上）
    // 只在需要时传，老基础库对这个字段不认，少传少风险
    if (options.manualRedirect) config.redirect = 'manual';

    const task = wx.request(config);

    // 3xx 时客户端不跳转，onHeadersReceived 给到的就是这一跳的头
    if (
      options.manualRedirect &&
      task &&
      typeof task.onHeadersReceived === 'function'
    ) {
      task.onHeadersReceived((res) => {
        const h = (res && res.header) || {};
        saveCookies(h, res && res.cookies);
        finish({
          ok: true,
          statusCode: (res && res.statusCode) || 0,
          header: h,
          location: h.Location || h.location || '',
          data: null,
          raw: '',
          intercepted: true,
          cookies: store.getCookies(userId),
        });
      });
    }
  });
}

/**
 * 上传文件（multipart/form-data）。
 * 用于拍照签到的人脸/照片上传（学习通云盘、七牛）。
 * @param {Object} options
 *   url      完整 URL
 *   filePath 本地临时文件路径
 *   name     表单字段名，默认 file
 *   formData 其他表单字段（值必须是字符串）
 *   headers  额外请求头
 *   userId   Cookie 桶
 *   raw      true 时不尝试 JSON 解析
 */
function uploadFile(options) {
  const userId = options.userId === undefined ? '' : options.userId;
  const cookies = store.getCookies(userId);
  const header = Object.assign({}, options.headers || {});
  if (cookies.length > 0) header.Cookie = cookieHeader(cookies);

  const formData = {};
  if (options.formData) {
    Object.keys(options.formData).forEach((key) => {
      const value = options.formData[key];
      if (value === undefined || value === null) return;
      formData[key] = String(value);
    });
  }

  return new Promise((resolve) => {
    wx.uploadFile({
      url: options.url,
      filePath: options.filePath,
      name: options.name || 'file',
      formData: formData,
      header: header,
      timeout: options.timeout || 60000,
      success(res) {
        const setCookie =
          (res.header && (res.header['set-cookie'] || res.header['Set-Cookie'])) ||
          null;
        if (setCookie) {
          store.setCookies(userId, mergeSetCookie(setCookie, cookies));
        }

        let parsed = res.data;
        if (!options.raw && typeof res.data === 'string') {
          const text = res.data.trim();
          if (text && (text[0] === '{' || text[0] === '[')) {
            try {
              parsed = JSON.parse(text);
            } catch (e) {
              parsed = res.data;
            }
          }
        }

        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 400,
          statusCode: res.statusCode,
          header: res.header || {},
          data: parsed,
          raw: res.data,
        });
      },
      fail(err) {
        resolve({
          ok: false,
          statusCode: 0,
          header: {},
          data: null,
          raw: '',
          error: err && err.errMsg ? err.errMsg : 'upload failed',
        });
      },
    });
  });
}

// 下载文件到本地临时路径（人脸图片复上传时用）
function download(url, userId) {
  const cookies = store.getCookies(userId === undefined ? '' : userId);
  const header = {};
  if (cookies.length > 0) header.Cookie = cookieHeader(cookies);

  return new Promise((resolve) => {
    wx.downloadFile({
      url: url,
      header: header,
      timeout: 30000,
      success(res) {
        if (res.statusCode === 200) {
          resolve({ ok: true, path: res.tempFilePath, statusCode: res.statusCode });
        } else {
          resolve({ ok: false, path: '', statusCode: res.statusCode });
        }
      },
      fail(err) {
        resolve({ ok: false, path: '', error: err && err.errMsg ? err.errMsg : 'download failed' });
      },
    });
  });
}

module.exports = {
  request: request,
  uploadFile: uploadFile,
  download: download,
  buildUrl: buildUrl,
  parseSetCookie: parseSetCookie,
  parseCookieString: parseCookieString,
  cookieHeader: cookieHeader,
};
