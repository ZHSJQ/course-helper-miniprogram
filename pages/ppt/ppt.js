// 雨课堂 PPT 课堂：WebSocket 实时同步幻灯片 + 题目作答 + AI 延时自动答题。
// 对应原工程 lib/pages/presentation/{connect,timeline,ppt_view,presentation}.dart。

const store = require('../../utils/store');
const settings = require('../../utils/settings');
const log = require('../../utils/log');
const rc = require('../../api/yuketang');
const ai = require('../../api/ai');

const PROBLEM_LABELS = {
  1: '单选题',
  2: '多选题',
  3: '投票题',
  4: '填空题',
  5: '主观题',
  6: '判断题',
};

Page({
  data: {
    lessonId: '',
    presentationId: '',
    title: '',
    connected: false,
    connecting: false,
    statusText: '未连接',
    joinNote: '',

    slides: [],
    loadingPresentation: false,
    saveNote: '',
    currentIndex: 0,
    slideImage: '',
    totalCount: 0,
    finished: false,

    problems: [],
    events: [],
    countdown: 0,
    aiEnabled: false,
    logs: [],
  },

  socket: null,
  autoTimer: null,
  countdownTimer: null,
  aiAnswered: {},

  onLoad(query) {
    this.setData({
      lessonId: query.lessonId || '',
      presentationId: query.presentationId || '',
      title: decodeURIComponent(query.title || '课堂'),
      aiEnabled: !!settings.get('enableAiAnswer'),
    });
    wx.setNavigationBarTitle({ title: this.data.title });

    // 有 presentationId 先直接拉一版幻灯片，再连 WS
    if (this.data.presentationId) {
      this.loadPresentation(this.data.presentationId);
    }
    this.enterLesson();
  },

  // 进课堂要先拿到本堂课的凭证（bearer），它由「加入课堂」接口下发，
  // 而不是登录接口下发；所以未加入过本堂课的时候先加入一次。
  // 本项目的规则是进入即签到：加入课堂的同时完成本堂课签到。
  async enterLesson() {
    const uid = store.getCurrentSession();
    if (!uid) {
      this.setData({ statusText: '未登录雨课堂', joinNote: '' });
      return;
    }

    const cached = rc.token(uid);
    // 判据与原版一致：课堂端认的是 lessonToken，且必须属于本堂课
    if (
      cached.lessonToken &&
      String(cached.lessonId || '') === String(this.data.lessonId || '')
    ) {
      this.setData({ joinNote: '进入课堂即签到，本堂课已签到。' });
      this.connect();
      return;
    }

    this.setData({ statusText: '正在进入课堂…', joinNote: '进入课堂即签到，正在为本堂课签到…' });
    const res = await rc.checkIn(uid, this.data.lessonId, { joinIfNotIn: true });
    if (res.code !== 0) {
      this.setData({
        statusText: '未能进入课堂',
        joinNote: '进入课堂即签到，本堂课签到未成功。',
      });
      this.addLog('签到失败：code=' + res.code + ' ' + (res.message || '未知原因'));
      const needQr = res.code === 50070 || res.code === 50700;
      wx.showModal({
        title: needQr ? '请先扫描动态二维码' : '签到未成功',
        content:
          (needQr ? '本堂课要求扫描老师投屏的动态二维码，请返回课程页点「换种方式签到 → 扫码签到」。' : (res.message || '未知原因')) +
          (needQr ? '' : '\n\n进入课堂即签到，签到成功后才能进入课堂。若老师尚未开启签到，可稍后点「重新连接」；如需扫码或位置签到，返回课程页点这门课右下角的「换种方式签到」。'),
        showCancel: false,
      });
      return;
    }

    if (!rc.token(uid).lessonToken) {
      this.setData({ statusText: '课堂凭证缺失', joinNote: '进入课堂即签到，已签到，但未取到课堂令牌。' });
      this.addLog('签到成功，但接口未返回 lessonToken');
      return;
    }

    this.setData({ joinNote: '进入课堂即签到，已为本堂课完成签到。' });
    this.addLog('已进入课堂并完成签到');
    this.connect();
  },

  onUnload() {
    this.pageUnloaded = true;
    this.autoTimer && clearTimeout(this.autoTimer);
    this.countdownTimer && clearInterval(this.countdownTimer);
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      // 原版 dispose 发的是 leavelesson + lessonid
      try {
        socket.send({
          data: JSON.stringify({ op: 'leavelesson', lessonid: this.data.lessonId }),
        });
      } catch (e) {
        // ignore
      }
      try {
        socket.close();
      } catch (e) {
        // ignore
      }
    }
  },

  addLog(text) {
    const logs = this.data.logs.slice(-60);
    logs.push(this.timeString() + ' ' + text);
    this.setData({ logs: logs });
  },

  timeString() {
    const d = new Date();
    const p = (x) => (x < 10 ? '0' + x : '' + x);
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  },

  // ---------------------------------------------------------- WebSocket

  connect(useBearerPrefix) {
    const token = rc.token(store.getCurrentSession());
    if (!token || !token.lessonToken) {
      this.setData({ statusText: '未取得课堂令牌' });
      return;
    }
    // 已经在连或在连成的连接上，别重复开
    if (this.connectingSocket || this.data.connected) return;

    if (this.socket) {
      const old = this.socket;
      this.socket = null;
      try {
        old.close();
      } catch (e) {
        // ignore
      }
    }

    // 原版用 RCCourseApi.lessonToken 作为 hello.auth，不是签到响应头里的 bearer
    const raw = token.lessonToken;
    const auth = useBearerPrefix && raw.indexOf('Bearer ') !== 0 ? 'Bearer ' + raw : raw;
    this.authWithPrefix = !!useBearerPrefix;
    this.addLog(
      '课堂令牌 ' + raw.slice(0, 6) + '…（长度 ' + raw.length + '），课堂 ' + (token.lessonId || '无')
    );

    this.setData({ connecting: true, statusText: '正在连接课堂…' });
    this.connectingSocket = true;

    const socket = wx.connectSocket({ url: rc.wsUrl() });
    this.socket = socket;

    socket.onOpen(() => {
      this.connectingSocket = false;
      this.reconnectTimes = 0;
      this.setData({ connected: true, connecting: false, statusText: '已连接' });
      this.addLog('WebSocket 已连接');
      // 小程序没有 readyState，onOpen 后直接发；失败靠 fail 回调重试
      setTimeout(() => this.sendHello(socket, auth, 0), 50);
    });

    socket.onMessage((res) => {
      let msg;
      try {
        msg = JSON.parse(res.data);
      } catch (e) {
        return;
      }
      this.handleMessage(msg);
    });

    socket.onError(() => {
      this.connectingSocket = false;
      this.addLog('WebSocket 连接异常');
    });

    socket.onClose(() => {
      // 只处理当前连接；被换掉的旧连接回调一律忽略，避免自己踢自己形成重连死循环
      if (this.socket !== socket) return;
      this.socket = null;
      this.connectingSocket = false;
      if (this.pageUnloaded) return;
      this.setData({ connected: false, connecting: false, statusText: '连接已断开' });
      this.addLog('WebSocket 已断开');
      this.scheduleReconnect();
    });
  },

  // 断线自动重连（原版靠前台服务保活，小程序只能自己重连）
  scheduleReconnect() {
    const times = (this.reconnectTimes || 0) + 1;
    if (times > 3) {
      this.addLog('重连 3 次未成功，请点「重新连接」');
      return;
    }
    this.reconnectTimes = times;
    this.setData({ statusText: '连接已断开，正在重连…' });
    setTimeout(() => {
      if (this.pageUnloaded) return;
      this.enterLesson();
    }, 800 * times);
  },

  sendHello(socket, auth, attempt) {
    const tries = attempt || 0;
    socket.send({
      data: JSON.stringify({
        op: 'hello',
        userid: store.getCurrentSession(),
        role: 'student',
        auth: auth,
        lessonid: this.data.lessonId,
      }),
      fail: () => {
        if (tries >= 3) {
          this.addLog('hello 发送失败');
          return;
        }
        setTimeout(() => this.sendHello(socket, auth, tries + 1), 300);
      },
    });
  },

  async handleMessage(msg) {
    const op = msg.op;
    this.addLog('收到 ' + (op || '未知') + ' 消息');

    if (op === 'hello') {
      if (msg.message === 'lesson finished') {
        this.setData({ finished: true, statusText: '课堂已结束' });
        return;
      }
      if (msg.message === 'authorize failed') {
        this.setData({ statusText: '课堂端未通过鉴权' });
        this.addLog('课堂端未通过鉴权（authorize failed）');
        if (!this.authWithPrefix) {
          this.addLog('改用 Bearer 前缀再试一次');
          this.setData({ connected: false });
          this.forceClose();
          setTimeout(() => this.connect(true), 200);
        }
        return;
      }
      // 雨课堂不同版本把这三个字段放在顶层或 data 下，两处都取
      const body = msg.data && typeof msg.data === 'object' ? msg.data : {};
      const timeline = msg.timeline || body.timeline || [];
      let presId = msg.presentation || body.presentation || (msg.lesson && msg.lesson.presentation);
      let slideIndex = msg.slideindex || body.slideindex;
      for (let i = timeline.length - 1; i >= 0; i -= 1) {
        const event = timeline[i];
        if (event.type === 'slide' && event.pres) {
          presId = event.pres;
          slideIndex = event.si;
          break;
        }
      }
      if (presId) {
        await this.loadPresentation(presId);
      } else {
        this.addLog('hello 未带课件编号，字段：' + Object.keys(msg).join(','));
        this.addLog('hello 内容：' + JSON.stringify(msg).slice(0, 600));
      }
      if (slideIndex) this.toSlide(slideIndex);
      this.addTimeline(timeline);
      return;
    }

    if (op === 'showpresentation') {
      if (msg.presentation && msg.presentation !== this.data.presentationId) {
        await this.loadPresentation(msg.presentation);
      }
      if (msg.slideindex) this.toSlide(msg.slideindex);
      this.addTimeline(msg.timeline || []);
      return;
    }

    if (op === 'slide' || op === 'slidenav') {
      const index = op === 'slide' ? msg.slideindex : msg.slide && msg.slide.si;
      if (index) this.toSlide(index);
      return;
    }

    if (op === 'unlockproblem') {
      const problem = msg.problem || {};
      const limit = Number(problem.limit) || 0;
      const problemId = problem.prob !== undefined ? String(problem.prob) : '';
      this.revealProblem(problemId);
      if (limit > 0) {
        this.setData({ countdown: limit });
        this.startCountdown(limit);
        this.startAutoAnswer(limit, problemId);
      } else {
        this.startAutoAnswer(0, problemId);
      }
      return;
    }

    if (op === 'extendtime') {
      const extend = Number(msg.problem && msg.problem.extend) || 0;
      if (extend > 0) {
        this.setData({ countdown: this.data.countdown + extend });
      }
      return;
    }

    if (op === 'lessonfinished') {
      this.setData({ finished: true, statusText: '课堂已结束' });
      return;
    }

    if (op === 'notification') {
      const list = msg.notifications || [];
      list.forEach((n) => {
        this.addEvent('通知', n.content || '', n.code || '');
        // 老师发起位置签到时自动提交（对齐原版 _handleNotification）
        if (n.code === 'location_checkin_need_sign') this.autoLocationSignIn();
      });
      return;
    }

    if (op === 'callpaused' && msg.event && msg.event.code === 'RANDOM_PICK') {
      const name = msg.event.title || '';
      this.addEvent('随机点名', name, 'RANDOM_PICK');
      wx.vibrateLong();
      wx.showModal({ title: '随机点名', content: '你被选中了：' + (name || '未知'), showCancel: false });
    }
  },

  addTimeline(timeline) {
    timeline.forEach((event) => {
      if (event.type === 'slide') return;
      const label = event.type === 'problem' ? '发布题目' : event.type || '事件';
      this.addEvent(label, event.title || '', event.code || '');
    });
  },

  addEvent(type, title, code) {
    const events = this.data.events.slice(-40);
    events.push({ type: type, title: title || '（无标题）', code: code, time: this.timeString() });
    this.setData({ events: events });
  },

  startCountdown(seconds) {
    this.countdownTimer && clearInterval(this.countdownTimer);
    this.countdownTimer = setInterval(() => {
      const left = this.data.countdown - 1;
      if (left <= 0) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this.setData({ countdown: 0 });
      } else {
        this.setData({ countdown: left });
      }
    }, 1000);
  },

  // ---------------------------------------------------------- 幻灯片

  async loadPresentation(presentationId) {
    const data = await rc.getPresentation(store.getCurrentSession(), presentationId);
    if (!data) {
      this.addLog('加载幻灯片失败');
      return;
    }
    const slides = (data.slides || []).map((slide) => ({
      index: slide.index,
      cover: slide.coverAlt || slide.cover || '',
      thumbnail: slide.thumbnail || slide.cover || '',
      problem: slide.problem
        ? {
            problemId: String(slide.problem.problemId || ''),
            problemType: Number(slide.problem.problemType) || 0,
            body: slide.problem.body || '',
            options: (slide.problem.options || []).map((o) => ({
              key: o.key,
              value: o.value,
              on: false,
            })),
            blanks: (slide.problem.blanks || []).map(() => ''),
            answered: false,
          }
        : null,
    }));

    this.setData({
      presentationId: presentationId,
      title: data.title || this.data.title,
      slides: slides,
      totalCount: slides.length,
      currentIndex: Math.min(this.data.currentIndex, Math.max(slides.length - 1, 0)),
    });
    this.addLog('已加载 ' + slides.length + ' 页幻灯片');
    this.syncSlideImage();
  },

  async reloadPresentation() {
    if (this.data.loadingPresentation) return;
    const presId = this.data.presentationId;
    if (!presId) {
      this.addLog('还没有课件编号，等老师开始放映后再刷新');
      return;
    }
    this.setData({ loadingPresentation: true });
    await this.loadPresentation(presId);
    this.setData({ loadingPresentation: false });
  },

  syncSlideImage() {
    const slide = this.data.slides[this.data.currentIndex];
    this.setData({ slideImage: slide ? slide.cover : '' });
  },

  toSlide(index) {
    const target = Number(index) - 1;
    if (target < 0 || target >= this.data.slides.length) return;
    this.setData({ currentIndex: target });
    this.syncSlideImage();
    // 幻灯片自带题目时自动展开
    const slide = this.data.slides[target];
    if (slide && slide.problem && !this.hasProblem(slide.problem.problemId)) {
      const problems = this.data.problems.slice();
      problems.push(Object.assign({}, slide.problem, { index: problems.length + 1 }));
      this.setData({ problems: problems });
    }
  },

  // 全屏看图：交给系统图片预览，可缩放、左右滑（对应原版 _buildFullScreenPPT）
  openFullscreen() {
    const urls = this.data.slides.map((s) => s.cover).filter((u) => !!u);
    if (urls.length === 0) {
      wx.showToast({ title: '还没有课件画面', icon: 'none' });
      return;
    }
    wx.previewImage({ urls: urls, current: this.data.slideImage || urls[0] });
  },

  // 保存本页（对应原版 _saveSlide）
  saveCurrentSlide() {
    if (!this.data.slideImage) {
      wx.showToast({ title: '还没有课件画面', icon: 'none' });
      return;
    }
    this.saveImages([this.data.slideImage]);
  },

  // 保存全部（对应原版 _saveAllSlides）
  saveAllSlides() {
    const urls = this.data.slides.map((s) => s.cover).filter((u) => !!u);
    if (urls.length === 0) {
      wx.showToast({ title: '还没有课件画面', icon: 'none' });
      return;
    }
    this.saveImages(urls);
  },

  async saveImages(urls) {
    let ok = 0;
    for (let i = 0; i < urls.length; i += 1) {
      const step = i + 1;
      // 原版有 x/y 进度条，这里用 loading 文案 + 页内提示同步显示
      wx.showLoading({ title: '保存 ' + step + '/' + urls.length, mask: true });
      this.setData({ saveNote: '正在保存 ' + step + ' / ' + urls.length });
      try {
        const path = await this.downloadImage(urls[i]);
        await this.saveToAlbum(path);
        ok += 1;
      } catch (e) {
        // 单张失败不影响后面的
      }
    }
    wx.hideLoading();
    this.setData({ saveNote: '已保存 ' + ok + ' / ' + urls.length + ' 页' });
    wx.showToast({ title: '已保存 ' + ok + '/' + urls.length + ' 页', icon: 'none' });
  },

  downloadImage(url) {
    return new Promise((resolve, reject) => {
      wx.downloadFile({
        url: url,
        success: (res) => {
          if (res.statusCode === 200) resolve(res.tempFilePath);
          else reject(new Error('下载失败 ' + res.statusCode));
        },
        fail: reject,
      });
    });
  },

  saveToAlbum(filePath) {
    return new Promise((resolve, reject) => {
      wx.saveImageToPhotosAlbum({ filePath: filePath, success: resolve, fail: reject });
    });
  },

  prevSlide() {
    if (this.data.currentIndex > 0) {
      this.setData({ currentIndex: this.data.currentIndex - 1 });
      this.syncSlideImage();
    }
  },

  nextSlide() {
    if (this.data.currentIndex < this.data.slides.length - 1) {
      this.setData({ currentIndex: this.data.currentIndex + 1 });
      this.syncSlideImage();
    }
  },

  previewSlide(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.setData({ currentIndex: index });
    this.syncSlideImage();
  },

  // ---------------------------------------------------------- 题目

  hasProblem(problemId) {
    return this.data.problems.some((p) => p.problemId === problemId);
  },

  revealProblem(problemId) {
    if (!problemId) {
      // WS 只给了时间，题目可能在当前页
      const slide = this.data.slides[this.data.currentIndex];
      if (slide && slide.problem) {
        this.startAutoAnswer(0, slide.problem.problemId);
      }
      return;
    }

    if (!this.hasProblem(problemId)) {
      // 从当前或相邻幻灯片里找
      const found = this.data.slides.find((s) => s.problem && s.problem.problemId === problemId);
      if (found) {
        const problems = this.data.problems.slice();
        problems.push(Object.assign({}, found.problem, { index: problems.length + 1 }));
        this.setData({ problems: problems });
      } else {
        this.addLog('未找到题目 ' + problemId);
      }
    }
  },

  // AI 延时答题：delay 表示"剩余多少秒时提交"
  // 位置签到：原版对「同在这堂课」的所有账号都签，这里照做
  async autoLocationSignIn() {
    const currentUid = store.getCurrentSession();
    const accounts = store.getAccounts().filter((a) => a.platform === 'yuketang');
    const targets = [];
    for (let i = 0; i < accounts.length; i += 1) {
      const acc = accounts[i];
      if (acc.uid === currentUid) {
        targets.push(acc.uid);
        continue;
      }
      const list = await rc.getOnLessonCourses(acc.uid);
      const inThisLesson = (list || []).some(
        (c) => String(c.lessonId) === String(this.data.lessonId)
      );
      if (inThisLesson) targets.push(acc.uid);
    }

    if (targets.length === 0) {
      this.addLog('位置签到：没有账号在这堂课里');
      return;
    }

    let signed = 0;
    let needSign = 0;
    for (let i = 0; i < targets.length; i += 1) {
      const uid = targets[i];
      const data = await rc.getLocationEligibility(uid);
      if (!data) {
        this.addLog('位置签到：账号 ' + uid + ' 未取到签到信息');
        continue;
      }
      if (!data.needLocationSignIn) {
        signed += 1;
        continue;
      }
      needSign += 1;
      const session = data.session || {};
      const lat = Number(session.centerLat);
      const lng = Number(session.centerLng);
      if (!lat || !lng) {
        this.addLog('位置签到：账号 ' + uid + ' 未拿到圆心，需手动选点');
        continue;
      }
      const point = this.offsetPoint(lat, lng, Number(session.radiusM) || 50);
      const res = await rc.submitLocation(
        uid,
        this.data.lessonId,
        point.lat,
        point.lng,
        session.locationName || '中心点附近'
      );
      if (res && res.code === 0) signed += 1;
      else this.addLog('位置签到：账号 ' + uid + ' 失败 ' + ((res && res.message) || ''));
    }

    const text = signed + '/' + targets.length;
    this.addLog('位置签到完成：' + text + (needSign ? '' : '（本堂课此前已签）'));
    this.addEvent('位置签到', '已签 ' + text, 'location_checkin');
  },

  offsetPoint(lat, lng, radiusM) {
    if (!settings.get('locationJitter')) return { lat: lat, lng: lng };
    const ratio = Number(settings.get('locationJitterRatio')) || 0.6;
    const distance = radiusM * ratio * Math.sqrt(Math.random());
    const angle = Math.random() * Math.PI * 2;
    const dLat = (distance * Math.sin(angle)) / 111320;
    const dLng = (distance * Math.cos(angle)) / (111320 * Math.cos((lat * Math.PI) / 180));
    return { lat: lat + dLat, lng: lng + dLng };
  },

  startAutoAnswer(totalSeconds, problemId) {
    if (!settings.get('enableAiAnswer')) return;
    this.autoTimer && clearTimeout(this.autoTimer);

    const delay = Number(settings.get('aiDelaySeconds')) || 0;
    let waitSeconds = 0;
    if (delay > 0) {
      let targetRemain = delay;
      if (targetRemain >= totalSeconds) {
        targetRemain = totalSeconds > 5 ? 5 : totalSeconds;
      }
      waitSeconds = totalSeconds - targetRemain;
      if (waitSeconds < 0) waitSeconds = 0;
    }

    const run = () => this.autoAnswer(problemId);
    if (waitSeconds === 0) run();
    else {
      this.addLog('AI 将在 ' + waitSeconds + ' 秒后作答');
      this.autoTimer = setTimeout(run, waitSeconds * 1000);
    }
  },

  async autoAnswer(problemId) {
    if (!settings.get('enableAiAnswer')) return;
    let problem = null;
    if (problemId) problem = this.data.problems.find((p) => p.problemId === problemId) || null;
    if (!problem) problem = this.data.problems[this.data.problems.length - 1] || null;
    if (!problem) return;
    if (this.aiAnswered[problem.problemId]) return;
    this.aiAnswered[problem.problemId] = true;

    this.addLog('AI 开始答题：' + (problem.body || '').slice(0, 30));

    let answers = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      answers = await ai.ask(
        {
          body: problem.body,
          problemType: problem.problemType,
          options: problem.options,
        },
        { imageUrl: settings.get('aiForceImage') ? this.data.slideImage : '' }
      );
      if (answers && answers.length) break;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 2000));
    }

    if (!answers || !answers.length) {
      delete this.aiAnswered[problem.problemId];
      this.addLog('AI 未返回答案，已跳过');
      return;
    }

    this.addLog('AI 答案：' + answers.join(' '));
    await this.submitAnswer(problem, answers);
  },

  // ---------------------------------------------------------- 手动作答

  onOptionTap(e) {
    const pi = e.currentTarget.dataset.pi;
    const oi = e.currentTarget.dataset.oi;
    const problems = this.data.problems.slice();
    const problem = Object.assign({}, problems[pi]);
    const multi = problem.problemType === 2;
    problem.options = problem.options.map((o, i) => {
      if (multi) return i === oi ? Object.assign({}, o, { on: !o.on }) : Object.assign({}, o);
      return Object.assign({}, o, { on: i === oi });
    });
    problems[pi] = problem;
    this.setData({ problems: problems });
  },

  onBlankInput(e) {
    const pi = e.currentTarget.dataset.pi;
    const bi = e.currentTarget.dataset.bi;
    const problems = this.data.problems.slice();
    const problem = Object.assign({}, problems[pi]);
    problem.blanks = problem.blanks.map((v, i) => (i === bi ? e.detail.value : v));
    problems[pi] = problem;
    this.setData({ problems: problems });
  },

  onSubjectiveInput(e) {
    const pi = e.currentTarget.dataset.pi;
    const problems = this.data.problems.slice();
    problems[pi] = Object.assign({}, problems[pi], { text: e.detail.value });
    this.setData({ problems: problems });
  },

  async submitProblem(e) {
    const pi = Number(e.currentTarget.dataset.pi);
    const problem = this.data.problems[pi];
    if (!problem) return;

    let answers = null;
    if (problem.problemType === 4) {
      answers = (problem.blanks || []).map((v) => String(v || '').trim());
      if (answers.every((v) => !v)) {
        wx.showToast({ title: '请填写答案', icon: 'none' });
        return;
      }
    } else if (problem.problemType === 5) {
      const text = String(problem.text || '').trim();
      if (!text) {
        wx.showToast({ title: '请输入作答内容', icon: 'none' });
        return;
      }
      answers = [text];
    } else {
      answers = problem.options.filter((o) => o.on).map((o) => o.key);
      if (!answers.length) {
        wx.showToast({ title: '请选择答案', icon: 'none' });
        return;
      }
    }

    await this.submitAnswer(problem, answers);
  },

  async submitAnswer(problem, answers) {
    const isMulti = problem.problemType === 2;
    const resultPayload = isMulti ? answers.slice() : answers.slice(0, isMulti ? answers.length : 1);
    const res = await rc.answerProblem(store.getCurrentSession(), problem.problemId, problem.problemType, {
      options: problem.problemType === 5 ? undefined : resultPayload,
      content: problem.problemType === 5 ? answers[0] : '',
      time: Date.now(),
    });

    const ok = !!(res && res.code === 0);
    if (ok) {
      const problems = this.data.problems.map((p) =>
        p.problemId === problem.problemId ? Object.assign({}, p, { answered: true }) : p
      );
      this.setData({ problems: problems });
      this.addLog('提交成功：' + problem.problemId);
      wx.showToast({ title: '提交成功' });
    } else {
      this.addLog('提交失败：' + ((res && res.message) || '未知错误'));
      wx.showToast({ title: (res && res.message) || '提交失败', icon: 'none' });
    }
    return ok;
  },

  reconnect() {
    this.reconnectTimes = 0;
    this.pageUnloaded = false;
    this.setData({ connected: false, connecting: false });
    this.forceClose();
    this.enterLesson();
  },

  forceClose() {
    this.connectingSocket = false;
    const old = this.socket;
    this.socket = null;
    if (old) {
      try {
        old.close();
      } catch (e) {
        // ignore
      }
    }
  },

  copyLogs() {
    wx.setClipboardData({ data: this.data.logs.join('\n'), success: () => wx.showToast({ title: '日志已复制' }) });
  },
});
