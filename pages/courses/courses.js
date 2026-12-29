// 课程列表。学习通走 backclazzdata，雨课堂只列「正在上课」的课堂。
// 对应原工程 lib/pages/courses/list.dart。

const store = require('../../utils/store');
const log = require('../../utils/log');
const cxCourse = require('../../api/chaoxing-course');
const yuketang = require('../../api/yuketang');
const day = require('../../utils/day');
const changelog = require('../../utils/changelog');

// 常见复姓（两字姓）。覆盖《百家姓》里的复姓与校园里常见的少数民族姓氏转写。
const COMPOUND = [
  '欧阳', '太史', '端木', '上官', '司马', '东方', '独孤', '南宫', '万俟', '闻人',
  '夏侯', '诸葛', '尉迟', '公羊', '赫连', '澹台', '皇甫', '宗政', '濮阳', '公冶',
  '太叔', '申屠', '公孙', '慕容', '仲孙', '钟离', '长孙', '宇文', '司徒', '鲜于',
  '司空', '闾丘', '子车', '亓官', '司寇', '巫马', '公西', '颛孙', '壤驷', '公良',
  '漆雕', '乐正', '宰父', '谷梁', '拓跋', '夹谷', '轩辕', '令狐', '段干', '百里',
  '呼延', '东郭', '南门', '羊舌', '微生', '梁丘', '左丘', '东里', '西门', '第五',
  '即墨', '达奚', '褚师', '王孙', '叔孙', '仲长',
];

function clean(name) {
  return String(name || '')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[（(].*$/, '') // 去掉「张三（2023级）」这类后缀
    .trim();
}

/**
 * 取姓氏。中文名按复姓表判断，英文名/手机号等非中文原样返回首位。
 */
function surname(name) {
  const n = clean(name);
  if (!n) return '';
  if (!/[\u4e00-\u9fa5]/.test(n[0])) {
    // 英文名取第一个词的首字母；其它（手机号、纯数字）不猜
    const word = n.split(/[^A-Za-z]+/).filter(Boolean)[0];
    if (word) return word[0].toUpperCase();
    return '';
  }
  if (n.length >= 3 && COMPOUND.indexOf(n.slice(0, 2)) >= 0) return n.slice(0, 2);
  if (n.length === 2 && COMPOUND.indexOf(n) >= 0) return n; // 姓名本身就是一个复姓
  return n.slice(0, 1);
}

/**
 * 用于问候的称呼：「郑同学」「欧阳同学」，取不到姓就退回「同学」。
 */
function classmate(name) {
  const s = surname(name);
  return s ? s + '同学' : '同学';
}

// 课程卡首字母色块：同一门课颜色固定，列表一眼能分辨
const TINTS = [
  'linear-gradient(135deg,#6d9bff,#3b6bff)',
  'linear-gradient(135deg,#7ad3a3,#22a06b)',
  'linear-gradient(135deg,#ffb37a,#f2762e)',
  'linear-gradient(135deg,#b18cff,#7c5cff)',
  'linear-gradient(135deg,#ff9bb3,#e8437a)',
  'linear-gradient(135deg,#6fd0e0,#1490a6)',
];

// 顶部背景图：都是用户提供的风景照，已压到 750×520、单张 20~60KB
const HERO_PHOTOS = [
  '/images/hero/h01.jpg',
  '/images/hero/h02.jpg',
  '/images/hero/h03.jpg',
  '/images/hero/h04.jpg',
  '/images/hero/h05.jpg',
  '/images/hero/h06.jpg',
  '/images/hero/h07.jpg',
  '/images/hero/h08.jpg',
  '/images/hero/h09.jpg',
  '/images/hero/h10.jpg',
  '/images/hero/h11.jpg',
  '/images/hero/h12.jpg',
  '/images/hero/h13.jpg',
  '/images/hero/h14.jpg',
  '/images/hero/h15.jpg',
  '/images/hero/h16.jpg',
  '/images/hero/h17.jpg',
  '/images/hero/h18.jpg',
  '/images/hero/h19.jpg',
  '/images/hero/h20.jpg'
];

