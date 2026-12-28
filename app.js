// 应用入口。启动时只做轻量初始化，登录状态全部走本地存储。

const store = require('./utils/store');
const log = require('./utils/log');

App({
  globalData: {
    appName: '课程助手',
    // 跨页传参：登录成功后由首页写入，课程页读取
    pendingUser: null,
  },

  onLaunch() {
    // 生成设备标识（首次运行）
    store.getUniqueId();
    log.info('小程序启动，当前账号：' + (store.getCurrentSession() || '无'));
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
