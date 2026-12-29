// 学习通滑块验证码：对应原版 widget/captcha.dart 的滑块弹窗。
// 拖动距离按原版公式换算成缺口左边界后提交，成功回传 validate。

const captcha = require('../../api/chaoxing-captcha');

const BG_WIDTH = 320; // 设计稿背景宽度
const CUT_WIDTH = 56; // 设计稿缺口宽度
const RATIO = 280 / 264;

Page({
  data: {
    referer: '',
    loading: true,
    shade: '',
    cutout: '',
    token: '',
    originalWidth: 0,
    pos: 0,
    value: 0,
    submitting: false,
    error: '',
  },

  onLoad(query) {
    this.setData({ referer: decodeURIComponent((query && query.referer) || '') });
    this.channel = this.getOpenerEventChannel ? this.getOpenerEventChannel() : null;
    this.load();
  },

  async load() {
    this.setData({ loading: true, error: '', pos: 0, value: 0 });
    const data = await captcha.getCaptchaImages(this.data.referer);
    if (!data) {
      this.setData({ loading: false, error: '验证码加载失败，请重试' });
      return;
    }
    this.setData({
      loading: false,
      shade: data.shadeImage,
      cutout: data.cutoutImage,
      token: data.token,
      originalWidth: data.originalWidth,
    });
  },

  reload() {
    this.load();
  },

  onChanging(e) {
    this.setData({ pos: e.detail.value * 2 });
  },

  async onSlideChange(e) {
    const px = Number(e.detail.value) || 0;
    this.setData({ pos: px * 2, value: px, submitting: true });
    if (px <= 1) {
      this.setData({ submitting: false, error: '请拖动滑块完成拼图' });
      return;
    }
    let x = px * RATIO - 8;
    if (this.data.originalWidth > 0) x = x * (this.data.originalWidth / BG_WIDTH);
    const validate = await captcha.submitCaptcha(x, this.data.token, this.data.referer);
    if (!validate) {
      this.setData({ submitting: false, error: '验证未通过，换一张再试' });
      this.load();
      return;
    }
    if (this.channel) this.channel.emit('validate', validate);
    wx.navigateBack();
  },
});
