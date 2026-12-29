// AI 服务商白名单：只支持 DeepSeek 与智谱 BigModel，两家都是 OpenAI 兼容接口。
// 模型名按各家 2026 年底在售的正式 ID 写，避免用到已弃用的别名。

const PROVIDERS = [
  {
    key: 'deepseek',
    name: 'DeepSeek',
    url: 'https://api.deepseek.com/chat/completions',
    site: 'https://platform.deepseek.com/api_keys',
    applyTip: '在 DeepSeek 开放平台创建 API Key，按 token 计费；deepseek-chat 旧别名已弃用，这里用新模型名。',
    models: [
      { id: 'deepseek-flash', name: 'deepseek-flash（快、便宜）' },
      { id: 'deepseek-v4-pro', name: 'deepseek-v4-pro（更强、更贵）' },
    ],
  },
  {
    key: 'bigmodel',
    name: '智谱 BigModel',
    url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    site: 'https://open.bigmodel.cn/usercenter/apikeys',
    applyTip:
      '在智谱 BigModel 官网（open.bigmodel.cn）注册后可免费申请 API Key，glm-4.7-flash 模型输入输出均免费。',
    models: [
      { id: 'glm-4.7-flash', name: 'glm-4.7-flash（免费）' },
      { id: 'glm-5.3-flash', name: 'glm-5.3-flash（收费，便宜）' },
    ],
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

function defaultModel(key) {
  return find(key).models[0].id;
}

// 兼容老配置：按地址认服务商，模型名不被旧值困住
function guessKey(url) {
  const text = String(url || '');
  if (/bigmodel|zhipu/i.test(text)) return 'bigmodel';
  return 'deepseek';
}

module.exports = {
  list: list,
  find: find,
  indexOf: indexOf,
  defaultModel: defaultModel,
  guessKey: guessKey,
};
