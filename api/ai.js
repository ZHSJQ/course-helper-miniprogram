// AI 自动答题：OpenAI 兼容的 Chat Completions 接口（仅支持 DeepSeek / 智谱 BigModel）。
// 对应原工程 lib/utils/ai_helper.dart。

const http = require('../utils/http');
const settings = require('../utils/settings');
const log = require('../utils/log');

const SYSTEM_PROMPT = [
  '你是一个全能的答题机器人。请根据用户提供的文字和图片（如果有），严格按照 JSON 格式返回答案。',
  '规则：',
  '1. 如果提供了图片，请优先阅读图片上的完整题目和选项，因为文字提取可能缺失（尤其是图片选项）。',
  '2. 单选题：返回选项的字母键，例如 {"answer": ["A"]}',
  '3. 多选题：返回多个选项的字母键，例如 {"answer": ["A", "C"]}',
  '4. 填空题：返回填空的文字或数字，如果多个空则按顺序返回数组。除了答案本身，绝对不要包含任何标点符号、解释或空格。例如 {"answer": ["114514"]}',
  '5. 主观题：返回正常的简短回答。',
  '无论发生什么，你的回复只能包含一个合法的 JSON 对象，不要包含 ```json 等 markdown 标记。',
].join('\n');

// 按当前服务商取 Key 与模型：两家各有一套配置，切服务商不会互相覆盖
function credentials() {
  const provider = settings.get('aiProvider') || 'deepseek';
  const keys = settings.get('aiKeys') || {};
  const models = settings.get('aiModels') || {};
  const key = keys[provider] || settings.get('aiKey') || '';
  const model = models[provider] || settings.get('aiModel') || '';
  return { provider: provider, key: key, model: model, url: settings.get('aiUrl') };
}

const TYPE_LABELS = {
  1: '单选题',
  2: '多选题',
  3: '投票题',
  4: '填空题',
  5: '主观题',
};

function normalizeUrl(url) {
  let apiUrl = String(url || '').trim();
  if (!apiUrl) apiUrl = 'https://api.deepseek.com/chat/completions';
  if (apiUrl.slice(-1) === '/') apiUrl = apiUrl.slice(0, -1);
  if (apiUrl.indexOf('/chat/completions') < 0) apiUrl += '/chat/completions';
  return apiUrl;
}

// 从模型回复里抠出 JSON
function extractJson(text) {
  const str = String(text || '').trim();
  const first = str.indexOf('{');
  const last = str.lastIndexOf('}');
  if (first < 0 || last <= first) return null;
  try {
    return JSON.parse(str.slice(first, last + 1));
  } catch (e) {
    return null;
  }
}

/**
 * 询问 AI。
 * @param {Object} problem {body, problemType, options: [{key, value}]}
 * @param {Object} options {imageUrl}
 * @returns {Promise<string[]|null>}
 */
async function ask(problem, options) {
  const opts = options || {};
  const cred = credentials();
  const apiKey = cred.key;
  if (!apiKey) {
    log.error('AI 答题失败：未配置 API Key');
    return null;
  }

  let questionText = '题目：' + (problem.body || '') + '\n';
  questionText += '题型：' + (TYPE_LABELS[problem.problemType] || '未知') + '\n';
  if (problem.options && problem.options.length) {
    questionText += '选项文本：\n';
    problem.options.forEach((opt) => {
      questionText += opt.key + '. ' + opt.value + '\n';
    });
  }

  const userContent = [{ type: 'text', text: questionText }];
  if (opts.imageUrl) {
    userContent.push({ type: 'image_url', image_url: { url: opts.imageUrl } });
  }

  const payload = {
    model: cred.model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ],
    temperature: 0.1,
  };

  const res = await http.request({
    url: normalizeUrl(cred.url),
    method: 'POST',
    body: payload,
    bodyType: 'json',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
    },
    userId: '',
    timeout: 45000,
  });

  if (!res.ok || !res.data) {
    log.error('AI 请求失败', res.error || res.statusCode);
    return null;
  }

  if (!res.data.choices || !res.data.choices[0] || !res.data.choices[0].message) {
    log.error('AI 返回结构异常', res.data);
    return null;
  }

  const content = res.data.choices[0].message.content;
  const decoded = extractJson(content);
  if (!decoded) {
    log.error('AI 返回内容不是 JSON', content);
    return null;
  }

  const ans = decoded.answer;
  let list;
  if (Array.isArray(ans)) list = ans.map((e) => String(e));
  else if (ans !== undefined && ans !== null) list = [String(ans)];
  else return null;

  const type = problem.problemType;

  // 多选：把 ["AB"] / ["A,B"] 拆成 ["A","B"]
  if (type === 2) {
    if (list.length === 1 && list[0].length > 1) {
      const cleaned = list[0].replace(/[^A-Za-z]/g, '');
      if (cleaned) {
        return cleaned.toUpperCase().split('').filter((v, i, arr) => arr.indexOf(v) === i).sort();
      }
    }
    const normalized = [];
    list.forEach((item) => {
      const v = String(item).trim().toUpperCase();
      if (v && normalized.indexOf(v) < 0) normalized.push(v);
    });
    return normalized.length ? normalized.sort() : null;
  }

  // 单选 / 投票
  if (type === 1 || type === 3) {
    const normalized = list.map((item) => String(item).trim().toUpperCase()).filter((v) => v);
    return normalized.length ? normalized : null;
  }

  // 填空：只去首尾空格
  if (type === 4) {
    const normalized = list.map((item) => String(item).trim());
    return normalized.length ? normalized : null;
  }

  return list;
}

// 连通性测试：只发一句话，验证「地址 + Key + 模型名」三者对不对。
// 对应 Flutter 版 lib/pages/debug/ai_test_page.dart 的作用（不搬图片测试，够用）。
async function ping() {
  const cred = credentials();
  const apiKey = cred.key;
  if (!apiKey) return { ok: false, cost: 0, message: '还没填 API Key' };
  const url = normalizeUrl(cred.url);
  const t0 = Date.now();
  const res = await http.request({
    url: url,
    method: 'POST',
    body: {
      model: cred.model,
      messages: [{ role: 'user', content: '只回复两个字：正常' }],
      max_tokens: 16,
      temperature: 0,
    },
    bodyType: 'json',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
    },
    userId: '',
    timeout: 30000,
  });
  const cost = Date.now() - t0;
  if (!res.ok || !res.data) {
    const body = res.data ? JSON.stringify(res.data).slice(0, 160) : (res.error || '无响应体');
    log.warn('AI 连通测试失败：status=' + (res.statusCode || 0) + ' ' + body);
    return { ok: false, cost: cost, message: 'status=' + (res.statusCode || 0) + '\n' + body };
  }
  const choice = res.data.choices && res.data.choices[0];
  const content = choice && choice.message ? choice.message.content : '';
  if (!content) {
    const body = JSON.stringify(res.data).slice(0, 160);
    log.warn('AI 连通测试返回结构异常：' + body);
    return { ok: false, cost: cost, message: '返回结构异常\n' + body };
  }
  log.info('AI 连通测试通过：' + cost + 'ms，回复「' + String(content).slice(0, 20) + '」');
  return { ok: true, cost: cost, message: String(content).slice(0, 60) };
}

module.exports = {
  SYSTEM_PROMPT: SYSTEM_PROMPT,
  TYPE_LABELS: TYPE_LABELS,
  ask: ask,
  ping: ping,
};
