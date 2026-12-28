// 首页：账号管理 + 登录 + 入口。
// 对应原工程 lib/pages/accounts.dart、lib/pages/login.dart。

const store = require('../../utils/store');
const crypto = require('../../utils/crypto');
const K = require('../../utils/const');
const log = require('../../utils/log');
const cxLogin = require('../../api/chaoxing-login');
const yuketang = require('../../api/yuketang');
const settings = require('../../utils/settings');
const http = require('../../utils/http');

Page({
  data: {
    mode: 'list', // list | login
    platform: 'chaoxing', // chaoxing | yuketang
    accounts: [],
    currentUser: null,
    currentUid: '',
    submitting: false,
    username: '',
    password: '',
    qrMode: false,
    qrImage: '',
    qrUuid: '',
    qrEnc: '',
    qrTip: '',
    qrLocalPath: '',
    logs: [],
    diag: null,
    remember: true,
    autoTip: '',
    rcServers: [
      { key: 'changjiang', label: '长江雨课堂（changjiang）' },
      { key: 'yuketang', label: '雨课堂（www.yuketang.cn）' },
      { key: 'pro', label: '专业版（pro）' },
      { key: 'huanghe', label: '黄河雨课堂（huanghe）' },
    ],
    rcServerIndex: 0,
    rcServerLabel: '长江雨课堂（changjiang）',
    rcLoginMode: 'password', // password | code | qr
    rcQrImage: '',
    rcQrTip: '',
    code: '',
    codeSending: false,
    codeCountdown: 0,
    envTip: '若提示 url not in domain list，请在开发者工具「详情 → 本地设置」勾选「不校验合法域名」。',
  },

  qrTimer: null,

  onShow() {
    this.refreshAccounts();
    this.refreshLogs();
    this.syncServer();
    this.tryAutoLogin();
  },

  // 同步当前雨课堂服务器（默认长江雨课堂）
  syncServer() {
    const key = settings.get('rcServer') || 'changjiang';
    const list = this.data.rcServers;
    let idx = list.findIndex((s) => s.key === key);
    if (idx < 0) idx = 0;
    this.setData({ rcServerIndex: idx, rcServerLabel: list[idx].label });
  },

  onServerChange(e) {
    const idx = Number(e.detail.value);
    const item = this.data.rcServers[idx];
    if (!item) return;
    settings.set('rcServer', item.key);
    this.setData({ rcServerIndex: idx, rcServerLabel: item.label });
    this.appendLog('雨课堂服务器切换为 ' + item.label);
  },

  // 有上次保存的账号就直接静默登录，省掉每次输入密码
  tryAutoLogin() {
    if (this._autoTried) return;
    if (this.data.mode !== 'list') return;
    if (store.getAccounts().length > 0) return;
    const rc = store.getCredential('yuketang');
    const cx = store.getCredential('chaoxing');
    const cred = rc || cx;
    if (!cred || !cred.username || !cred.password) return;
    this._autoTried = true;
    this.setData({
      mode: 'login',
      platform: rc ? 'yuketang' : 'chaoxing',
      username: cred.username,
      password: '',
      autoTip: '正在自动登录…',
    });
    if (rc) this.doLoginYuketang(cred.username, cred.password, true, 2);
    else this.doLoginChaoxing(cred.username, cred.password, true);
  },

  onRcMode(e) {
    const mode = e.currentTarget.dataset.m;
    this.stopRCQRPolling();
    this.setData({ rcLoginMode: mode, code: '' });
    if (mode === 'qr') {
      // 手里已有未过期的码就继续用它：重新取码会让相册里那张立刻作废
      const fresh = this._rcToken && this.data.rcQrImage && Date.now() - (this._rcBornAt || 0) < 4 * 60 * 1000;
      if (fresh) {
        this.setData({ rcQrTip: '这张码仍然有效，直接保存后扫码即可' });
        if (!this._rcQrActive) this.pollRCQR(this._rcRun);
      } else {
        this.startRCQRLogin();
      }
    }
  },

  // 雨课堂扫码登录：微信开放平台扫码（和浏览器里能登进去的是同一条链路）
  async startWechatQRLogin() {
    this.stopRCQRPolling();
    // 每次扫码生成一个「批次号」，旧轮询循环看到批次变了就自己退出
    const run = (this._rcRun || 0) + 1;
    this._rcRun = run;
    this._rcFinishing = false;
    this.setData({ rcQrTip: '正在获取二维码…', rcQrImage: '' });
    this.appendLog('— 雨课堂扫码：微信授权码（需第二块屏）—');
    const qr = await yuketang.getWechatQR();
    if (this._rcRun !== run) return;
    if (!qr) {
      this.setData({ rcQrTip: '获取二维码失败，先在微信里打不开就切「密码」登录' });
      this.appendLog('✗ 拿不到微信扫码 uuid，看上面 warn 行');
      return;
    }
    this._rcState = qr.state;
    this._rcUuid = qr.uuid;
    this._rcQrActive = true;
    this.setData({
      rcQrImage: qr.image,
      rcQrTip: '长按保存，用微信「扫一扫 → 相册」识别这张码，再点确认登录',
    });
    this.pollWechatQR(run);
  },

  // 微信侧是长轮询（约 25 秒一回），不是自己定时问
  async pollWechatQR(run) {
    let rounds = 0;
    while (this._rcQrActive && this._rcRun === run) {
      rounds += 1;
      if (rounds > 8) {
        this.stopRCQRPolling();
        this.setData({ rcQrTip: '等太久没确认，点「扫码」重新取一张' });
        this.appendLog('✗ 轮询 8 轮仍未授权，已停止');
        return;
      }
      const r = await yuketang.pollWechatQR(this._rcUuid);
      if (this._rcRun !== run) return;
      this.appendLog('扫码状态：errcode=' + (r.errcode || '-') + (r.code ? '（已带回 code）' : ''));

      if (r.code) {
        // 同一张码只允许提交一次回调：多条循环各提交一次会互相覆盖 session
        if (this._rcFinishing) return;
        this._rcFinishing = true;
        this.stopRCQRPolling();
        this.setData({ rcQrTip: '已授权，正在取账号信息…' });
        const cb = await yuketang.wechatCallback(this._rcState, r.code);
        this.appendLog('回调结果：ok=' + cb.ok + '，Cookie 数=' + cb.cookies);
        this.finishYuketangLogin('');
        return;
      }

      if (r.errcode === '402') {
        this.stopRCQRPolling();
        this.setData({ rcQrTip: '你在微信里取消了授权，重新点「扫码」' });
        return;
      }
      // 408 = 还没扫；连问三轮还这样，就当这张码过期，换一张
      if (r.errcode === '408' && rounds % 3 === 0) {
        this.appendLog('码可能过期，换新一张');
        this.startWechatQRLogin();
        return;
      }
    }
  },

  // 原版同款：GET pre-info 拿公众号二维码，再 POST /user/login {token} 长轮询
  async startRCQRLogin() {
    if (this._rcFetching) return; // 并发取码会让手里的码作废，直接忽略
    this._rcFetching = true;
    this.stopRCQRPolling();
    const run = (this._rcRun || 0) + 1;
    this._rcRun = run;
    this.setData({ rcQrTip: '正在获取二维码…', rcQrImage: '' });
    this.appendLog('— 雨课堂扫码：公众号码（原版同款）—');
    // 清掉上一次流程残留的会话：取码和轮询必须在同一个会话里，否则公众号那边对不上号
    store.clearCookies('');
    const qr = await yuketang.getLoginQRCode();
    this._rcFetching = false;
    if (this._rcRun !== run) return;
    if (!qr || !qr.token || !qr.image) {
      this.setData({ rcQrTip: '取码失败；可切「密码」或「用剪贴板会话登录」' });
      this.appendLog('✗ pre-info 没拿到 token/图片');
      return;
    }
    this._rcToken = qr.token;
    this._rcBornAt = Date.now();
    this._rcQrActive = true;
    this.appendLog('取到新码，token 尾号 ' + String(qr.token).slice(-6) + '（扫这张才有效）');
    this.setData({
      rcQrImage: qr.image,
      rcQrTip: '先「保存二维码到相册」，再用微信「扫一扫 → 相册」选中它（这张码 5 分钟内有效，扫完别换码）',
    });
    this.pollRCQR(run);
  },

  async pollRCQR(run) {
    let rounds = 0;
    while (this._rcQrActive && this._rcRun === run) {
      rounds += 1;
      if (rounds > 12) {
        this.stopRCQRPolling();
        this.setData({ rcQrTip: '等太久没扫，点「换一张」重来' });
        this.appendLog('✗ 轮询 12 轮仍未确认，已停止');
        return;
      }
      const r = await yuketang.loginQRCode(this._rcToken);
      if (this._rcRun !== run) return;
      this.appendLog(
        '轮询第' + rounds + '次（token ' + String(this._rcToken).slice(-6) + '）：' +
          (r.ok ? '已确认' : 'code=' + (r.code || '-') + (r.message ? ' ' + r.message : ''))
      );
      if (r.ok) {
        this.stopRCQRPolling();
        this._rcLoginData = r.data || null;
        this.appendLog(
          '登录接口已返回：' + (this._rcLoginData ? Object.keys(this._rcLoginData).join(',') : '空')
        );
        this.setData({ rcQrTip: '已确认，正在取账号信息…' });
        this.finishYuketangLogin('');
        return;
      }
      // 50001 只是「还没人扫」：继续用同一张码等，绝不自动换码——
      // 换码会让用户相册里那张立刻作废，扫上去公众号只会回「登录失败」
      if (r.code === 50001) {
        this.setData({ rcQrTip: '还没扫到，这张码仍然有效，继续等你确认…' });
        continue;
      }
      // 其它错误码说明这张码真废了，才换新的
      this.appendLog('异常码 ' + (r.code || '-') + '，换一张新码');
      const nq = await yuketang.getLoginQRCode();
      if (this._rcRun !== run) return;
      if (nq && nq.token && nq.image) {
        this._rcToken = nq.token;
        this.setData({ rcQrImage: nq.image, rcQrTip: '已换新码，请重新保存后再扫' });
      }
    }
  },

  stopRCQRPolling() {
    this._rcQrActive = false;
    this._rcRun = (this._rcRun || 0) + 1;
    this._rcToken = '';
  },

  // 雨课堂二维码是远程 JPEG，先下载再存相册
  async saveRCQRToAlbum() {
    const url = this.data.rcQrImage;
    if (!url) {
      wx.showToast({ title: '二维码还没出来', icon: 'none' });
      return;
    }
    const dl = await http.download(url, '');
    if (!dl.ok || !dl.path) {
      this.appendLog(
        '雨课堂二维码下载失败 status=' + (dl.statusCode || 0) +
          ' err=' + String(dl.error || '').slice(0, 60) +
          '（若是域名问题，需在后台把 mp.weixin.qq.com 加入 downloadFile 合法域名）'
      );
      wx.showModal({
        title: '存相册失败',
        content: '长按上方二维码图片，选「保存图片」也可以；若提示域名不合法，请把 mp.weixin.qq.com 加到后台 downloadFile 域名。',
        showCancel: false,
      });
      return;
    }
    wx.saveImageToPhotosAlbum({
      filePath: dl.path,
      success: () => {
        this.appendLog('雨课堂二维码已存相册');
        wx.showToast({ title: '已存到相册', icon: 'success' });
      },
      fail: (e) => {
        const msg = (e && e.errMsg) || '';
        this.appendLog('存相册失败：' + msg);
        if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
          wx.showModal({
            title: '需要相册权限',
            content: '请在设置里允许「保存到相册」后重试。',
            confirmText: '去设置',
            success: (r) => {
              if (r.confirm) wx.openSetting({});
            },
          });
        } else {
          wx.showToast({ title: '保存失败，长按图片试试', icon: 'none' });
        }
      },
    });
  },

  // 雨课堂二维码是 base64 内联图，理论上不会加载失败；失败就是图本身坏了
  onRCQRImageError() {
    this.appendLog('✗ 雨课堂二维码图片渲染失败（返回的 qrImage 可能不是有效图片）');
    this.setData({ rcQrTip: '二维码图渲染失败，切回「密码」登录更稳' });
  },

  // 扫码 / 密码 / 验证码 登录成功后的统一收尾
  async finishYuketangLogin(passwordForRemember) {
    // 回调是 302 跳转，Cookie 落地可能有几百毫秒延迟，失败再等一次
    let user = await yuketang.getUserInfo('');
    if (!user) {
      await this.sleep(1200);
      user = await yuketang.getUserInfo('');
    }
    // 兜底：登录接口本身可能已经把用户资料带回来了
    if (!user && this._rcLoginData) {
      user = this.userFromLoginData(this._rcLoginData);
      if (user) this.appendLog('用登录接口返回的资料兜底成功');
    }
    if (!user) {
      this.setData({ rcQrTip: '登录已确认，但用户信息未取到；可切「用剪贴板会话登录」' });
      this.appendLog('✗ 扫码登录后取用户信息失败');
      return;
    }
    store.promoteCookies(user.uid);
    store.addAccount(user);
    store.setCurrentSession(user.uid);
    if (this.data.remember && passwordForRemember) {
      store.saveCredential('yuketang', this.data.username.trim(), passwordForRemember);
    }
    this.appendLog('② 雨课堂扫码登录成功：' + user.name);
    this.setData({ password: '', autoTip: '' });
    wx.showToast({ title: '登录成功', icon: 'success' });
    this.closeLogin();
    wx.navigateTo({ url: '/pages/courses/courses' });
  },

  // 主通道：微信授权码不支持相册识别（微信硬限制），改用剪贴板/手动导入会话
  async onRCCookieLogin() {
    let text = '';
    const clip = await this.readClipboard();
    if (clip && clip.indexOf('sessionid') >= 0) {
      const ok = await this.confirmDialog(
        '检测到剪贴板里有雨课堂会话，直接用它登录？',
        clip.slice(0, 60) + (clip.length > 60 ? '…' : '')
      );
      if (ok) text = clip;
    }
    if (!text) text = await this.askCookieText();
    if (!text) return;

    let cookies = http.parseCookieString(text);
    // 只复制了值（没有 name=）时，按 sessionid 处理
    if (cookies.length === 0 && /^[A-Za-z0-9._-]{16,}$/.test(text)) {
      cookies = [{ name: 'sessionid', value: text }];
    }
    if (!cookies.some((c) => c.name === 'sessionid')) {
      wx.showModal({
        title: '没找到 sessionid',
        content: '需要一段形如 sessionid=xxxx; csrftoken=yyyy 的内容，只复制 sessionid 的值也可以。',
        showCancel: false,
      });
      return;
    }
    store.setCookies('', cookies);
    this.appendLog('① 已导入会话（' + cookies.map((c) => c.name).join(',') + '），正在验证');
    const user = await yuketang.getUserInfo('');
    if (!user) {
      this.setData({ rcQrTip: '会话无效或已过期；在电脑上重新登录雨课堂后再复制一次' });
      this.appendLog('✗ 导入会话后取用户信息失败');
      wx.showToast({ title: '会话已失效', icon: 'none' });
      return;
    }
    await this.finishYuketangCookieLogin(user);
  },

  // 从登录接口返回体里抠出用户资料（字段名各版本不一，做兼容）
  userFromLoginData(data) {
    if (!data) return null;
    const p = data.user_profile || data.user || data;
    const uid = p.user_id || p.userId || p.uid || p.id;
    if (!uid) return null;
    return {
      uid: String(uid),
      name: p.name || p.nickname || p.nick_name || '未知用户',
      avatar: p.avatar || p.avatar_96 || '',
      phone: p.phone_number || p.phone || '',
      school: p.school || '',
      platform: 'yuketang',
      deviceInfo: null,
      status: true,
    };
  },

  readClipboard() {
    return new Promise((resolve) => {
      wx.getClipboardData({
        success: (r) => resolve(String((r && r.data) || '').trim()),
        fail: () => resolve(''),
      });
    });
  },

  confirmDialog(content, detail) {
    return new Promise((resolve) => {
      wx.showModal({
        title: '确认',
        content: detail ? content + '\n\n' + detail : content,
        success: (r) => resolve(!!r.confirm),
        fail: () => resolve(false),
      });
    });
  },

  askCookieText() {
    return new Promise((resolve) => {
      wx.showModal({
        title: '粘贴雨课堂会话',
        editable: true,
        placeholderText: 'sessionid=...; csrftoken=...',
        success: (r) => resolve(r && r.confirm ? String(r.content || '').trim() : ''),
        fail: () => resolve(''),
      });
    });
  },

  // Cookie 登录成功后的落库流程（与扫码一致）
  async finishYuketangCookieLogin(user) {
    store.promoteCookies(user.uid);
    store.addAccount(user);
    store.setCurrentSession(user.uid);
    this.appendLog('② 雨课堂 Cookie 登录成功：' + user.name);
    this.setData({ password: '', autoTip: '' });
    wx.showToast({ title: '登录成功', icon: 'success' });
    this.closeLogin();
    wx.navigateTo({ url: '/pages/courses/courses' });
  },

  onCodeInput(e) {
    this.setData({ code: e.detail.value });
  },

  async onSendCode() {
    const phone = this.data.username.trim();
    if (!/^1\d{10}$/.test(phone)) {
      wx.showToast({ title: '请输入 11 位手机号', icon: 'none' });
      return;
    }
    this.setData({ codeSending: true });
    const res = await yuketang.sendCode(phone, '', '');
    this.setData({ codeSending: false });
    if (res && res.code === 0) {
      wx.showToast({ title: '验证码已发送', icon: 'success' });
      this.startCodeCountdown();
    } else {
      wx.showModal({
        title: '发送失败',
        content:
          ((res && (res.msg || res.message)) || '接口未返回成功') +
          '\n\n雨课堂发送验证码同样要过腾讯防水墙（ticket / rand），小程序环境拿不到，被拦时就是这个结果。',
        showCancel: false,
      });
    }
  },

  startCodeCountdown() {
    this.clearCodeCountdown();
    this.setData({ codeCountdown: 60 });
    this._codeTimer = setInterval(() => {
      const left = this.data.codeCountdown - 1;
      if (left <= 0) {
        this.clearCodeCountdown();
        return;
      }
      this.setData({ codeCountdown: left });
    }, 1000);
  },

  clearCodeCountdown() {
    if (this._codeTimer) {
      clearInterval(this._codeTimer);
      this._codeTimer = null;
    }
    this.setData({ codeCountdown: 0 });
  },

  onRememberChange(e) {
    this.setData({ remember: !!e.detail.value });
    if (!e.detail.value) store.clearCredential();
  },

  onUnload() {
    this.stopQRPolling();
  },

  refreshAccounts() {
    const accounts = store.getAccounts().map((a) => ({
      uid: a.uid,
      name: a.name,
      school: a.school,
      phone: a.phone,
      platform: a.platform,
      platformLabel: a.platform === 'yuketang' ? '雨课堂' : '学习通',
    }));
    this.setData({
      accounts: accounts,
      currentUid: store.getCurrentSession() || '',
      currentUser: store.getCurrentUser(),
    });
  },

  refreshLogs() {
    this.setData({ logs: log.tail(40) });
  },

  appendLog(text) {
    log.info(text);
    this.refreshLogs();
  },

  // ---------------------------------------------------------- 账号操作

  onSwitchAccount(e) {
    const uid = e.currentTarget.dataset.uid;
    store.setCurrentSession(uid);
    this.refreshAccounts();
    wx.showToast({ title: '已切换账号', icon: 'success' });
  },

  onRemoveAccount(e) {
    const uid = e.currentTarget.dataset.uid;
    const account = store.getAccountById(uid);
    wx.showModal({
      title: '删除账号',
      content: '确定删除 ' + (account ? account.name : uid) + ' 的登录信息？',
      success: (res) => {
        if (!res.confirm) return;
        store.removeAccount(uid);
        store.clearRCToken(uid);
        if (store.getAccounts().length === 0) store.clearCredential();
        this.refreshAccounts();
      },
    });
  },

  goCourses() {
    if (!store.getCurrentSession()) {
      wx.showToast({ title: '请先登录账号', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/courses/courses' });
  },

  goSettings() {
    wx.navigateTo({ url: '/pages/settings/settings' });
  },

  openLogin() {
    const cred = store.getCredential('chaoxing');
    this.setData({
      mode: 'login',
      platform: cred ? 'chaoxing' : 'yuketang',
      username: cred ? cred.username : '',
      password: '',
      qrMode: false,
      qrImage: '',
      autoTip: '',
      rcLoginMode: 'password',
      code: '',
    });
    this.stopQRPolling();
  },

  closeLogin() {
    this.stopQRPolling();
    this.stopRCQRPolling();
    this.setData({ mode: 'list' });
    this.refreshAccounts();
  },

  switchPlatform(e) {
    this.stopQRPolling();
    this.setData({
      platform: e.currentTarget.dataset.platform,
      qrMode: false,
      qrImage: '',
      qrLocalPath: '',
    });
  },

  toggleQR() {
    const next = !this.data.qrMode;
    this._qrRefresh = 0;
    this.setData({ qrMode: next, qrImage: '', qrLocalPath: '' });
    this.stopQRPolling();
    if (next) this.startQRLogin();
  },

  onUsernameInput(e) {
    this.setData({ username: e.detail.value });
  },

  onPasswordInput(e) {
    this.setData({ password: e.detail.value });
  },

  // ---------------------------------------------------------- 学习通登录

  onLoginChaoxing() {
    const username = this.data.username.trim();
    const password = this.data.password;
    if (!username || !password) {
      wx.showToast({ title: '请填写账号和密码', icon: 'none' });
      return;
    }
    this.doLoginChaoxing(username, password, false);
  },

  async doLoginChaoxing(username, password, silent) {
    this.setData({ submitting: true });
    if (silent) this.setData({ autoTip: '正在自动登录…' });
    this.appendLog('① 提交登录请求…');

    try {
      const res = await cxLogin.loginWeb(username, password);
      this.appendLog('   状态码 ' + res.statusCode);

      if (res.error) {
        this.setData({ submitting: false, autoTip: silent ? '自动登录失败：网络请求出错，请手动输入密码' : '' });
        if (!silent) {
          wx.showModal({
            title: '网络请求失败',
            content: res.error + '\n\n' + this.data.envTip,
            showCancel: false,
          });
        }
        return;
      }
      if (!res.data || res.data.status !== true) {
        const msg = (res.data && (res.data.msg2 || res.data.msg)) || '服务端未返回成功状态';
        this.setData({ submitting: false, autoTip: silent ? '自动登录失败：' + msg : '' });
        if (!silent) {
          wx.showModal({ title: '登录失败', content: msg, showCancel: false });
        }
        return;
      }

      this.appendLog('② 登录成功，拉取用户信息…');
      const info = await cxLogin.getUserInfo('');
      if (!info.ok || !info.user) {
        this.setData({ submitting: false, autoTip: silent ? '自动登录失败：用户信息未取到' : '' });
        if (!silent) {
          wx.showModal({
            title: '获取用户信息失败',
            content: '登录通过但用户信息接口未返回成功，请查看日志。',
            showCancel: false,
          });
        }
        return;
      }

      store.promoteCookies(info.user.uid);
      store.addAccount(info.user);
      store.setCurrentSession(info.user.uid);
      if (this.data.remember) store.saveCredential('chaoxing', username, password);
      this.appendLog('③ 已保存账号 ' + info.user.name + '（uid=' + info.user.uid + '）');
      this.setData({ submitting: false, password: '', autoTip: '' });
      wx.showToast({ title: '登录成功', icon: 'success' });
      this.closeLogin();
      wx.navigateTo({ url: '/pages/courses/courses' });
    } catch (e) {
      this.setData({ submitting: false, autoTip: silent ? '自动登录失败：' + (e && e.message ? e.message : String(e)) : '' });
      this.appendLog('✗ 异常：' + (e && e.message ? e.message : String(e)));
    }
  },

  // 学习通扫码登录
  async startQRLogin() {
    this.setData({ qrTip: '正在获取二维码…' });
    this.appendLog('— 学习通扫码：请求二维码 —');
    const data = await cxLogin.getQRCodeData('');
    if (!data || !data.uuid) {
      this.setData({ qrTip: '获取二维码失败，可改用账号密码登录' });
      this.appendLog('✗ 拿不到二维码 uuid，看上面那条 warn（多半是域名校验或风控）');
      return;
    }
    this.setData({
      qrUuid: data.uuid,
      qrEnc: data.enc,
      qrImage: cxLogin.getQRImageUrl(data.uuid),
      qrLocalPath: '',
      qrTip: '正在加载二维码图片…',
    });

    // <image> 取远程图不会带我们的登录 Cookie，服务端有可能直接回白块。
    // 先用带 Cookie 的下载把图抓到本地，能下到就显示本地文件，顺带可一键存相册。
    const url = cxLogin.getQRImageUrl(data.uuid);
    const dl = await http.download(url, '');
    if (dl.ok && dl.path) {
      this.appendLog('二维码图已下载到本地（' + String(dl.statusCode || 200) + '），可点「保存到相册」');
      this.setData({ qrImage: dl.path, qrLocalPath: dl.path, qrTip: '用学习通 App 扫码并确认登录' });
    } else {
      this.appendLog('⚠ 二维码图下载失败 status=' + (dl.statusCode || 0) + '，改用直接显示远程图');
      this.setData({ qrTip: '用学习通 App 扫码并确认登录' });
    }

    let count = 0;
    // 与 Flutter 版对齐：3 秒一轮
    this.qrTimer = setInterval(async () => {
      count += 1;
      if (count > 60) {
        this.stopQRPolling();
        this.setData({ qrTip: '二维码已过期，请重新获取' });
        this.appendLog('✗ 二维码 3 分钟内未被确认，已停止轮询');
        return;
      }
      const status = await cxLogin.checkQRAuthStatus(this.data.qrUuid, this.data.qrEnc);
      if (!status.done) {
        // type=2：这个码已经被用掉了（扫过但没登录成功），必须换一张新的，
        // 否则会一直拿着废码空转——Flutter 版就是这么处理的。
        if (status.data && String(status.data.type) === '2') {
          this.stopQRPolling();
          this._qrRefresh = (this._qrRefresh || 0) + 1;
          if (this._qrRefresh > 6) {
            this.setData({ qrTip: '连续换码多次仍未成功，建议改用密码登录' });
            this.appendLog('✗ 已连续换码 6 次，停止');
            return;
          }
          this.appendLog('⟳ 服务端说这张码已失效（type=2），正在换新码');
          this.setData({ qrTip: '这张码已失效，正在换一张…' });
          this.startQRLogin();
        }
        return;
      }
      this.stopQRPolling();
      this.setData({ qrTip: '扫码成功，正在获取账号信息…' });
      this.appendLog('✓ 已确认授权，拉取用户信息…');
      const info = await cxLogin.getUserInfo('');
      if (!info.ok || !info.user) {
        this.setData({ qrTip: '扫码已确认，但用户信息取不到，请改用密码登录' });
        this.appendLog('✗ 扫码后取用户信息失败（授权过了，说明码是有效的）');
        return;
      }
      store.addAccount(info.user);
      store.setCurrentSession(info.user.uid);
      this.appendLog('② 学习通扫码登录成功：' + info.user.name);
      wx.showToast({ title: '扫码登录成功', icon: 'success' });
      this.closeLogin();
      wx.navigateTo({ url: '/pages/courses/courses' });
    }, 3000);
  },

  // 保存二维码到相册：比长按更稳，长按在部分机型上没有「保存图片」菜单
  saveQRToAlbum() {
    const path = this.data.qrLocalPath;
    if (!path) {
      wx.showToast({ title: '稍等，二维码还没下载完', icon: 'none' });
      return;
    }
    wx.saveImageToPhotosAlbum({
      filePath: path,
      success: () => {
        this.appendLog('二维码已保存到相册');
        wx.showToast({ title: '已存到相册', icon: 'success' });
      },
      fail: (e) => {
        const msg = (e && e.errMsg) || '';
        this.appendLog('保存相册失败：' + msg);
        if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0) {
          wx.showModal({
            title: '需要相册权限',
            content: '请在设置里允许「保存到相册」后重试。',
            confirmText: '去设置',
            success: (r) => {
              if (r.confirm) wx.openSetting({});
            },
          });
        } else {
          wx.showToast({ title: '保存失败，长按图片试试', icon: 'none' });
        }
      },
    });
  },

  // 二维码图片加载失败：<image> 走的是网络图，域名没放行或服务端拦截时是白块
  onQRImageError() {
    this.appendLog('✗ 二维码图片加载失败（白块）。点下面「诊断这张码」看第 2 步结果');
    this.setData({ qrTip: '二维码图没加载出来，可点下方「诊断这张码」' });
  },

  // 扫码诊断：把「拿码 → 下图 → 查状态」三步的真实返回写进日志
  async onQRDiagnose() {
    this.appendLog('===== 扫码诊断开始 =====');
    const t0 = Date.now();
    const data = await cxLogin.getQRCodeData('');
    this.appendLog('1 拿码 refreshQRCode：耗时 ' + (Date.now() - t0) + 'ms，' + (data && data.uuid ? 'uuid=' + String(data.uuid).slice(0, 8) + '…' : '没拿到 uuid'));
    if (!data || !data.uuid) {
      this.appendLog('=> 结论：第 1 步就失败，是网络/域名/风控问题，不是扫码问题');
      return;
    }

    const url = cxLogin.getQRImageUrl(data.uuid);
    await new Promise((resolve) => {
      wx.downloadFile({
        url: url,
        success: (r) => {
          this.appendLog('2 二维码图：status=' + r.statusCode + (r.statusCode === 200 ? '（图能下到，白块是 <image> 渲染问题）' : '（服务端没给图）'));
          resolve();
        },
        fail: (e) => {
          this.appendLog('2 二维码图：下载失败 ' + ((e && e.errMsg) || '') + '（域名没放行就是这条）');
          resolve();
        },
      });
    });

    const st = await cxLogin.checkQRAuthStatus(data.uuid, data.enc);
    this.appendLog('3 查状态 getauthstatus：done=' + st.done + ' raw=' + (st.raw || '(空)'));
    this.appendLog('===== 扫码诊断结束，点右上「复制日志」发我 =====');
  },

  stopQRPolling() {
    if (this.qrTimer) {
      clearInterval(this.qrTimer);
      this.qrTimer = null;
    }
  },

  // ---------------------------------------------------------- 雨课堂登录

  onLoginYuketang() {
    const account = this.data.username.trim();
    if (this.data.rcLoginMode === 'code') {
      const code = this.data.code.trim();
      if (!account || !code) {
        wx.showToast({ title: '请填写手机号和验证码', icon: 'none' });
        return;
      }
      this.doLoginYuketang(account, code, false, 3);
      return;
    }
    const password = this.data.password;
    if (!account || !password) {
      wx.showToast({ title: '请填写手机号/邮箱和密码', icon: 'none' });
      return;
    }
    this.doLoginYuketang(account, password, false, 2);
  },

  async doLoginYuketang(account, password, silent, loginType) {
    const type = loginType || 2;
    this.setData({ submitting: true, autoTip: silent ? '正在自动登录雨课堂…' : '' });
    this.appendLog('① 雨课堂登录中（' + this.data.rcServerLabel + '，' + (type === 3 ? '验证码' : '密码') + '）…');
    try {
      const res = await yuketang.login(type, account, password);
      if (!res.ok) {
        this.setData({ submitting: false, autoTip: silent ? '自动登录失败：' + (res.message || '未知错误') : '' });
        if (!silent) {
          wx.showModal({
            title: '雨课堂登录失败',
            content:
              (res.message || '未知错误') +
              '\n\n当前服务器：' + this.data.rcServerLabel +
              '。若你是长江雨课堂用户，请在上方「服务器」里确认选的是长江雨课堂。\n雨课堂 App 登录需要腾讯防水墙 ticket，小程序里没有实现，被拦时会返回验证类错误。',
            showCancel: false,
          });
        }
        return;
      }

      const user = await yuketang.getUserInfo('');
      if (!user) {
        this.setData({ submitting: false, autoTip: silent ? '自动登录失败：用户信息未取到' : '' });
        if (!silent) {
          wx.showModal({
            title: '获取用户信息失败',
            content: '登录返回成功，但用户信息接口未取到数据。',
            showCancel: false,
          });
        }
        return;
      }
      store.promoteCookies(user.uid);
      store.addAccount(user);
      store.setCurrentSession(user.uid);
      if (this.data.remember && type === 2) store.saveCredential('yuketang', account, password);
      this.appendLog('② 雨课堂账号已保存 ' + user.name);
      this.setData({ submitting: false, password: '', autoTip: '' });
      wx.showToast({ title: '登录成功', icon: 'success' });
      this.closeLogin();
      wx.navigateTo({ url: '/pages/courses/courses' });
    } catch (e) {
      this.setData({ submitting: false, autoTip: silent ? '自动登录失败：' + (e && e.message ? e.message : String(e)) : '' });
      this.appendLog('✗ 异常：' + (e && e.message ? e.message : String(e)));
    }
  },

  // ---------------------------------------------------------- 自检

  runSelfTest() {
    const results = [];
    const push = (name, ok, detail) => results.push({ name: name, ok: ok, detail: detail });

    const md5 = crypto.md5Hash('abc');
    push('MD5', md5 === '900150983cd24fb0d6963f7d28e17f72', md5);

    const cbc = crypto.aesCbcEncrypt('13800138000', K.Constant.webLoginKey);
    push('AES-CBC', typeof cbc === 'string' && cbc.length > 0, String(cbc).slice(0, 24) + '…');

    const ecb = crypto.aesEcbEncrypt('test', K.Constant.appLoginKey);
    push('AES-ECB', typeof ecb === 'string' && ecb.length > 0, String(ecb).slice(0, 24) + '…');

    const rsa = crypto.rsaEncrypt('hello', K.Constant.rsaKey);
    const rsaBytes = crypto.base64Decode(rsa).length;
    push('RSA 分段', rsaBytes % 128 === 0, rsaBytes + ' 字节');

    const uid = store.getUniqueId();
    push('设备标识', uid.length === 32, uid);

    const ua = K.chaoxingUserAgent(uid);
    push('学习通 UA', ua.indexOf('schild:') > 0, ua.slice(0, 40) + '…');

    this.setData({ diag: results });
    this.appendLog('自检完成：' + results.filter((r) => r.ok).length + '/' + results.length + ' 通过');
  },

  clearLog() {
    log.clear();
    this.refreshLogs();
  },

  // 复制日志：设置页和登录页都走这里，保证复制出来的是可读文本
  copyLogs() {
    const lines = log.textTail(120);
    if (lines.length === 0) {
      wx.showToast({ title: '暂无日志', icon: 'none' });
      return;
    }
    wx.setClipboardData({
      data: lines.join('\n'),
      success: () => wx.showToast({ title: '已复制，直接发我', icon: 'none' }),
    });
  },
});
