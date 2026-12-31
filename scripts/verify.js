// 移植保真度检查：不看运行效果，专门抓「代码接错了」的那几类问题
// 用法：node scripts/verify.js
//   失败(fail) = 一定会出 bug，必须修
//   警告(warn) = 可能出 bug，人工确认

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const fails = [];
const warns = [];
const info = [];

function fail(msg) {
  fails.push(msg);
}
function warn(msg) {
  warns.push(msg);
}
function read(p) {
  return fs.readFileSync(path.join(ROOT, p), 'utf8');
}
function exists(p) {
  return fs.existsSync(path.join(ROOT, p));
}
function walk(dir, ext, out) {
  out = out || [];
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return out;
  fs.readdirSync(full).forEach((name) => {
    // 与 project.config.json packOptions.ignore 的 folder 项保持一致（另加 node_modules）
    if (
      ['node_modules', 'tools', 'miniprogram', 'cloudfunctions'].indexOf(name) >= 0 ||
      name.charAt(0) === '.'
    ) return;
    const rel = path.posix.join(dir, name);
    const st = fs.statSync(path.join(ROOT, rel));
    if (st.isDirectory()) walk(rel, ext, out);
    else if (rel.endsWith(ext)) out.push(rel);
  });
  return out;
}

// ---------------------------------------------------------------- 1. 页面四件套
const appJson = JSON.parse(read('app.json'));
const pages = appJson.pages || [];
pages.forEach((p) => {
  ['.js', '.wxml', '.json'].forEach((ext) => {
    if (!exists(p + ext)) fail('页面文件缺失：' + p + ext);
  });
});
info.push('页面 ' + pages.length + ' 个');

// ---------------------------------------------------------------- 2. WXML 事件有没有对应方法
const EVENT_RE = /\b(?:bind|catch)([a-zA-Z]+)\s*=\s*"([^"{}]+)"/g;
walk('.', '.wxml').forEach((file) => {
  if (file.indexOf('/') < 0) return;
  const js = file.replace(/\.wxml$/, '.js');
  if (!exists(js)) return;
  const jsText = read(js);
  const wxml = read(file);
  const seen = {};
  let m;
  EVENT_RE.lastIndex = 0;
  while ((m = EVENT_RE.exec(wxml))) {
    const name = m[2].trim();
    if (!name || seen[name]) continue;
    seen[name] = true;
    const defined =
      new RegExp('\\b' + name + '\\s*\\(').test(jsText) ||
      new RegExp('\\b' + name + '\\s*[:=]').test(jsText);
    if (!defined) fail(file + ' 绑定了 ' + name + '，但 ' + js + ' 里没有这个方法');
  }
});

// ---------------------------------------------------------------- 3. setData 的字段有没有声明
// 用括号配对取出完整的 data:{...}，再只认第一层的 key
function extractDataKeys(text) {
  const keys = {};
  const idx = text.search(/\bdata\s*:\s*\{/);
  if (idx < 0) return keys;
  const start = text.indexOf('{', idx);
  let depth = 0;
  let end = -1;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) { end = i; break; }
    }
  }
  if (end < 0) return keys;
  const body = text.slice(start + 1, end);
  let d = 0;
  body.split('\n').forEach((line) => {
    const key = (line.match(/^\s*([a-zA-Z_$][\w$]*)\s*:/) || [])[1];
    if (key && d === 0) keys[key] = true;
    d += (line.match(/[\{\[]/g) || []).length - (line.match(/[\}\]]/g) || []).length;
  });
  return keys;
}

