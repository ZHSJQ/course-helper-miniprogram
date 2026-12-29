// 应用入口。启动时只做轻量初始化，登录状态全部走本地存储。

const store = require('./utils/store');
const log = require('./utils/log');

App({
  globalData: {
    appName: '鹊助手',
    // 跨页传参：登录成功后由首页写入，课程页读取
    pendingUser: null,
  },

  onLaunch() {
    this.initPrivacy();
    // 生成设备标识（首次运行）
    store.getUniqueId();
    log.info('小程序启动，当前账号：' + (store.getCurrentSession() || '无'));
  },

  // 隐私授权：位置、相册、摄像头、剪贴板都属于隐私接口，
  // 没在小程序后台配《用户隐私保护指引》并让用户同意时，真机会直接调用失败。
  initPrivacy() {
    if (!wx.onNeedPrivacyAuthorization) return;
    wx.onNeedPrivacyAuthorization((resolve) => {
      wx.showModal({
        title: '用户隐私保护提示',
        content:
          '使用位置签到、扫码、保存课件、复制链接等功能，需要读取对应信息。详情见「我的-隐私权政策」。',
        confirmText: '同意',
        cancelText: '拒绝',
        success: (res) => {
          resolve({ event: res.confirm ? 'agree' : 'disagree' });
        },
        fail: () => resolve({ event: 'disagree' }),
      });
    });
  },

  onShow() {
    const uid = store.getCurrentSession();
    if (uid) {
      log.info('回到前台，当前账号 uid=' + uid);
    }
  },

  onError(err) {
    log.error('未捕获异常', err);
  },
});
