// 运行日志：内存环形缓冲 + 本地持久化，页面可订阅。
// 对应原工程 lib/utils/logger.dart（精简版）。

const MAX_MEMORY = 300;
const STORAGE_KEY = 'ch_logs';

let buffer = [];
let seq = 0;

function load() {
  if (buffer.length > 0) return;
  try {
    const saved = wx.getStorageSync(STORAGE_KEY);
    if (Array.isArray(saved)) buffer = saved;
  } catch (e) {
    buffer = [];
  }
}

function stamp() {
  const d = new Date();
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function push(level, text, extra) {
  load();
  seq += 1;
  const line = {
    id: seq,
    time: stamp(),
    level: level,
    text: String(text),
    extra: extra ? safeString(extra) : '',
  };
  buffer.push(line);
  if (buffer.length > MAX_MEMORY) buffer.shift();
  try {
    wx.setStorageSync(STORAGE_KEY, buffer.slice(-120));
  } catch (e) {
    // 存储失败不影响主流程
  }
  return line;
}

function safeString(value) {
  try {
    if (typeof value === 'string') return value.slice(0, 1200);
    return JSON.stringify(value).slice(0, 1200);
  } catch (e) {
    return String(value);
  }
}

function info(text, extra) {
  return push('info', text, extra);
}

function warn(text, extra) {
  return push('warn', text, extra);
}

function error(text, extra) {
  return push('error', text, extra);
}

function all() {
  load();
  return buffer.slice();
}

function tail(n) {
  load();
  return buffer.slice(-(n || 80));
}

// 直接可读的文本行，用于「复制日志」和纯文本展示（tail 返回的是对象）
function textTail(n) {
  return tail(n).map((line) => line.time + ' ' + (line.level === 'info' ? '' : '[' + line.level + '] ') + line.text);
}

function clear() {
  buffer = [];
  try {
    wx.removeStorageSync(STORAGE_KEY);
  } catch (e) {
    // 忽略
  }
}

module.exports = {
  info: info,
  warn: warn,
  error: error,
  all: all,
  tail: tail,
  textTail: textTail,
  clear: clear,
};
