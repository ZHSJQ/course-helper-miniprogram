// 学习通签到：五种签到方式 + 多账号批量 + 拍照 / 人脸 / 手势 / 签到码 / 二维码 / 位置。
// 对应原工程 lib/pages/actives/sign_in/*。

const store = require('../../utils/store');
const settings = require('../../utils/settings');
const K = require('../../utils/const');
const log = require('../../utils/log');
const coord = require('../../utils/coord');
const activeApi = require('../../api/chaoxing-active');
const signApi = require('../../api/chaoxing-signin');
const imageApi = require('../../api/chaoxing-image');

Page({
  data: {
    courseId: '',
    classId: '',
    cpi: '',
    activeId: '',
    activeName: '',
    activeUrl: '',
    signType: '',
    signTypeLabel: '',
    isGroupSign: false,

    loading: true,
    submitting: false,
    error: '',
    tip: '',

    needPhoto: false,
    needCaptcha: false,
    needFace: false,
    numberCount: 4,
    designatedPlace: '',
    locationRange: '',

    address: '',
    latitude: null,
    longitude: null,

    code: '',
    qrEnc: '',
    qrUrl: '',

    patternDots: [],
    pattern: '',

    accounts: [],
    attendList: [],
    attendCount: 0,
    attendLoading: false,
    results: [],
    currentUser: null,
    selfStatus: '',
  },

  onLoad(query) {
    const signType = query.signType || '';
    this.setData({
      courseId: query.courseId || '',
      classId: query.classId || '',
      cpi: query.cpi || '',
      activeId: query.activeId || '',
      activeName: decodeURIComponent(query.name || '签到'),
      activeUrl: decodeURIComponent(query.url || ''),
      signType: signType,
      signTypeLabel: K.SIGN_TYPE_LABELS[signType] || '签到',
      isGroupSign: !query.classId,
      patternDots: this.buildDots(),
    });
    wx.setNavigationBarTitle({ title: this.data.activeName || '签到' });

    const user = store.getCurrentUser();
    this.setData({ currentUser: user });
    this.loadSignInfo();
    this.loadAttendList();
  },

  buildDots() {
    const dots = [];
    for (let i = 0; i < 9; i += 1) {
      dots.push({
        index: i + 1,
        on: false,
        pos: 'left:' + (i % 3) * 170 + 'rpx;top:' + Math.floor(i / 3) * 170 + 'rpx',
      });
    }
    return dots;
  },

  // ---------------------------------------------------------- 加载签到信息

  async loadSignInfo() {
    const uid = store.getCurrentSession();
    if (!uid) {
      this.setData({ loading: false, error: '未登录' });
      return;
    }

    this.setData({ loading: true, error: '' });

    try {
      let signType = this.data.signType;

      if (this.data.isGroupSign) {
        const detail = await signApi.getGroupSignDetail(this.data.activeId, uid);
        if (detail) {
          const otherId = Number(detail.otherId);
          signType = otherId === 4 ? 'location' : 'normal';
          this.setData({
            signType: signType,
            signTypeLabel: K.SIGN_TYPE_LABELS[signType] || '签到',
            needPhoto: detail.ifPhoto === 1,
          });
        }
      } else {
        const info = await activeApi.getActiveInfoWeb(this.data.activeId, uid);
        if (!info) {
          this.setData({ loading: false, error: '获取签到详情失败，可能活动已结束或登录失效' });
          return;
        }

        if (!signType) {
          signType = K.signTypeFromIndex(info.otherId) || 'normal';
        }

        const patch = {
          signType: signType,
          signTypeLabel: K.SIGN_TYPE_LABELS[signType] || '签到',
          needCaptcha: info.showVCode === 1,
          designatedPlace: signType !== 'normal' ? info.locationText || '' : '',
          locationRange: signType !== 'normal' ? String(info.locationRange || '') : '',
          needPhoto: signType === 'normal' ? info.ifphoto === 1 : false,
          needFace: signType === 'qrcode' || signType === 'location' ? info.openCheckFaceFlag === 1 : false,
          numberCount: info.numberCount ? Number(info.numberCount) : 4,
        };
        this.setData(patch);

        // 课程配置的位置（和原工程一致：未手动选择时自动填充）
        const courseSettings = settings.getCourseSettings(this.data.courseId);
        if (courseSettings && courseSettings.location && !this.data.address) {
          this.setData({
            address: courseSettings.location.address || '未知位置',
            latitude: courseSettings.location.latitude,
            longitude: courseSettings.location.longitude,
          });
        }
      }

      await this.loadAttendStatus();
      this.buildAccountList();
      this.setData({ loading: false });
    } catch (e) {
      log.error('签到信息加载异常', e && e.message);
      this.setData({ loading: false, error: '加载异常：' + (e && e.message ? e.message : e) });
    }
  },

  async loadAttendStatus() {
    if (this.data.isGroupSign) return;
    const uid = store.getCurrentSession();
    const info = await signApi.getAttendInfo(this.data.activeId, uid);
    if (!info) return;
    const status = Number(info.status);
    this.setData({
      selfStatus: status === 0 ? '未签到' : K.SIGN_STATUS_TEXTS[status] || '已完成',
    });
  },

  // 签到名单（对应原版 attend_list.dart）：群聊签到没有严格权鉴，直接可读
  async loadAttendList() {
    if (!this.data.isGroupSign) return;
    this.setData({ attendLoading: true });
    const uid = store.getCurrentSession();
    const data = await signApi.getGroupAttendList(this.data.activeId, uid);
    const list = (data && data.yiqianList) || [];
    const signedUids = {};
    const rows = list.map((item) => {
      const itemUid = String(item.uid || '');
      signedUids[itemUid] = true;
      return {
        uid: itemUid,
        name: item.name || '未知',
        time: this.formatAttendTime(item.updatetime),
      };
    });
    const accounts = this.data.accounts.map((acc) => {
      if (!signedUids[acc.uid]) return acc;
      return Object.assign({}, acc, { statusText: '已签到', statusOk: true });
    });
    this.setData({
      attendList: rows,
      attendCount: rows.length,
      attendLoading: false,
      accounts: accounts,
    });
  },

  formatAttendTime(value) {
    const ts = Number(value);
    if (!ts) return '';
    const d = new Date(ts);
    const p = (n) => (n < 10 ? '0' + n : '' + n);
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  },

  buildAccountList() {
    const currentUid = store.getCurrentSession();
    const accounts = store
      .getAccounts()
      .filter((a) => a.platform === 'chaoxing')
      .map((a) => ({
        uid: a.uid,
        name: a.name,
        selected: a.uid === currentUid,
        objectId: '',
        uploadState: '',
        statusText: a.uid === currentUid ? this.data.selfStatus || '' : '',
        statusOk: a.uid === currentUid && this.data.selfStatus === '签到成功',
      }));

    let patch = { accounts: accounts };
    // 拍照签到：按顺序给选中账号分配课程配置的图片
    if (this.data.needPhoto) {
      const courseSettings = settings.getCourseSettings(this.data.courseId);
      const objectIds = (courseSettings && courseSettings.imageObjectIds) || [];
      accounts.forEach((acc, i) => {
        if (objectIds[i]) acc.objectId = objectIds[i];
      });
      patch.accounts = accounts;
    }
    this.setData(patch);
  },

  // ---------------------------------------------------------- 账号交互

  toggleAccount(e) {
    const index = e.currentTarget.dataset.index;
    const accounts = this.data.accounts.slice();
    if (!accounts[index]) return;
    accounts[index].selected = !accounts[index].selected;
    this.setData({ accounts: accounts });
  },

  selectAll() {
    const accounts = this.data.accounts.map((a) => Object.assign({}, a, { selected: true }));
    this.setData({ accounts: accounts });
  },

  clearAll() {
    const accounts = this.data.accounts.map((a) => Object.assign({}, a, { selected: false }));
    this.setData({ accounts: accounts });
  },

  // 拍照 / 相册上传（逐账号上传，避免 token 冲突）
  async onPickPhoto(e) {
    const index = e.currentTarget.dataset.index;
    const account = this.data.accounts[index];
    if (!account) return;

    const res = await new Promise((resolve) => {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['camera', 'album'],
        sizeType: ['compressed'],
        success: resolve,
        fail: () => resolve(null),
      });
    });
    if (!res || !res.tempFiles || !res.tempFiles.length) return;

    this.setAccountState(index, { uploadState: '上传中…' });
    const objectId = await imageApi.uploadImage(res.tempFiles[0].tempFilePath, account.uid);
    if (objectId) {
      this.setAccountState(index, { objectId: objectId, uploadState: '已上传' });
      wx.showToast({ title: '上传成功', icon: 'success' });
    } else {
      this.setAccountState(index, { uploadState: '上传失败' });
      wx.showToast({ title: '上传失败，请查看日志', icon: 'none' });
    }
  },

  setAccountState(index, patch) {
    const accounts = this.data.accounts.slice();
    accounts[index] = Object.assign({}, accounts[index], patch);
    this.setData({ accounts: accounts });
  },

  setStatus(uid, text, ok) {
    const accounts = this.data.accounts.map((a) =>
      a.uid === uid ? Object.assign({}, a, { statusText: text, statusOk: !!ok }) : a
    );
    this.setData({ accounts: accounts });
  },

  // ---------------------------------------------------------- 位置

  async onChooseLocation() {
    const res = await new Promise((resolve) => {
      wx.chooseLocation({
        success: resolve,
        fail: () => resolve(null),
      });
    });
    if (!res) return;

    // chooseLocation 返回 GCJ-02，学习通按 BD-09 走
    const bd = coord.gcj02ToBd09(res.latitude, res.longitude);
    this.setData({
      address: res.address || res.name || '未知位置',
      latitude: bd.latitude,
      longitude: bd.longitude,
    });
    settings.saveCourseLocation(this.data.courseId, {
      address: res.address || res.name || '',
      latitude: bd.latitude,
      longitude: bd.longitude,
      classroom: res.name || '',
    });
    wx.showToast({ title: '位置已保存', icon: 'success' });
  },

  async onUseCurrentLocation() {
    const res = await new Promise((resolve) => {
      wx.getLocation({
        type: 'gcj02',
        success: resolve,
        fail: () => resolve(null),
      });
    });
    if (!res) {
      wx.showToast({ title: '获取定位失败，请检查授权', icon: 'none' });
      return;
    }
    const bd = coord.gcj02ToBd09(res.latitude, res.longitude);
    this.setData({
      address: this.data.address || '当前位置',
      latitude: bd.latitude,
      longitude: bd.longitude,
    });
  },

  getSubmitPoint() {
    let lat = Number(this.data.latitude);
    let lng = Number(this.data.longitude);
    if (!isFinite(lat) || !isFinite(lng)) return null;

    const jitterOn = settings.get('locationJitter');
    const range = Number(this.data.locationRange) || 0;
    if (jitterOn && range > 0) {
      const point = coord.jitter(lat, lng, range, settings.get('locationJitterRatio'));
      lat = point.latitude;
      lng = point.longitude;
    }
    return { latitude: lat, longitude: lng, address: this.data.address || '未知位置' };
  },

  // ---------------------------------------------------------- 手势 / 签到码

  onPatternTap(e) {
    const index = e.currentTarget.dataset.index;
    if (this.data.pattern.indexOf(String(index)) >= 0) return;
    const pattern = this.data.pattern + index;
    const dots = this.data.patternDots.map((d) =>
      Object.assign({}, d, { on: pattern.indexOf(String(d.index)) >= 0 })
    );
    this.setData({ pattern: pattern, patternDots: dots });
    if (pattern.length >= 4) {
      // 4 个点以上就允许提交，避免误触直接校验
      this.setData({ tip: '已选择 ' + pattern.length + ' 个点，点「校验并签到」' });
    }
  },

  resetPattern() {
    this.setData({ pattern: '', patternDots: this.buildDots(), tip: '' });
  },

  onCodeInput(e) {
    this.setData({ code: e.detail.value });
  },

  // ---------------------------------------------------------- 二维码

  async onScanQR() {
    const res = await new Promise((resolve) => {
      wx.scanCode({
        onlyFromCamera: false,
        success: resolve,
        fail: () => resolve(null),
      });
    });
    if (!res || !res.result) return;
    await this.parseQR(res.result);
  },

  onPasteQR() {
    wx.showModal({
      title: '粘贴二维码链接',
      editable: true,
      placeholderText: 'https://mobilelearn.chaoxing.com/widget/sign/e?...',
      success: (res) => {
        if (res.confirm && res.content) this.parseQR(res.content);
      },
    });
  },

  async parseQR(url) {
    const text = String(url).trim();
    if (text.indexOf('mobilelearn.chaoxing.com/widget/sign/e') < 0) {
      wx.showModal({ title: '二维码无效', content: '不是学习通签到二维码', showCancel: false });
      return;
    }

    const queryIndex = text.indexOf('?');
    const query = queryIndex >= 0 ? text.slice(queryIndex + 1) : '';
    const params = {};
    query.split('&').forEach((pair) => {
      const parts = pair.split('=');
      if (parts.length >= 2) params[parts[0]] = decodeURIComponent(parts[1]);
    });

    if (params.id && params.id !== this.data.activeId) {
      wx.showModal({ title: '二维码不匹配', content: '这个二维码属于其它活动', showCancel: false });
      return;
    }
    if (!params.enc) {
      wx.showModal({ title: '二维码缺少 enc', content: '请让老师重新展示二维码', showCancel: false });
      return;
    }

    this.setData({ qrEnc: params.enc, qrUrl: text, tip: '二维码已读取，可以签到' });

    if (params.c) {
      const detail = await signApi.getSignDetail(this.data.activeId, params.c, store.getCurrentSession());
      if (detail && detail.signCode && detail.signCode !== params.c) {
        this.setData({ tip: '二维码已过期，请重新扫码' });
        this.setData({ qrEnc: '' });
        return;
      }
    }
    this.submit();
  },

  // ---------------------------------------------------------- 提交

  async submit() {
    if (this.data.submitting) return;

    const selected = this.data.accounts.filter((a) => a.selected);
    if (!selected.length) {
      wx.showToast({ title: '请选择签到账号', icon: 'none' });
      return;
    }
    if (this.data.needPhoto) {
      const missing = selected.filter((a) => !a.objectId);
      if (missing.length) {
        wx.showToast({ title: '还有 ' + missing.length + ' 个账号未上传照片', icon: 'none' });
        return;
      }
    }
    if (this.data.signType === 'code' && this.data.code.length !== Number(this.data.numberCount)) {
      wx.showToast({ title: '请输入 ' + this.data.numberCount + ' 位签到码', icon: 'none' });
      return;
    }
    if (this.data.signType === 'pattern' && this.data.pattern.length < 4) {
      wx.showToast({ title: '请至少连 4 个点', icon: 'none' });
      return;
    }
    if (this.data.signType === 'qrcode' && !this.data.qrEnc) {
      wx.showToast({ title: '请先扫码', icon: 'none' });
      return;
    }
    if (this.data.signType === 'location') {
      const point = this.getSubmitPoint();
      if (!point) {
        wx.showToast({ title: '请先选择签到位置', icon: 'none' });
        return;
      }
    }

    this.setData({ submitting: true, results: [] });

    // 手势 / 签到码先统一校验一次
    if (this.data.signType === 'pattern' || this.data.signType === 'code') {
      const verifyCode = this.data.signType === 'pattern' ? this.data.pattern : this.data.code;
      const errorMsg = await signApi.checkSignCode(this.data.activeId, verifyCode, store.getCurrentSession());
      if (errorMsg) {
        this.setData({ submitting: false });
        wx.showModal({ title: '校验未通过', content: errorMsg, showCancel: false });
        return;
      }
    }

    const results = [];
    for (let i = 0; i < selected.length; i += 1) {
      const account = selected[i];
      this.setStatus(account.uid, '签到中…', false);
      const result = await this.signForAccount(account);
      results.push(result);
      this.setStatus(account.uid, result.message, result.ok);
    }

    this.setData({ submitting: false, results: results });
    const okCount = results.filter((r) => r.ok).length;
    wx.showModal({
      title: okCount === results.length ? '全部签到成功' : '签到结果',
      content:
        '成功 ' + okCount + '/' + results.length + '\n' +
        results.map((r) => r.name + '：' + r.message).join('\n'),
      showCancel: false,
    });
  },

  async signForAccount(account, retried) {
    const uid = account.uid;
    this.userValidate = this.userValidate || {};
    this.userEnc2 = this.userEnc2 || {};
    const validate = this.userValidate[uid] || '';
    const enc2 = this.userEnc2[uid] || '';
    const courseId = this.data.courseId;
    const activeId = this.data.activeId;
    const point = this.getSubmitPoint();

    // 人脸
    let faceId = '';
    let faceEnc = '';
    if (this.data.needFace) {
      faceId = (await imageApi.getFaceId(uid)) || '';
      if (faceId) faceEnc = (await imageApi.getFaceEnc(uid, activeId, faceId)) || '';
      if (!faceId) {
        return { name: account.name, ok: false, message: '未录入人脸，无法人脸签到' };
      }
    }

    let raw = null;
    try {
      if (this.data.isGroupSign) {
        if (this.data.signType === 'location') {
          raw = await signApi.groupSign(uid, activeId, {
            address: point ? point.address : '',
            latitude: point ? point.latitude : 0,
            longitude: point ? point.longitude : 0,
          });
        } else {
          raw = await signApi.groupSign(uid, activeId, { objectId: account.objectId });
        }
      } else if (this.data.signType === 'normal') {
        raw = await signApi.normalSign(uid, courseId, activeId, {
          objectId: account.objectId,
          validate: validate,
        });
      } else if (this.data.signType === 'pattern') {
        raw = await signApi.codeSign(uid, courseId, activeId, this.data.pattern, {
          address: point ? point.address : '',
          latitude: point ? point.latitude : undefined,
          longitude: point ? point.longitude : undefined,
          validate: validate,
        });
      } else if (this.data.signType === 'code') {
        raw = await signApi.codeSign(uid, courseId, activeId, this.data.code, {
          address: point ? point.address : '',
          latitude: point ? point.latitude : undefined,
          longitude: point ? point.longitude : undefined,
          validate: validate,
        });
      } else if (this.data.signType === 'qrcode') {
        raw = await signApi.qrCodeSign(uid, courseId, activeId, this.data.qrEnc, {
          address: point ? point.address : '',
          latitude: point ? point.latitude : undefined,
          longitude: point ? point.longitude : undefined,
          faceId: faceId,
          faceEnc: faceEnc,
          validate: validate,
          enc2: enc2,
        });
      } else if (this.data.signType === 'location') {
        raw = await signApi.locationSign(
          uid,
          courseId,
          activeId,
          point.address,
          point.latitude,
          point.longitude,
          { faceId: faceId, faceEnc: faceEnc, validate: validate }
        );
      }
    } catch (e) {
      log.error('签到异常', e && e.message);
      return { name: account.name, ok: false, message: '异常：' + (e && e.message ? e.message : e) };
    }

    const text = raw === null || raw === undefined ? '' : String(raw).trim();
    if (text === 'success') return { name: account.name, ok: true, message: '签到成功' };
    if (text === 'success2') return { name: account.name, ok: false, message: '已过截止时间' };
    if (text.indexOf('签到失败，请重新扫描') >= 0) return { name: account.name, ok: false, message: '二维码已过期' };
    if (text.indexOf('validate') === 0) {
      if (retried) {
        return { name: account.name, ok: false, message: '验证已通过但签到仍未成功' };
      }
      // validate_XXX 里带 enc2，二维码签到重试时要用
      const parts = text.split('_');
      if (parts.length > 1) this.userEnc2[uid] = parts[1];
      this.setStatus(uid, '需要滑块验证', false);
      const ok = await this.openCaptcha(uid);
      if (!ok) return { name: account.name, ok: false, message: '验证码未通过，签到取消' };
      return this.signForAccount(account, true);
    }
    return { name: account.name, ok: false, message: text || '无响应' };
  },

  // 打开滑块页，拿到 validate 后存起来（同一账号重试用）
  openCaptcha(uid) {
    return new Promise((resolve) => {
      wx.navigateTo({
        url: '/pages/captcha/captcha?referer=' + encodeURIComponent(this.data.activeUrl || ''),
        events: {
          validate: (validate) => {
            if (validate) {
              this.userValidate[uid] = validate;
              resolve(true);
            } else {
              resolve(false);
            }
          },
        },
        fail: () => resolve(false),
      });
    });
  },

  onRetry() {
    this.loadSignInfo();
  },
});
