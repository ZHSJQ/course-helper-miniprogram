// 单门课程的设置：签到位置、预存签到照片。
// 对应原工程 lib/pages/courses/settings.dart（CourseSettingsPage）。
// 数据落在 utils/settings.js 的课程设置里，签到页会直接读取：
//   location        → 位置签到的默认坐标
//   imageObjectIds  → 拍照签到时按账号顺序分配的照片

const store = require('../../utils/store');
const settings = require('../../utils/settings');
const imageApi = require('../../api/chaoxing-image');
const log = require('../../utils/log');

Page({
  data: {
    courseId: '',
    courseName: '',
    uid: '',
    address: '',
    latitude: null,
    longitude: null,
    images: [], // [{ objectId, url }]
    busy: false,
    tip: '',
  },

  onLoad(options) {
    const user = store.getCurrentUser();
    const courseId = (options && options.courseId) || '';
    const courseName = decodeURIComponent((options && options.courseName) || '');
    this.setData({
      courseId: courseId,
      courseName: courseName,
      uid: user ? user.uid : '',
    });
    if (!courseId) {
      this.setData({ tip: '没拿到课程 ID，请从课程列表进入' });
      return;
    }
    this.refresh();
  },

  refresh() {
    const s = settings.getCourseSettings(this.data.courseId) || {};
    const loc = s.location || {};
    const ids = s.imageObjectIds || [];
    this.setData({
      address: loc.address || '',
      latitude: loc.latitude === undefined ? null : loc.latitude,
      longitude: loc.longitude === undefined ? null : loc.longitude,
      images: ids.map((id) => ({ objectId: id, url: imageApi.getImageUrl(id) })),
    });
  },

  // ---------------------------------------------------------- 位置

  onChooseLocation() {
    wx.chooseLocation({
      success: (res) => {
        const location = {
          address: res.address || res.name || '已选位置',
          latitude: res.latitude,
          longitude: res.longitude,
          name: res.name || '',
        };
        if (settings.saveCourseLocation(this.data.courseId, location)) {
          this.setData({
            address: location.address,
            latitude: location.latitude,
            longitude: location.longitude,
          });
          log.info('已保存签到位置：' + location.address);
          wx.showToast({ title: '位置已保存', icon: 'success' });
        } else {
          wx.showToast({ title: '保存失败', icon: 'none' });
        }
      },
      fail: (e) => {
        const msg = (e && e.errMsg) || '';
        if (msg.indexOf('cancel') >= 0) return;
        log.warn('选择位置失败：' + msg);
        wx.showModal({
          title: '选不到位置',
          content:
            '多为没给定位权限。请在微信「设置 → 小程序 → 课程助手 → 位置信息」里允许后再试。\n\n错误：' + msg,
          showCancel: false,
        });
      },
    });
  },

  onClearLocation() {
    if (settings.saveCourseSettings(this.data.courseId, { location: null })) {
      this.setData({ address: '', latitude: null, longitude: null });
      wx.showToast({ title: '位置已清除', icon: 'none' });
    }
  },

  // ---------------------------------------------------------- 图片

  onAddImage() {
    if (this.data.busy) return;
    if (!this.data.uid) {
      wx.showToast({ title: '先登录学习通账号', icon: 'none' });
      return;
    }
    wx.showActionSheet({
      itemList: ['拍照', '从相册选择'],
      success: (res) => {
        const source = res.tapIndex === 0 ? 'camera' : 'album';
        this.pickAndUpload(source);
      },
    });
  },

  async pickAndUpload(sourceType) {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: [sourceType],
      sizeType: ['compressed'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file) return;
        this.setData({ busy: true, tip: '正在上传到学习通云盘…' });
        try {
          const objectId = await imageApi.uploadImage(file.tempFilePath, this.data.uid);
          if (!objectId) {
            this.setData({ busy: false, tip: '上传失败，看日志里的响应' });
            wx.showToast({ title: '上传失败', icon: 'none' });
            return;
          }
          const ids = this.data.images.map((i) => i.objectId).concat([objectId]);
          settings.saveCourseImages(this.data.courseId, ids);
          this.refresh();
          this.setData({ busy: false, tip: '' });
          log.info('已上传签到照片：' + objectId);
          wx.showToast({ title: '已添加', icon: 'success' });
        } catch (e) {
          this.setData({ busy: false, tip: '上传异常：' + ((e && e.message) || '') });
        }
      },
    });
  },

  onRemoveImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    const ids = this.data.images.map((i) => i.objectId);
    if (index < 0 || index >= ids.length) return;
    wx.showModal({
      title: '删除照片',
      content: '只从本机设置里删掉，学习通云盘上的原图不动。',
      success: (res) => {
        if (!res.confirm) return;
        ids.splice(index, 1);
        settings.saveCourseImages(this.data.courseId, ids);
        this.refresh();
      },
    });
  },

  onPreviewImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    const urls = this.data.images.map((i) => i.url);
    if (!urls.length) return;
    wx.previewImage({ current: urls[index] || urls[0], urls: urls });
  },
});