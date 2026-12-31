// 课程活动列表。
// 对应原工程 lib/pages/courses/content.dart，活动类型分发照搬 navigateToActive。

const store = require('../../utils/store');
const log = require('../../utils/log');
const cxCourse = require('../../api/chaoxing-course');

Page({
  data: {
    courseId: '',
    classId: '',
    cpi: '',
    courseName: '',
    actives: [],
    loading: false,
    error: '',
  },

  onLoad(query) {
    this.setData({
      courseId: query.courseId || '',
      classId: query.classId || '',
      cpi: query.cpi || '',
      courseName: decodeURIComponent(query.name || '课程活动'),
    });
    if (this.data.courseName) {
      wx.setNavigationBarTitle({ title: this.data.courseName });
    }
    this.load();
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh());
  },

  async load() {
    const uid = store.getCurrentSession();
    if (!uid) {
      this.setData({ error: '未登录' });
      return;
    }
    this.setData({ loading: true, error: '' });
    try {
      const list = await cxCourse.getActiveList(uid, this.data.courseId, this.data.classId, this.data.cpi);
      this.setData({ actives: list || [], loading: false, error: list ? '' : '获取活动列表失败' });
    } catch (e) {
      log.error('加载活动失败', e && e.message);
      this.setData({ loading: false, error: '加载异常：' + (e && e.message ? e.message : e) });
    }
  },

  onTapChapters() {
    wx.navigateTo({
      url:
        '/pages/chapters/chapters?courseId=' +
        this.data.courseId +
        '&classId=' +
        this.data.classId +
        '&cpi=' +
        encodeURIComponent(this.data.cpi) +
        '&name=' +
        encodeURIComponent(this.data.courseName),
    });
  },

  onTapActive(e) {
    const active = this.data.actives[e.currentTarget.dataset.index];
    if (!active) return;
    if (!active.status) {
      wx.showToast({ title: '该活动已结束', icon: 'none' });
      return;
    }

    const common =
      'activeId=' +
      active.id +
      '&courseId=' +
      this.data.courseId +
      '&classId=' +
      this.data.classId +
      '&cpi=' +
      encodeURIComponent(this.data.cpi) +
      '&name=' +
      encodeURIComponent(active.name || '') +
      '&url=' +
      encodeURIComponent(active.url || '');

    switch (active.type) {
      case 2:
      case 74:
      case 54:
        wx.navigateTo({ url: '/pages/signIn/signIn?' + common + '&signType=' + (active.signType || '') });
        break;
      case 5:
        wx.navigateTo({ url: '/pages/activity/activity?type=topic&' + common + '&extras=' + encodeURIComponent(JSON.stringify(active.extras || {})) });
        break;
      case 11:
        wx.navigateTo({ url: '/pages/activity/activity?type=pick&' + common });
        break;
      case 14:
        wx.navigateTo({ url: '/pages/activity/activity?type=questionnaire&' + common });
        break;
      case 23:
        wx.navigateTo({ url: '/pages/activity/activity?type=evaluate&' + common });
        break;
      case 43:
        wx.navigateTo({ url: '/pages/activity/activity?type=vote&' + common });
        break;
      case 42:
        wx.navigateTo({ url: '/pages/quiz/quiz?' + common });
        break;
      case 40:
        wx.showToast({ title: 'PPT 课堂请在雨课堂课程里进入', icon: 'none' });
        break;
      default:
        wx.showToast({ title: active.typeLabel + '暂不支持', icon: 'none' });
    }
  },
});