function pickHeroPhoto(cur) {
  if (HERO_PHOTOS.length < 2) return HERO_PHOTOS[0] || '';
  let next = cur;
  // 别连着两次撞到同一张，否则看着像没换
  while (next === cur) {
    next = HERO_PHOTOS[Math.floor(Math.random() * HERO_PHOTOS.length)];
  }
  return next;
}

function tintOf(text) {
  const name = String(text || '课');
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) sum += name.charCodeAt(i);
  return TINTS[sum % TINTS.length];
}

// 封面图：学习通给课程图，雨课堂给教师头像，能用的就显示，不能用的退回纯色块
function coverOf(src) {
  let u = String(src || '').trim();
  if (u.indexOf('//') === 0) u = 'https:' + u;
  if (u.indexOf('http://') === 0) u = u.replace('http://', 'https://');
  if (u.indexOf('http') !== 0) return '';
  return u;
}

function decorate(list, platform) {
  const live = platform === 'yuketang';
  return (list || []).map((c) =>
    Object.assign({}, c, {
      initial: String(c.name || '课').trim().slice(0, 1),
      tint: tintOf(c.name),
      cover: coverOf(c.image),
      live: live,
      tag: live ? '上课中' : '学习通',
    })
  );
}

Page({
  data: {
    hi: null,
    initial: '课',
    guest: false,
    hasLive: false,
    statusBar: 20,
    menuGap: 0,
    canBack: false,
    nowTitle: '正在获取课程…',
    notice: {},
    noticeList: [],
    noticeExpanded: false,
    platform: 'chaoxing',
    platformLabel: '学习通',
    user: null,
    callName: '同学',
    quote: '',
    avatar: '',
    courses: [],
    loading: false,
    error: '',
    lastRefresh: '',
    rcServer: 'yuketang',
    heroA: '',
    heroB: '',
    heroCur: 'a',
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    // 右上角被微信胶囊占着：算出胶囊左边界到屏幕右边的距离，品牌行右侧留这么多，
    // 设置按钮就永远落在胶囊左边，不会被压住。
    let menuGap = 0;
    try {
      const menu = wx.getMenuButtonBoundingClientRect && wx.getMenuButtonBoundingClientRect();
      if (menu && menu.left && info && info.windowWidth) {
        menuGap = Math.max(0, info.windowWidth - menu.left + 6);
      }
    } catch (e) {
      menuGap = 0;
    }
    this.setData({
      statusBar: (info && info.statusBarHeight) || 20,
      menuGap: menuGap,
      canBack: typeof getCurrentPages === 'function' && getCurrentPages().length > 1,
    });
    this.refreshHi();
    this.setData({ heroA: pickHeroPhoto(''), heroCur: 'a' });
    this.setData({
      notice: changelog.latest() || {},
      noticeList: changelog.rest(),
    });
    this.loadCourses();
  },

  onShow() {
    this.refreshHi();
    this.startQuoteTimer();
    // 登录状态可能在上一个页面变了（登录成功 / 删掉账号），这里对齐一次
    const logged = !!store.getCurrentUser();
    if (logged === this.data.guest) this.loadCourses();
  },

  onHide() {
    this.stopQuoteTimer();
  },

  onUnload() {
    this.stopQuoteTimer();
  },

  // 问候卡：日期 / 星期 / 今天什么日子 / 一句祝福，按本地时间实时算
  refreshHi() {
    const hi = day.getDayInfo();
    // 已经有语录就保留（用户可能刚翻过），没有才用当天的第一句（节日当天就是节日祝福）
    this.setData({ hi: hi, quote: this.data.quote || hi.bless });
  },

  // 每分钟换一条语录：只在页面可见时跑，切走就停，别在后台空转
  startQuoteTimer() {
    this.stopQuoteTimer();
    this._quoteTimer = setInterval(() => {
      this.setData({ quote: day.nextQuote(this.data.quote) });
      // 语录一分钟一换，背景跟着一起换，两者同步
      this.swapHero();
    }, 60000);
  },

  stopQuoteTimer() {
    if (this._quoteTimer) {
      clearInterval(this._quoteTimer);
      this._quoteTimer = null;
    }
  },

  // 点「换一句」：立刻换，并且把一分钟的计时重新起算
  changeBless() {
    this.setData({ quote: day.nextQuote(this.data.quote) });
    this.swapHero();
    this.startQuoteTimer();
  },

  toggleNotice() {
    this.setData({ noticeExpanded: !this.data.noticeExpanded });
  },

  onFootTap() {
    if (this.data.guest) {
      this.goLogin();
      return;
    }
    this.goSettings();
  },

  // 顶部状态胶囊：有课直接进，没课就刷新一次
  onNowTap() {
    if (this.data.guest) {
      this.goLogin();
      return;
    }
    if (this.data.hasLive && this.data.courses[0]) {
      this.onTapCourse({ currentTarget: { dataset: { index: 0 } } });
      return;
    }
    this.loadCourses();
  },

  onSpotTap() {
    if (this.data.hasLive && this.data.courses[0]) {
      this.onTapCourse({ currentTarget: { dataset: { index: 0 } } });
      return;
    }
    wx.pageScrollTo({ scrollTop: 900, duration: 300 });
  },

  // 顶部状态与高亮卡的文案，跟着课程数据一起刷新
  refreshHead() {
    const list = this.data.courses || [];
    const live = this.data.platform === 'yuketang' && list.length > 0;
    let title = '当前无课';
    if (this.data.loading) title = '正在获取课程…';
    else if (live) title = '正在上课 · ' + (list[0].name || '课堂');
    else if (list.length) title = '当前无课 · ' + list.length + ' 门课程待命';
    this.setData({ hasLive: live, nowTitle: title });
  },

  syncAvatar(user) {
    const name = String((user && user.name) || '').trim();
    const initial = name ? name.slice(-1) : '课';
    // 账号里带了真实头像就用它；http 的图在小程序里会被拦，统一提升到 https
    let avatar = String((user && user.avatar) || '').trim();
    if (avatar && avatar.indexOf('http://') === 0) avatar = avatar.replace('http://', 'https://');
    if (avatar && avatar.indexOf('//') === 0) avatar = 'https:' + avatar;
    // 相对路径拼不出合法图片地址，直接当没有，退回文字头像
    if (avatar && avatar.indexOf('http') !== 0) avatar = '';
    if (this.data.initial !== initial || this.data.avatar !== avatar) {
      this.setData({ initial: initial, avatar: avatar });
    }
  },

  // 头像加载失败（多半是域名没在后台白名单里）就退回文字头像，别留一块灰
  // 某张封面挂了就单独退回色块，不影响整张列表
  onCoverError(e) {
    const index = e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.index : -1;
    if (index < 0) return;
    const patch = {};
    patch['courses[' + index + '].cover'] = '';
    this.setData(patch);
  },

  // 两个槽位轮流挂新图：每次都换 src 重绘，旧图不会赖在屏幕上
  swapHero() {
    const cur = this.data.heroCur === 'a' ? 'a' : 'b';
    const other = cur === 'a' ? 'b' : 'a';
    const used = this.data['hero' + cur.toUpperCase()];
    const patch = {};
    // 先把新图塞进看不见的那个槽位，等它解码完再切过去，中间不会闪白
    patch['hero' + other.toUpperCase()] = pickHeroPhoto(used);
    this.setData(patch);
    const that = this;
    if (this._heroTimer) clearTimeout(this._heroTimer);
    this._heroTimer = setTimeout(function () {
      that.setData({ heroCur: other });
    }, 120);
  },

  // 背景图万一读不到，把这一个槽位清掉，退回收到的上一张
  onHeroError(e) {
    const slot = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.slot) || '';
    if (slot !== 'a' && slot !== 'b') return;
    const patch = {};
    patch['hero' + slot.toUpperCase()] = '';
    this.setData(patch);
  },

  onAvatarError() {
    this.setData({ avatar: '' });
  },

  onPullDownRefresh() {
    this.loadCourses().then(() => wx.stopPullDownRefresh());
  },

  async loadCourses() {
    // 每次刷新（下拉 / 点「刷新」/ 顶部胶囊 / 自动重新拉取）顺手换一张背景
    this.swapHero();
    const user = store.getCurrentUser();
    if (!user) {
      // 游客模式：不登录也能进来看，只是没有课程数据
      this.setData({
        guest: true,
        loading: false,
        error: '',
        user: null,
        courses: [],
        platformLabel: '未登录',
        hasLive: false,
        nowTitle: '先随便看看，登录后同步课程',
        lastRefresh: '',
        initial: '访',
        callName: '同学',
        avatar: '',
      });
      return;
    }

    this.setData({
      guest: false,
      loading: true,
      error: '',
      user: user,
      platform: user.platform,
      platformLabel: user.platform === 'yuketang' ? '雨课堂' : '学习通',
      callName: classmate(user.name),
    });
    this.syncAvatar(user);
    this.refreshHead();

    try {
      if (user.platform === 'yuketang') {
        const courses = await yuketang.getOnLessonCourses(user.uid);
        this.setData({
          courses: decorate(courses, 'yuketang'),
          loading: false,
          error: courses ? '' : '获取雨课堂课程失败，请确认登录状态',
          lastRefresh: this.nowText(),
        });
        this.refreshHead();
      } else {
        const courses = await cxCourse.getCourses(user.uid);
        this.setData({
          courses: decorate(courses, 'chaoxing'),
          loading: false,
          error: courses ? '' : '获取课程失败，登录可能已失效',
          lastRefresh: this.nowText(),
        });
        this.refreshHead();
      }
    } catch (e) {
      log.error('加载课程异常', e && e.message);
      this.setData({ loading: false, error: '加载异常：' + (e && e.message ? e.message : e) });
    }
  },

  nowText() {
    const d = new Date();
    const p = (n) => (n < 10 ? '0' + n : '' + n);
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  },

  onTapCourse(e) {
    const index = e.currentTarget.dataset.index;
    const course = this.data.courses[index];
    if (!course) return;

    // 雨课堂：点卡片直接进课堂，进课堂即签到；扫码／位置签到作为备用入口放在课程设置里
    if (this.data.platform === 'yuketang') {
      this.openPpt(course);
      return;
    }

    const url =
      '/pages/actives/actives?courseId=' +
      course.courseId +
      '&classId=' +
      course.classId +
      '&cpi=' +
      encodeURIComponent(course.cpi || '') +
      '&name=' +
      encodeURIComponent(course.name || '');
    wx.navigateTo({ url: url });
  },

  openPpt(course) {
    if (!course.lessonId) {
      wx.showToast({ title: '这堂课没有 lessonId', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url:
        '/pages/ppt/ppt?lessonId=' +
        course.lessonId +
        '&title=' +
        encodeURIComponent(course.name || '课堂'),
    });
  },

  // 备用签到入口：进课堂已经签到过，这里只在需要扫码或位置签到时用
  onBackupSign(e) {
    const index = e.currentTarget.dataset.index;
    const course = this.data.courses[index];
    if (!course) return;
    wx.showActionSheet({
      itemList: ['扫码签到', '位置签到'],
      success: (res) => {
        if (res.tapIndex === 0) {
          wx.navigateTo({ url: '/pages/rcSign/rcSign?mode=scan' });
          return;
        }
        wx.navigateTo({
          url:
            '/pages/rcSign/rcSign?mode=location&lessonId=' +
            (course.lessonId || '') +
            '&title=' +
            encodeURIComponent(course.name || ''),
        });
      },
    });
  },

  // 单门课的设置：签到位置 + 预存签到照片（对应 Flutter 版 courses/settings.dart）
  onCourseSettings(e) {
    const index = e.currentTarget.dataset.index;
    const course = this.data.courses[index];
    if (!course) return;
    wx.navigateTo({
      url:
        '/pages/courseSettings/courseSettings?courseId=' +
        encodeURIComponent(course.courseId || '') +
        '&courseName=' +
        encodeURIComponent(course.name || ''),
    });
  },

  goBack() {
    if (this.data.canBack) {
      wx.navigateBack();
      return;
    }
    const stage = this.data.guest ? 'server' : 'accounts';
    wx.navigateTo({ url: '/pages/index/index?stage=' + stage });
  },

  // 游客点「去登录」
  goLogin() {
    wx.navigateTo({ url: '/pages/index/index?stage=server' });
  },

  goTerms() {
    wx.navigateTo({ url: '/pages/terms/terms' });
  },

  goSettings() {
    wx.navigateTo({ url: '/pages/settings/settings' });
  },
});
