// AI 服务商白名单：只支持 DeepSeek 与智谱 BigModel，两家都是 OpenAI 兼容接口。
// 对应原工程 lib/utils/ai_helper.dart 里可自填接口的做法，这里收敛成固定两家，避免填错地址。

const PROVIDERS = [
  {
    key: 'deepseek',
    name: 'DeepSeek',
    url: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
    site: 'https://platform.deepseek.com/api_keys',
    applyTip: '在 DeepSeek 开放平台创建 API Key，按 token 计费。',
  },
  {
    key: 'bigmodel',
    name: '智谱 BigModel',
    url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    model: 'glm-4-flash',
    site: 'https://open.bigmodel.cn/usercenter/apikeys',
    applyTip:
      '在智谱 BigModel 官网（open.bigmodel.cn）注册后可免费申请 API Key，glm-4-flash 模型免费调用。',
  },
];

function list() {
  return PROVIDERS;
}

function find(key) {
  for (let i = 0; i < PROVIDERS.length; i += 1) {
    if (PROVIDERS[i].key === key) return PROVIDERS[i];
  }
  return PROVIDERS[0];
}

function indexOf(key) {
  for (let i = 0; i < PROVIDERS.length; i += 1) {
    if (PROVIDERS[i].key === key) return i;
  }
  return 0;
}

// 老版本存的是自由填写的地址，按域名认回服务商
function guessKey(url) {
  const text = String(url || '');
  if (/bigmodel|zhipu/i.test(text)) return 'bigmodel';
  return 'deepseek';
}

module.exports = { list: list, find: find, indexOf: indexOf, guessKey: guessKey };
