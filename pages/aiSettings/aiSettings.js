// AI 自动答题（二级页）：服务商、Key、模型、提交策略。
// 从设置页拆出来，设置页只留一个入口，首页层级不出现「自动答题」字样。

const settings = require('../../utils/settings');
const log = require('../../utils/log');
const ai = require('../../api/ai');
const aiProviders = require('../../utils/aiProviders');

Page({
  data: {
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
      aiKey: '',
      aiModel: '',
      aiKeys: { deepseek: '', bigmodel: '' },
      aiModels: { deepseek: 'deepseek-flash', bigmodel: 'glm-4.7-flash' },
      aiDelaySeconds: 0,
      aiForceImage: false,
    },
  },

  onLoad() {
    const all = settings.getAll();
    const providerKey = all.aiProvider || aiProviders.guessKey(all.aiUrl);
    const provider = aiProviders.find(providerKey);

    const aiKeys = Object.assign({ deepseek: '', bigmodel: '' }, all.aiKeys || {});
    const aiModels = Object.assign(
      { deepseek: 'deepseek-flash', bigmodel: 'glm-4.7-flash' },
      all.aiModels || {}
    );
    if (!aiKeys[provider.key] && all.aiKey) aiKeys[provider.key] = all.aiKey;

    let modelIndex = provider.models.findIndex((m) => m.id === aiModels[provider.key]);
    if (modelIndex < 0) modelIndex = 0;
    aiModels[provider.key] = provider.models[modelIndex].id;

    this.setData({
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
      },
    });
  },

  onSwitch(e) {
    const field = e.currentTarget.dataset.field;
    const form = Object.assign({}, this.data.form);
    form[field] = !!e.detail.value;
    this.setData({ form: form });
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
    const value = parseInt(e.detail.value, 10);
    const form = Object.assign({}, this.data.form);
    form.aiDelaySeconds = isNaN(value) ? 0 : value;
    this.setData({ form: form });
  },

  onProviderChange(e) {
    const index = Number(e.detail.value) || 0;
    const provider = this.data.providers[index];
    const form = Object.assign({}, this.data.form);

    // 先把当前服务商正在编辑的 Key / 模型写回它自己那一格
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

  async onTestAI() {
    wx.showToast({ title: '测试中…', icon: 'none' });
    const res = await ai.ping();
    wx.showModal({
      title: res.ok ? '连通正常' : '连不通',
      content: res.ok
        ? '耗时 ' + res.cost + 'ms\n模型回复：' + res.message
        : '耗时 ' + res.cost + 'ms\n' + res.message + '\n\n常见原因：Key 无效、模型名不存在、余额不足。',
      showCancel: false,
    });
  },

  save() {
    const form = this.data.form;
    const providerKey = form.aiProvider || 'deepseek';
    const patch = {
      enableAiAnswer: !!form.enableAiAnswer,
      aiProvider: providerKey,
      aiUrl: String(form.aiUrl || '').trim(),
      aiKey: String(form.aiKey || '').trim(),
      aiModel: String(form.aiModel || '').trim(),
      aiKeys: Object.assign({ deepseek: '', bigmodel: '' }, form.aiKeys || {}, {
        [providerKey]: String(form.aiKey || '').trim(),
      }),
      aiModels: Object.assign(
        { deepseek: 'deepseek-flash', bigmodel: 'glm-4.7-flash' },
        form.aiModels || {},
        { [providerKey]: String(form.aiModel || '').trim() }
      ),
      aiDelaySeconds: Number(form.aiDelaySeconds) || 0,
      aiForceImage: !!form.aiForceImage,
    };

    if (patch.enableAiAnswer && !patch.aiKey) {
      wx.showModal({
        title: '还没填 API Key',
        content: '未填写 Key 时自动答题会静默失败。仍要保存吗？',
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
    log.info('AI 配置已保存，服务商=' + patch.aiProvider + '，模型=' + patch.aiModel);
    wx.showToast({ title: '已保存' });
    setTimeout(() => wx.navigateBack(), 600);
  },
});
