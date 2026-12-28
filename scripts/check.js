// 离线自检脚本：不依赖微信开发者工具，检查所有 JS 能否加载、WXML 绑定的事件是否都存在。
// 用法：node scripts/check.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

// ---------------------------------------------------------------- 模拟小程序环境

const storage = {};

global.wx = {
  getStorageSync: (k) => (storage[k] === undefined ? '' : storage[k]),
  setStorageSync: (k, v) => {
    storage[k] = v;
  },
  removeStorageSync: (k) => {
    delete storage[k];
  },
  clearStorageSync: () => {
    Object.keys(storage).forEach((k) => delete storage[k]);
  },
  getStorageInfoSync: () => ({ keys: Object.keys(storage) }),
  request: (opts) => {
    if (opts && opts.fail) setTimeout(() => opts.fail({ errMsg: 'mock' }), 0);
  },
  uploadFile: () => {},
  downloadFile: () => {},
  connectSocket: () => ({
    send: () => {},
    close: () => {},
    onOpen: () => {},
    onMessage: () => {},
    onError: () => {},
    onClose: () => {},
  }),
  getLocation: (opts) => opts && opts.fail && opts.fail({ errMsg: 'mock' }),
  chooseLocation: (opts) => opts && opts.fail && opts.fail({ errMsg: 'mock' }),
  chooseMedia: (opts) => opts && opts.fail && opts.fail({ errMsg: 'mock' }),
  scanCode: (opts) => opts && opts.fail && opts.fail({ errMsg: 'mock' }),
  showToast: () => {},
  showModal: () => {},
  setNavigationBarTitle: () => {},
  setClipboardData: () => {},
  getSystemInfoSync: () => ({ platform: 'devtools', system: 'devtools' }),
  canIUse: () => true,
};

let captured = null;
global.Page = (options) => {
  captured = options;
};
global.Component = (options) => {
  captured = options;
};
global.getApp = () => ({ globalData: {} });
global.App = () => {};

// ---------------------------------------------------------------- 工具函数

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    if (entry.name === 'node_modules' || entry.name === 'scripts') return;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
  return out;
}

const files = walk(ROOT, []);
const jsFiles = files.filter((f) => f.endsWith('.js'));
const wxmlFiles = files.filter((f) => f.endsWith('.wxml'));
const jsonFiles = files.filter((f) => f.endsWith('.json'));

const problems = [];

// 1. 所有 JS 可加载
jsFiles.forEach((file) => {
  captured = null;
  try {
    require(file);
  } catch (e) {
    problems.push('加载失败 ' + path.relative(ROOT, file) + '：' + e.message);
    return;
  }
  if (file.includes('/pages/') && !captured) {
    problems.push('页面没有调用 Page() ' + path.relative(ROOT, file));
    return;
  }

  // 2. WXML 里绑定的事件必须存在
  if (captured && file.includes('/pages/')) {
    const wxml = file.replace(/\.js$/, '.wxml');
    if (fs.existsSync(wxml)) {
      const source = fs.readFileSync(wxml, 'utf8');
      const handlers = new Set();
      const re = /(?:bind|catch)[a-z]*\s*=\s*"([A-Za-z_$][\w$]*)"/g;
      let m = re.exec(source);
      while (m) {
        handlers.add(m[1]);
        m = re.exec(source);
      }
      handlers.forEach((name) => {
        if (typeof captured[name] !== 'function') {
          problems.push(
            path.relative(ROOT, wxml) + ' 绑定了 ' + name + '，但 ' + path.basename(file) + ' 里没有这个方法'
          );
        }
      });
    } else {
      problems.push('缺少模板 ' + path.relative(ROOT, wxml));
    }
  }
});

// 3. 页面清单里的四件套是否齐全
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
appJson.pages.forEach((page) => {
  ['js', 'wxml', 'json'].forEach((ext) => {
    const file = path.join(ROOT, page + '.' + ext);
    if (!fs.existsSync(file)) problems.push('缺少文件 ' + page + '.' + ext);
  });
});

// 4. 所有 JSON 配置可解析
jsonFiles.forEach((file) => {
  try {
    JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    problems.push('JSON 解析失败 ' + path.relative(ROOT, file) + '：' + e.message);
  }
});

// 5. API 层导出的函数都在
const apiFiles = files.filter((f) => f.includes('/api/') && f.endsWith('.js'));
apiFiles.forEach((file) => {
  const mod = require(file);
  if (!mod || typeof mod !== 'object' || Object.keys(mod).length === 0) {
    problems.push('API 没有导出内容 ' + path.relative(ROOT, file));
  }
});

if (problems.length === 0) {
  console.log('通过：' + jsFiles.length + ' 个 JS、' + wxmlFiles.length + ' 个模板、' + appJson.pages.length + ' 个页面全部正常。');
} else {
  console.log('发现 ' + problems.length + ' 个问题：');
  problems.forEach((p) => console.log(' - ' + p));
  process.exitCode = 1;
}
