// 设置页：AI 自动答题、雨课堂服务器、签到策略、位置漂移、随堂练习与数据管理。
// 对应原工程 lib/pages/global_settings.dart。

const settings = require('../../utils/settings');
const storage = require('../../utils/store');
const log = require('../../utils/log');
const ai = require('../../api/ai');
const aiProviders = require('../../utils/aiProviders');

const SERVERS = [
  { key: 'yuketang', label: '雨课堂（yuketang）' },
  { key: 'pro', label: '专业版（pro）' },
  { key: 'changjiang', label: '长江雨课堂（changjiang）' },
  { key: 'huanghe', label: '黄河雨课堂（huanghe）' },
];

Page({
  data: {
    servers: SERVERS,
    serverIndex: 0,
    providers: aiProviders.list(),
    providerIndex: 0,
    provider: aiProviders.list()[0],
    models: aiProviders.list()[0].models,
    modelIndex: 0,
    showKey: false,
    form: {
      enableAiAnswer: false,
      aiProvider: 'deepseek',
      aiUrl: '',
      aiKeys: { deepseek: '', bigmodel: '' },
      aiModels: { deepseek: 'deepseek-flash', bigmodel: 'glm-4.7-flash' },
      aiKey: '',
      aiModel: '',
      aiDelaySeconds: 0,
      aiForceImage: false,
      useSource91: true,
      locationJitter: true,
      locationJitterRatio: 0.6,
      quizAutoFill: true,
      quizAutoSubmit: false,
    },
    logs: [],
    saved: false,
  },

  goPrivacy() {
    wx.navigateTo({ url: '/pages/privacy/privacy' });
  },

  goTerms() {
    wx.navigateTo({ url: '/pages/terms/terms' });
  },

  goAccounts() {
    wx.navigateTo({ url: '/pages/index/index?stage=accounts' });
  },

  onLoad() {
    const all = settings.getAll();
    const serverIndex = Math.max(
      0,
      SERVERS.findIndex((s) => s.key === all.rcServer)
    );
    // 只支持 DeepSeek 与智谱 BigModel，地址和模型由服务商决定，不再让用户手填
    const providerKey = all.aiProvider || aiProviders.guessKey(all.aiUrl);
    const provider = aiProviders.find(providerKey);

    // 两家各存一套 Key 与模型；老版本只有单份 aiKey/aiModel，按记录到的服务商迁进来
    const aiKeys = Object.assign({ deepseek: '', bigmodel: '' }, all.aiKeys || {});
    const aiModels = Object.assign(
      { deepseek: 'deepseek-flash', bigmodel: 'glm-4.7-flash' },
      all.aiModels || {}
    );
    if (!aiKeys[provider.key] && all.aiKey) aiKeys[provider.key] = all.aiKey;

    // 模型：老配置里的 deepseek-chat / glm-4-flash 等可能已弃用，认不出来的回落到该家默认模型
    let modelIndex = provider.models.findIndex((m) => m.id === aiModels[provider.key]);
    if (modelIndex < 0) modelIndex = 0;
    aiModels[provider.key] = provider.models[modelIndex].id;
    this.setData({
      serverIndex: serverIndex,
      providerIndex: aiProviders.indexOf(provider.key),
      provider: provider,
      models: provider.models,
      modelIndex: modelIndex,
      form: {
        enableAiAnswer: !!all.enableAiAnswer,
        aiProvider: provider.key,
        aiUrl: provider.url,
        aiKey: aiKeys[provider.key],
        aiModel: aiModels[provider.key],
        aiKeys: aiKeys,
        aiModels: aiModels,
        aiDelaySeconds: Number(all.aiDelaySeconds) || 0,
        aiForceImage: !!all.aiForceImage,
        useSource91: all.useSource91 !== false,
        locationJitter: all.locationJitter !== false,
        locationJitterRatio: Number(all.locationJitterRatio) || 0.6,
        quizAutoFill: all.quizAutoFill !== false,
        quizAutoSubmit: !!all.quizAutoSubmit,
      },
    });
    this.setData({ logs: log.textTail(80) });
  },

  onServerChange(e) {
    this.setData({ serverIndex: Number(e.detail.value) });
  },

  onProviderChange(e) {
    const index = Number(e.detail.value) || 0;
    const provider = this.data.providers[index];
    const form = Object.assign({}, this.data.form);

    // 先把当前服务商正在编辑的内容存回它自己那一格
    form.aiKeys = Object.assign({}, form.aiKeys);
    form.aiModels = Object.assign({}, form.aiModels);
    form.aiKeys[this.data.provider.key] = form.aiKey;
    form.aiModels[this.data.provider.key] = form.aiModel;

    let modelIndex = provider.models.findIndex((m) => m.id === form.aiModels[provider.key]);
    if (modelIndex < 0) modelIndex = 0;
    form.aiProvider = provider.key;
    form.aiUrl = provider.url;
    form.aiModel = provider.models[modelIndex].id;
    form.aiModels[provider.key] = form.aiModel;
    form.aiKey = form.aiKeys[provider.key] || '';

    this.setData({
      providerIndex: index,
      provider: provider,
      models: provider.models,
      modelIndex: modelIndex,
      showKey: false,
      form: form,
    });
  },

  onModelChange(e) {
    const index = Number(e.detail.value) || 0;
    const model = this.data.models[index];
    const form = Object.assign({}, this.data.form);
    form.aiModel = model.id;
    form.aiModels = Object.assign({}, form.aiModels);
    form.aiModels[this.data.provider.key] = model.id;
    this.setData({ modelIndex: index, form: form });
  },

  toggleShowKey() {
    this.setData({ showKey: !this.data.showKey });
  },

  copyKeySite() {
    const provider = this.data.provider;
    wx.setClipboardData({
      data: provider.site,
      success: () => wx.showToast({ title: '申请地址已复制', icon: 'none' }),
    });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    const form = Object.assign({}, this.data.form);
    form[field] = e.detail.value;
    if (field === 'aiKey') {
      form.aiKeys = Object.assign({}, form.aiKeys);
      form.aiKeys[this.data.provider.key] = e.detail.value;
    }
    this.setData({ form: form });
  },

  onNumberInput(e) {
    const field = e.currentTarget.dataset.field;
    const form = Object.assign({}, this.data.form);
    const value = parseInt(e.detail.value, 10);
    form[field] = isNaN(value) ? 0 : value;
    this.setData({ form: form });
  },

  onRatioInput(e) {
    const form = Object.assign({}, this.data.form);
    let value = parseFloat(e.detail.value);
    if (isNaN(value)) value = 0;
    if (value < 0) value = 0;
    if (value > 1) value = 1;
    form.locationJitterRatio = value;
    this.setData({ form: form });
  },

  onSwitch(e) {
    const field = e.currentTarget.dataset.field;
    const form = Object.assign({}, this.data.form);
    form[field] = !!e.detail.value;
    this.setData({ form: form });
  },

  save() {
    const form = this.data.form;
    const patch = {
      rcServer: SERVERS[this.data.serverIndex].key,
      enableAiAnswer: !!form.enableAiAnswer,
      aiProvider: form.aiProvider || 'deepseek',
      aiUrl: String(form.aiUrl || '').trim(),
      aiKey: String(form.aiKey || '').trim(),
      aiModel: String(form.aiModel || '').trim(),
      aiKeys: Object.assign({ deepseek: '', bigmodel: '' }, form.aiKeys || {}, {
        [form.aiProvider || 'deepseek']: String(form.aiKey || '').trim(),
      }),
      aiModels: Object.assign(
        { deepseek: 'deepseek-flash', bigmodel: 'glm-4.7-flash' },
        form.aiModels || {},
        { [form.aiProvider || 'deepseek']: String(form.aiModel || '').trim() }
      ),
      aiDelaySeconds: Number(form.aiDelaySeconds) || 0,
      aiForceImage: !!form.aiForceImage,
      useSource91: !!form.useSource91,
      locationJitter: !!form.locationJitter,
      locationJitterRatio: Number(form.locationJitterRatio) || 0,
      quizAutoFill: !!form.quizAutoFill,
      quizAutoSubmit: !!form.quizAutoSubmit,
    };

    if (patch.enableAiAnswer && !patch.aiKey) {
      wx.showModal({
        title: '还没填 API Key',
        content: 'AI 自动答题需要 API Key，未填写时自动答题会静默失败。仍要保存吗？',
        success: (res) => {
          if (res.confirm) this.commit(patch);
        },
      });
      return;
    }
    this.commit(patch);
  },

  commit(patch) {
    const ok = settings.setAll(patch);
    if (!ok) {
      wx.showToast({ title: '保存失败', icon: 'none' });
      return;
    }
    wx.showToast({ title: '已保存' });
    this.setData({ saved: true });
  },

  // 测试 AI 配置：地址 + Key + 模型名是否可用（对应 Flutter 版 debug/ai_test_page）
  async onTestAI() {
    wx.showToast({ title: '测试中…', icon: 'none' });
    const res = await ai.ping();
    wx.showModal({
      title: res.ok ? '连通正常' : '连不通',
      content: res.ok
        ? '耗时 ' + res.cost + 'ms\n模型回复：' + res.message
        : '耗时 ' + res.cost + 'ms\n' + res.message + '\n\n常见原因：Key 无效、模型名不存在、地址多了/少了 /v1、余额不足。',
      showCancel: false,
    });
  },

  refreshLogs() {
    this.setData({ logs: log.textTail(80) });
  },

  copyLogs() {
    const lines = log.textTail(120);
    if (lines.length === 0) {
      wx.showToast({ title: '暂无日志', icon: 'none' });
      return;
    }
    wx.setClipboardData({ data: lines.join('\n'), success: () => wx.showToast({ title: '已复制' }) });
  },

  clearLogs() {
    if (log.clear) log.clear();
    this.setData({ logs: [] });
    wx.showToast({ title: '日志已清空' });
  },

  clearCookies() {
    wx.showModal({
      title: '清除所有 Cookie',
      content: '会清空学习通与雨课堂的会话，需要重新登录。账号列表会保留。',
      success: (res) => {
        if (!res.confirm) return;
        const accounts = storage.getAccounts();
        accounts.forEach((account) => {
          storage.clearCookies(account.uid);
          storage.clearRCToken && storage.clearRCToken(account.uid);
        });
        storage.clearCookies('');
        wx.showToast({ title: '已清除' });
      },
    });
  },

  clearAll() {
    wx.showModal({
      title: '清除全部数据',
      content: '将删除账号、Cookie、课程设置和偏好，操作不可恢复。',
      confirmText: '确认清除',
      success: (res) => {
        if (!res.confirm) return;
        try {
          wx.clearStorageSync();
        } catch (e) {
          // ignore
        }
        this.setData({ logs: [] });
        wx.showModal({ title: '已完成', content: '数据已清空，请重新登录。', showCancel: false });
      },
    });
  },
});