walk('pages', '.js').forEach((file) => {
  const text = read(file);
  const declared = extractDataKeys(text);
  const setRe = /setData\(\s*\{([\s\S]*?)\}\s*\)/g;
  let m;
  const unknown = {};
  while ((m = setRe.exec(text))) {
    const body = m[1];
    let depth = 0;
    body.split('\n').forEach((line) => {
      const opens = (line.match(/[\{\[]/g) || []).length;
      const closes = (line.match(/[\}\]]/g) || []).length;
      const key = (line.match(/^\s*([a-zA-Z_$][\w$]*)\s*:/) || [])[1];
      if (key && depth === 0 && !declared[key]) unknown[key] = true;
      depth += opens - closes;
    });
  }
  const keys = Object.keys(unknown);
  if (keys.length > 6) {
    warn(file + ' setData 了 ' + keys.length + ' 个未在 data 声明的字段，可能是拼写问题：' + keys.slice(0, 6).join(', '));
  } else if (keys.length) {
    warn(file + ' setData 未声明字段：' + keys.join(', '));
  }
});

// ---------------------------------------------------------------- 4. 接口 URL 必须走 baseUrl 或 https
walk('api', '.js').forEach((file) => {
  const text = read(file);
  const re = /url\s*:\s*([^,\n]+)/g;
  let m;
  while ((m = re.exec(text))) {
    const expr = m[1].trim();
    if (expr === 'url') continue; // 透传参数
    // 只抓真问题：以 / 开头的相对地址（没拼域名，必失效）、http:// 明文
    if (/^['"]\//.test(expr)) {
      fail(file + ' 的接口地址是裸路径，缺少域名前缀：' + expr.slice(0, 60));
    } else if (/^['"]http:\/\//.test(expr)) {
      fail(file + ' 的接口地址是 http 明文，小程序会拒绝：' + expr.slice(0, 60));
    }
  }
});

// ---------------------------------------------------------------- 5. 不许绕过 http 层直连
walk('.', '.js').forEach((file) => {
  if (file === 'utils/http.js' || file.indexOf('scripts/') === 0) return;
  const text = read(file);
  if (/wx\.request\(/.test(text)) warn(file + ' 直接调用 wx.request，会丢 Cookie，应走 utils/http');
});

// ---------------------------------------------------------------- 6. 原生输入组件必须有显式颜色（深色模式回归）
const appWxss = read('app.wxss');
if (!/\.field\s*\{[^}]*color\s*:/.test(appWxss)) {
  fail('app.wxss 的 .field 没写显式 color：微信深色模式下原生 input 会黑字黑底看不见');
}
if (!/\.field\s*\{[^}]*background-color\s*:/.test(appWxss)) {
  warn('app.wxss 的 .field 建议写显式 background-color，避免深色模式反色不一致');
}

// ---------------------------------------------------------------- 7. 与原版接口清单对拍
let ref = [];
try {
  ref = JSON.parse(read('scripts/reference-endpoints.json'));
} catch (e) {
  warn('没有 scripts/reference-endpoints.json，跳过与原版的接口对拍');
}
if (ref.length) {
  const ours = new Set();
  walk('api', '.js').forEach((file) => {
    const text = read(file);
    const re = /['"]((?:\/api|\/v|\/mooc1)[^'"]*)['"]/g;
    let m;
    while ((m = re.exec(text))) ours.add(m[1].split('?')[0]);
  });
  const missing = ref.filter((u) => !ours.has(u));
  const extra = Array.from(ours).filter((u) => ref.indexOf(u) < 0);
  if (missing.length) {
    info.push('原版有、我们未接：' + missing.join(' '));
  }
  if (extra.length) {
    info.push('我们有、原版没有：' + extra.join(' '));
  }
}

// ---------------------------------------------------------------- 输出
const line = '----------------------------------------';
console.log(line);
if (info.length) {
  console.log('【信息】');
  info.forEach((x) => console.log('  · ' + x));
}
if (warns.length) {
  console.log('【警告 ' + warns.length + ' 条】');
  warns.forEach((x) => console.log('  ! ' + x));
}
if (fails.length) {
  console.log('【失败 ' + fails.length + ' 条】');
  fails.forEach((x) => console.log('  x ' + x));
  console.log(line);
  console.log('结论：有问题，必须修。');
  process.exit(1);
}
console.log(line);
console.log('结论：结构与接线检查通过（失败 0，警告 ' + warns.length + '）。');