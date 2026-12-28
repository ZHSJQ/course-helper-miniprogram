// 随堂练习：从活动页解析题目、自动填充正确答案、多账号提交。
// 对应原工程 lib/pages/actives/quiz.dart 与 lib/api/quiz.dart。

const store = require('../../utils/store');
const settings = require('../../utils/settings');
const http = require('../../utils/http');
const K = require('../../utils/const');
const log = require('../../utils/log');
const quizApi = require('../../api/chaoxing-quiz');

function plain(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

Page({
  data: {
    activeId: '',
    courseId: '',
    classId: '',
    activeName: '',
    loading: true,
    submitting: false,
    error: '',
    tip: '',
    questions: [],
    accounts: [],
    results: [],
  },

  rawList: [],
  activeData: null,

  onLoad(query) {
    this.options = query || {};
    this.setData({
      activeId: query.activeId || '',
      courseId: query.courseId || '',
      classId: query.classId || '',
      activeName: decodeURIComponent(query.name || '随堂练习'),
    });
    wx.setNavigationBarTitle({ title: this.data.activeName });

    const accounts = store
      .getAccounts()
      .filter((a) => a.platform === 'chaoxing')
      .map((a) => ({ uid: a.uid, name: a.name, selected: a.uid === store.getCurrentSession() }));
    this.setData({ accounts: accounts });

    this.load();
  },

  async load() {
    const uid = store.getCurrentSession();
    const url = decodeURIComponent(this.options.url || '');
    this.setData({ loading: true, error: '', tip: '' });

    const target = url || this.buildFallbackUrl();
    if (!target) {
      this.setData({ loading: false, error: '缺少练习页面地址' });
      return;
    }

    const res = await http.request({
      url: target,
      headers: K.chaoxingHeaders(store.getUniqueId()),
      userId: uid,
      raw: true,
      timeout: 20000,
    });

    if (!res.ok || !res.raw) {
      this.setData({ loading: false, error: '获取练习页面失败：' + (res.error || res.statusCode) });
      return;
    }

    this.parseHtml(String(res.raw));
  },

  buildFallbackUrl() {
    if (!this.data.activeId) return '';
    return (
      'https://mobilelearn.chaoxing.com/pptTestPaperStu/toTestPaperStudent?classId=' +
      this.data.classId +
      '&activePrimaryId=' +
      this.data.activeId +
      '&activeId=' +
      this.data.activeId
    );
  },

  parseHtml(html) {
    try {
      const listMatch = html.match(/(?:questionList|quizList)\s*=\s*(\[[\s\S]*?\]);/);
      const activeMatch = html.match(/active\s*=\s*(\{[\s\S]*?\});/);
      if (!listMatch || !activeMatch) {
        this.setData({ loading: false, error: '解析练习数据失败，可能是题目已结束' });
        return;
      }

      const rawList = JSON.parse(listMatch[1]);
      const activeData = JSON.parse(activeMatch[1]);
      this.rawList = rawList;
      this.activeData = activeData;

      const answered = rawList.some((q) => q.studentAnswer !== null && q.studentAnswer !== undefined);

      const questions = rawList.map((q, index) => {
        const type = Number(q.type);
        const answers = q.answer || [];
        const blankCount = type === 2 || type === 9 || type === 10 ? answers.length : 0;
        const model = {
          qi: index,
          index: index + 1,
          type: type,
          typeLabel: this.typeLabel(type),
          content: plain(q.content || q.title || ''),
          score: q.score || '',
          options: answers.map((opt) => ({
            name: opt.name,
            label: plain(opt.content || opt.name),
            on: false,
          })),
          blanks: [],
          text: '',
        };
        for (let i = 0; i < blankCount; i += 1) model.blanks.push({ value: '' });
        return model;
      });

      this.setData({ questions: questions, loading: false, tip: answered ? '当前账号已提交过，可切换其它账号提交' : '' });

      if (settings.get('quizAutoFill')) {
        this.autoFill();
      }
      if (answered) {
        // 已作答账号默认不勾选
        const currentUid = store.getCurrentSession();
        const accounts = this.data.accounts.map((a) =>
          Object.assign({}, a, { selected: a.uid !== currentUid })
        );
        this.setData({ accounts: accounts });
      }
    } catch (e) {
      log.error('解析练习失败', e && e.message);
      this.setData({ loading: false, error: '解析练习数据异常：' + (e && e.message ? e.message : e) });
    }
  },

  typeLabel(type) {
    if (type === 0) return '单选题';
    if (type === 1) return '多选题';
    if (type === 2 || type === 9 || type === 10) return '填空题';
    if (type === 3 || type === 16) return '判断题';
    if (type === 4 || type === 5 || type === 6 || type === 7 || type === 18) return '主观题';
    return '题目';
  },

  // 用接口返回的正确答案填充（原工程的默认行为）
  autoFill() {
    const questions = this.data.questions.map((q) => {
      const raw = this.rawList[q.qi];
      const answers = raw.answer || [];
      const copy = Object.assign({}, q);

      if (q.type === 0 || q.type === 3 || q.type === 16) {
        const correct = answers.find((a) => a.isanswer === true) || answers[0];
        if (correct) {
          const name = correct.name;
          copy.options = q.options.map((o) => Object.assign({}, o, { on: o.name === name }));
        }
      } else if (q.type === 1) {
        const names = answers.filter((a) => a.isanswer === true).map((a) => a.name);
        copy.options = q.options.map((o) => Object.assign({}, o, { on: names.indexOf(o.name) >= 0 }));
      } else if (q.blanks.length) {
        copy.blanks = q.blanks.map((b, i) => {
          const item = answers[i];
          const text = item ? plain(item.content || item.answer || '') : '';
          return { value: String(text).split(';')[0].trim() };
        });
      } else if (q.type === 4 || q.type === 5 || q.type === 6 || q.type === 7 || q.type === 18) {
        const item = answers[0];
        const text = item ? plain(item.answer || item.content || '') : '';
        copy.text = String(text).split(';')[0].trim();
      }
      return copy;
    });

    this.setData({ questions: questions });
  },

  // ---------------------------------------------------------- 交互

  onChoose(e) {
    const qi = e.currentTarget.dataset.qi;
    const oi = e.currentTarget.dataset.oi;
    const questions = this.data.questions.slice();
    const q = Object.assign({}, questions[qi]);
    const multi = q.type === 1;
    q.options = q.options.map((o, i) => {
      if (multi) return i === oi ? Object.assign({}, o, { on: !o.on }) : Object.assign({}, o);
      return Object.assign({}, o, { on: i === oi });
    });
    questions[qi] = q;
    this.setData({ questions: questions });
  },

  onBlankInput(e) {
    const qi = e.currentTarget.dataset.qi;
    const bi = e.currentTarget.dataset.bi;
    const questions = this.data.questions.slice();
    const q = Object.assign({}, questions[qi]);
    q.blanks = q.blanks.map((b, i) => (i === bi ? { value: e.detail.value } : Object.assign({}, b)));
    questions[qi] = q;
    this.setData({ questions: questions });
  },

  onTextInput(e) {
    const qi = e.currentTarget.dataset.qi;
    const questions = this.data.questions.slice();
    questions[qi] = Object.assign({}, questions[qi], { text: e.detail.value });
    this.setData({ questions: questions });
  },

  toggleAccount(e) {
    const index = e.currentTarget.dataset.index;
    const accounts = this.data.accounts.slice();
    accounts[index] = Object.assign({}, accounts[index], { selected: !accounts[index].selected });
    this.setData({ accounts: accounts });
  },

  // ---------------------------------------------------------- 提交

  buildSubmitData() {
    const list = this.rawList.map((raw, index) => {
      const q = this.data.questions[index];
      const item = Object.assign({}, raw);
      const person = Object.assign({}, raw.personAnswer || {});
      const type = Number(raw.type);

      if (type === 0 || type === 1 || type === 3 || type === 16) {
        person.myoption = q.options.filter((o) => o.on).map((o) => o.name).join('');
        item.personAnswer = person;
      } else if (type === 2 || type === 9 || type === 10) {
        person.blankAnswer = q.blanks.map((b) => ({ content: b.value || '' }));
        item.personAnswer = person;
      } else {
        if (person.recs === undefined) person.recs = [];
        if (person.imgs === undefined) person.imgs = [];
        person.content = q.text || '';
        item.personAnswer = person;
      }
      return item;
    });
    return list;
  },

  async submit() {
    const selected = this.data.accounts.filter((a) => a.selected);
    if (!selected.length) {
      wx.showToast({ title: '请选择提交账号', icon: 'none' });
      return;
    }

    this.setData({ submitting: true, results: [] });

    const status = await quizApi.checkQuizStatus(this.data.classId, this.data.activeId, store.getCurrentSession());
    if (status === false) {
      this.setData({ submitting: false });
      wx.showModal({ title: '活动已结束', content: '老师已关闭这次练习', showCancel: false });
      return;
    }

    const payload = JSON.stringify(this.buildSubmitData());
    const results = [];
    for (let i = 0; i < selected.length; i += 1) {
      const account = selected[i];
      const res = await quizApi.submitQuizAnswer(
        this.data.classId,
        this.data.courseId,
        this.data.activeId,
        payload,
        account.uid
      );
      const ok = !!(res && res.result === 1);
      results.push({
        name: account.name,
        ok: ok,
        message: ok ? '提交成功' : (res && (res.errorMsg || res.msg)) || '提交失败',
      });
    }

    this.setData({ submitting: false, results: results });
    const okCount = results.filter((r) => r.ok).length;
    wx.showModal({
      title: okCount === results.length ? '全部提交成功' : '部分失败',
      content: '成功 ' + okCount + '/' + results.length + '\n' + results.map((r) => r.name + '：' + r.message).join('\n'),
      showCancel: false,
    });
  },

  fillAll() {
    this.autoFill();
    wx.showToast({ title: '已按标准答案填充', icon: 'success' });
  },
});
