// 雨课堂签到：扫码签到（source=21 + ticket）与位置签到（source=27）。
// 对应原工程 lib/pages/courses/courses.dart 中的扫码 / 位置签到入口。

const store = require('../../utils/store');
const settings = require('../../utils/settings');
const log = require('../../utils/log');
const rc = require('../../api/yuketang');

// 在以 center 为圆心、radius 米为半径的圆内随机偏移一点
function jitter(lat, lng, radius) {
  if (!radius || radius <= 0) return { lat: lat, lng: lng };
  const ratio = Number(settings.get('locationJitterRatio')) || 0.6;
  const r = radius * ratio * Math.sqrt(Math.random());
  const theta = Math.random() * Math.PI * 2;
  const dLat = (r * Math.cos(theta)) / 111320;
  const dLng = (r * Math.sin(theta)) / (111320 * Math.cos((lat * Math.PI) / 180));
  return { lat: lat + dLat, lng: lng + dLng };
}

Page({
  data: {
    mode: 'scan',
    lessonId: '',
    title: '',
    qrContent: '',
    submitting: false,
    accounts: [],
    results: [],

    // 位置签到
    eligibilityText: '',
    latitude: '',
    longitude: '',
    address: '',
    center: null,
  },

  onLoad(query) {
    const mode = query.mode === 'location' ? 'location' : 'scan';
    this.setData({
      mode: mode,
      lessonId: query.lessonId || '',
      title: decodeURIComponent(query.title || '签到'),
    });
    wx.setNavigationBarTitle({ title: mode === 'location' ? '位置签到' : '扫码签到' });

    const accounts = store
      .getAccounts()
      .filter((a) => !!store.getRCToken(a.uid))
      .map((a) => ({ uid: a.uid, name: a.name, selected: a.uid === store.getCurrentSession() }));
    this.setData({ accounts: accounts });

    if (mode === 'location') this.checkEligibility();
  },

  toggleAccount(e) {
    const index = e.currentTarget.dataset.index;
    const accounts = this.data.accounts.slice();
    accounts[index] = Object.assign({}, accounts[index], { selected: !accounts[index].selected });
    this.setData({ accounts: accounts });
  },

  // ---------------------------------------------------------- 扫码

  onQrInput(e) {
    this.setData({ qrContent: e.detail.value });
  },

  scanQr() {
    wx.scanCode({
      onlyFromCamera: false,
      success: (res) => {
        const content = res.result || res.path || '';
        if (!content) {
          wx.showToast({ title: '没有识别到内容', icon: 'none' });
          return;
        }
        this.setData({ qrContent: content });
        this.submitScan();
      },
      fail: () => wx.showToast({ title: '已取消扫码', icon: 'none' }),
    });
  },

  async submitScan() {
    const content = String(this.data.qrContent || '').trim();
    if (!content) {
      wx.showToast({ title: '请粘贴或扫描二维码内容', icon: 'none' });
      return;
    }
    const selected = this.data.accounts.filter((a) => a.selected);
    if (!selected.length) {
      wx.showToast({ title: '请选择账号', icon: 'none' });
      return;
    }

    this.setData({ submitting: true, results: [] });
    const results = [];
    for (let i = 0; i < selected.length; i += 1) {
      const account = selected[i];
      const res = await rc.scanAndCheckIn(account.uid, content);
      const ok = !!(res && res.code === 0);
      results.push({
        name: account.name,
        ok: ok,
        message: ok ? '签到成功' : (res && res.message) || '签到失败',
      });
    }
    this.setData({ submitting: false, results: results });
    this.report(results);
  },

  // ---------------------------------------------------------- 位置

  async checkEligibility() {
    const uid = store.getCurrentSession();
    const data = await rc.getLocationEligibility(uid);
    if (!data) {
      this.setData({ eligibilityText: '暂时拿不到位置签到信息（可能需要先在雨课堂 App 进入课堂一次）' });
      return;
    }
    this.setData({ eligibilityText: JSON.stringify(data, null, 2) });

    // 兼容常见字段名，拿到老师的中心点与半径
    const lat = data.latitude || data.lat || (data.location && (data.location.latitude || data.location.lat));
    const lng = data.longitude || data.lng || (data.location && (data.location.longitude || data.location.lng));
    const radius = data.radius || data.range || (data.location && (data.location.radius || data.location.range));
    if (lat && lng) {
      this.setData({ center: { lat: Number(lat), lng: Number(lng), radius: Number(radius) || 0 } });
    }
  },

  useCenter() {
    const center = this.data.center;
    if (!center) {
      wx.showToast({ title: '没有拿到老师的坐标', icon: 'none' });
      return;
    }
    const point = settings.get('locationJitter')
      ? jitter(center.lat, center.lng, center.radius)
      : { lat: center.lat, lng: center.lng };
    this.setData({
      latitude: point.lat.toFixed(6),
      longitude: point.lng.toFixed(6),
      address: '课堂中心点附近',
    });
  },

  chooseLocation() {
    wx.chooseLocation({
      success: (res) => {
        const point = settings.get('locationJitter')
          ? jitter(res.latitude, res.longitude, this.data.center ? this.data.center.radius : 0)
          : { lat: res.latitude, lng: res.longitude };
        this.setData({
          latitude: point.lat.toFixed(6),
          longitude: point.lng.toFixed(6),
          address: res.name || res.address || '地图选点',
        });
      },
      fail: () => wx.showToast({ title: '已取消选点', icon: 'none' }),
    });
  },

  useCurrent() {
    wx.getLocation({
      type: 'gcj02',
      success: (res) => {
        const point = settings.get('locationJitter')
          ? jitter(res.latitude, res.longitude, this.data.center ? this.data.center.radius : 0)
          : { lat: res.latitude, lng: res.longitude };
        this.setData({
          latitude: point.lat.toFixed(6),
          longitude: point.lng.toFixed(6),
          address: '当前定位',
        });
      },
      fail: () => wx.showToast({ title: '定位失败，请检查权限', icon: 'none' }),
    });
  },

  onLatInput(e) {
    this.setData({ latitude: e.detail.value });
  },

  onLngInput(e) {
    this.setData({ longitude: e.detail.value });
  },

  onAddressInput(e) {
    this.setData({ address: e.detail.value });
  },

  async submitLocation() {
    const lat = parseFloat(this.data.latitude);
    const lng = parseFloat(this.data.longitude);
    if (isNaN(lat) || isNaN(lng)) {
      wx.showToast({ title: '请先获取坐标', icon: 'none' });
      return;
    }
    if (!this.data.lessonId) {
      wx.showToast({ title: '缺少课堂 ID', icon: 'none' });
      return;
    }

    const selected = this.data.accounts.filter((a) => a.selected);
    if (!selected.length) {
      wx.showToast({ title: '请选择账号', icon: 'none' });
      return;
    }

    this.setData({ submitting: true, results: [] });
    const results = [];
    for (let i = 0; i < selected.length; i += 1) {
      const account = selected[i];
      // 每个账号单独抖动，避免多账号坐标完全一致
      const point = settings.get('locationJitter')
        ? jitter(lat, lng, this.data.center ? this.data.center.radius : 0)
        : { lat: lat, lng: lng };
      const res = await rc.submitLocation(account.uid, this.data.lessonId, point.lat, point.lng, this.data.address || '位置签到');
      const ok = !!(res && res.code === 0);
      results.push({
        name: account.name,
        ok: ok,
        message: ok ? '签到成功' : (res && res.message) || '签到失败',
      });
    }
    this.setData({ submitting: false, results: results });
    this.report(results);
  },

  report(results) {
    const okCount = results.filter((r) => r.ok).length;
    wx.showModal({
      title: okCount === results.length ? '全部成功' : '部分失败',
      content: '成功 ' + okCount + '/' + results.length + '\n' + results.map((r) => r.name + '：' + r.message).join('\n'),
      showCancel: false,
    });
  },

  refreshEligibility() {
    this.checkEligibility();
  },
});
