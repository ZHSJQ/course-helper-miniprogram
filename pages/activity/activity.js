// 通用活动页：选人 / 主题讨论 / 评分 / 投票 / 问卷。
// 对应原工程 lib/pages/actives/{pick,topic_discuss,evaluate,vote,questionnaire}.dart。

const store = require('../../utils/store');
const log = require('../../utils/log');
const activityApi = require('../../api/chaoxing-activity');
const activeApi = require('../../api/chaoxing-active');
const quizApi = require('../../api/chaoxing-quiz');

// 简单去 HTML 标签，用于展示题干与选项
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
    type: '',
    typeLabel: '',
    extras: {},
    activeId: '',
    courseId: '',
    classId: '',
    activeName: '',

    loading: true,
    submitting: false,
    error: '',

    accounts: [],
    results: [],

    // 选人
    pickList: [],
    pickCount: 0,
    pickedNames: '',

    // 主题讨论
    topicUuid: '',
    topicTitle: '',
    replies: [],
    replyContent: '',
    anonymous: false,
    canAnonymous: false,

    // 评分
    normList: [],
    scores: [],
    totalScore: '',
    comment: '',

    // 投票
    voteQuestionId: '',
    voteTitle: '',
    voteOptions: [],
    voteSelected: '',

    // 问卷
    questions: [],
    answers: {},
  },

  onLoad(query) {
    const type = query.type || 'pick';
    const labels = {
      pick: '选人',
      topic: '主题讨论',
      evaluate: '评分',
      vote: '投票',
      questionnaire: '问卷',
    };
    let extras = {};
    if (query.extras) {
      try {
        extras = JSON.parse(decodeURIComponent(query.extras));
      } catch (e) {
        extras = {};
      }
    }
    this.setData({
      type: type,
      typeLabel: labels[type] || '活动',
      activeId: query.activeId || '',
      courseId: query.courseId || '',
      classId: query.classId || '',
      activeName: decodeURIComponent(query.name || labels[type] || '活动'),
      extras: extras,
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
    this.setData({ loading: true, error: '' });
    try {
      const uid = store.getCurrentSession();
      if (this.data.type === 'pick') {
        const data = await activityApi.getPickList(this.data.activeId, uid);
        if (!data) throw new Error('获取选人结果失败');
        const list = data.userListChoose || [];
        this.setData({
          pickList: list.map((u) => ({ name: u.name || '未命名', score: u.userScore })),
          pickCount: data.count || list.length,
          pickedNames: list.map((u) => u.name || '未命名').join('、'),
          loading: false,
        });
      } else if (this.data.type === 'topic') {
        const topicId = (this.data.extras || {}).topicId || '';
        const topicRes = await activityApi.getTopic(topicId, uid);
        if (!topicRes || topicRes.result !== 1) throw new Error('获取主题失败');
        const topic = topicRes.data;
        const repliesRes = await activityApi.getReplies(topic.uuid, uid);
        const replies = repliesRes && repliesRes.result === 1 ? repliesRes.data.list || [] : [];
        this.setData({
          topicUuid: topic.uuid || '',
          topicTitle: plain(topic.title || topic.subject || this.data.activeName),
          canAnonymous: !!(topic.userAuth && topic.userAuth.operationAuth && topic.userAuth.operationAuth.canAnonymousAddReply === 1),
          replies: replies.map((r) => ({
            content: plain(r.content || ''),
            author: (r.creator && (r.creator.name || r.creator.nick)) || '匿名',
            time: r.createTime ? this.formatTime(r.createTime) : '',
          })),
          loading: false,
        });
      } else if (this.data.type === 'evaluate') {
        const info = await activeApi.getActiveInfoWeb(this.data.activeId, uid);
        if (!info) throw new Error('获取评分信息失败');
        const normList = (info.normList || []).map((n) => ({
          name: plain(n.name || n.content || '评分项'),
          score: Number(n.score) || 0,
        }));
        this.setData({
          normList: normList,
          scores: normList.map(() => ''),
          loading: false,
        });
      } else if (this.data.type === 'vote') {
        const data = await quizApi.getQuizDetail(this.data.activeId, true, uid);
        if (!data || !data.questionlist || !data.questionlist.length) throw new Error('获取投票数据失败');
        const question = data.questionlist[0];
        const options = (question.answer || []).map((opt) => ({
          name: opt.name,
          label: plain(opt.content) || opt.name,
        }));
        this.setData({
          voteQuestionId: String(question.id),
          voteTitle: plain(question.content || question.title || this.data.activeName),
          voteOptions: options,
          loading: false,
        });
      } else {
        const data = await quizApi.getQuizDetail(this.data.activeId, true, uid);
        if (!data || !data.questionlist) throw new Error('获取问卷数据失败');
        const questions = data.questionlist.map((q, index) => ({
          id: String(q.id),
          index: index + 1,
          type: Number(q.type),
          typeLabel: this.questionTypeLabel(Number(q.type)),
          content: plain(q.content),
          ismust: q.ismust === 1 || q.ismust === true,
          text: '',
          options: (q.answer || []).map((opt) => ({
            name: opt.name,
            label: plain(opt.content) || opt.name,
            on: false,
          })),
        }));
        this.setData({ questions: questions, loading: false });
      }
    } catch (e) {
      log.error('活动加载失败', e && e.message);
      this.setData({ loading: false, error: '加载失败：' + (e && e.message ? e.message : e) });
    }
  },

  questionTypeLabel(type) {
    if (type === 0 || type === 16) return '单选';
    if (type === 1) return '多选';
    if (type === 4) return '简答';
    if (type === 3) return '判断';
    return '题目';
  },

  formatTime(value) {
    const n = Number(value);
    if (!n) return '';
    const d = new Date(n);
    const p = (x) => (x < 10 ? '0' + x : '' + x);
    return d.getMonth() + 1 + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  },

  // ---------------------------------------------------------- 账号

  toggleAccount(e) {
    const index = e.currentTarget.dataset.index;
    const accounts = this.data.accounts.slice();
    accounts[index] = Object.assign({}, accounts[index], { selected: !accounts[index].selected });
    this.setData({ accounts: accounts });
  },

  // ---------------------------------------------------------- 选人

  copyPicked() {
    wx.setClipboardData({ data: this.data.pickedNames || '暂无', success: () => wx.showToast({ title: '已复制' }) });
  },

  refreshPick() {
    this.load();
  },

  // ---------------------------------------------------------- 主题讨论

  onReplyInput(e) {
    this.setData({ replyContent: e.detail.value });
  },

  toggleAnonymous() {
    if (!this.data.canAnonymous) {
      wx.showToast({ title: '当前话题不允许匿名', icon: 'none' });
      return;
    }
    this.setData({ anonymous: !this.data.anonymous });
  },

  async submitTopic() {
    const content = String(this.data.replyContent || '').trim();
    if (!content) {
      wx.showToast({ title: '请输入回复内容', icon: 'none' });
      return;
    }
    if (content.length < 10) {
      wx.showToast({ title: '该话题要求至少 10 个字', icon: 'none' });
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
      const res = await activityApi.addReply(content, this.data.anonymous, this.data.topicUuid, account.uid);
      const ok = !!(res && res.result === 1);
      results.push({ name: account.name, ok: ok, message: ok ? '回复成功' : (res && res.errorMsg) || '回复失败' });
    }
    this.setData({ submitting: false, results: results, replyContent: '' });
    this.reportResults(results);
    this.load();
  },

  // ---------------------------------------------------------- 评分

  onScoreInput(e) {
    const index = e.currentTarget.dataset.index;
    const scores = this.data.scores.slice();
    scores[index] = e.detail.value;
    this.setData({ scores: scores });
  },

  onTotalScoreInput(e) {
    this.setData({ totalScore: e.detail.value });
  },

  onCommentInput(e) {
    this.setData({ comment: e.detail.value });
  },

  async submitEvaluate() {
    const selected = this.data.accounts.filter((a) => a.selected);
    if (!selected.length) {
      wx.showToast({ title: '请选择账号', icon: 'none' });
      return;
    }

    let totalScore = 0;
    let scoreList = [];

    if (this.data.normList.length) {
      for (let i = 0; i < this.data.normList.length; i += 1) {
        const maxScore = this.data.normList[i].score;
        const value = parseInt(this.data.scores[i], 10);
        if (isNaN(value) || value < 0 || value > maxScore) {
          wx.showToast({ title: '第 ' + (i + 1) + ' 项需在 0-' + maxScore + ' 之间', icon: 'none' });
          return;
        }
        scoreList.push(value);
      }
      totalScore = scoreList.reduce((a, b) => a + b, 0);
    } else {
      const value = parseInt(this.data.totalScore, 10);
      if (isNaN(value) || value < 0 || value > 100) {
        wx.showToast({ title: '评分需在 0-100 之间', icon: 'none' });
        return;
      }
      totalScore = value;
    }

    this.setData({ submitting: true, results: [] });
    const results = [];
    for (let i = 0; i < selected.length; i += 1) {
      const account = selected[i];
      const ok = await quizApi.submitScore(
        this.data.activeId,
        this.data.classId,
        this.data.courseId,
        totalScore,
        this.data.comment,
        scoreList,
        account.uid
      );
      results.push({ name: account.name, ok: ok, message: ok ? '评分成功' : '评分失败' });
    }
    this.setData({ submitting: false, results: results });
    this.reportResults(results);
  },

  // ---------------------------------------------------------- 投票

  onVoteSelect(e) {
    this.setData({ voteSelected: e.currentTarget.dataset.name });
  },

  async submitVote() {
    if (!this.data.voteSelected) {
      wx.showToast({ title: '请选择一个选项', icon: 'none' });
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
      const res = await quizApi.submitVote(
        this.data.courseId,
        this.data.classId,
        this.data.activeId,
        this.data.voteQuestionId,
        this.data.voteSelected,
        account.uid
      );
      const ok = !!(res && res.status === 1);
      results.push({ name: account.name, ok: ok, message: ok ? '投票成功' : (res && res.errorMsg) || '投票失败' });
    }
    this.setData({ submitting: false, results: results });
    this.reportResults(results);
  },

  // ---------------------------------------------------------- 问卷

  onSingleChoose(e) {
    const qi = e.currentTarget.dataset.qi;
    const oi = e.currentTarget.dataset.oi;
    const questions = this.data.questions.slice();
    const q = Object.assign({}, questions[qi]);
    q.options = q.options.map((o, i) => Object.assign({}, o, { on: i === oi }));
    questions[qi] = q;

    const answers = Object.assign({}, this.data.answers);
    answers[q.id] = [q.options[oi].name];
    this.setData({ questions: questions, answers: answers });
  },

  onMultiToggle(e) {
    const qi = e.currentTarget.dataset.qi;
    const oi = e.currentTarget.dataset.oi;
    const questions = this.data.questions.slice();
    const q = Object.assign({}, questions[qi]);
    q.options = q.options.map((o, i) =>
      i === oi ? Object.assign({}, o, { on: !o.on }) : Object.assign({}, o)
    );
    questions[qi] = q;

    const answers = Object.assign({}, this.data.answers);
    answers[q.id] = q.options.filter((o) => o.on).map((o) => o.name);
    this.setData({ questions: questions, answers: answers });
  },

  onTextAnswer(e) {
    const qi = e.currentTarget.dataset.qi;
    const questions = this.data.questions.slice();
    const q = Object.assign({}, questions[qi], { text: e.detail.value });
    questions[qi] = q;

    const answers = Object.assign({}, this.data.answers);
    answers[q.id] = [e.detail.value];
    this.setData({ questions: questions, answers: answers });
  },

  async submitQuestionnaire() {
    // 校验必填
    for (let i = 0; i < this.data.questions.length; i += 1) {
      const q = this.data.questions[i];
      const value = this.data.answers[q.id];
      if (q.ismust && (!value || !value.length || !String(value[0] || '').trim())) {
        wx.showToast({ title: '第 ' + q.index + ' 题为必填', icon: 'none' });
        return;
      }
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
      const res = await quizApi.submitQuestionnaire(
        this.data.courseId,
        this.data.classId,
        this.data.activeId,
        this.data.answers,
        account.uid
      );
      const ok = !!(res && res.result === 1);
      results.push({ name: account.name, ok: ok, message: ok ? '提交成功' : (res && res.errorMsg) || '提交失败' });
    }
    this.setData({ submitting: false, results: results });
    this.reportResults(results);
  },

  reportResults(results) {
    const okCount = results.filter((r) => r.ok).length;
    wx.showModal({
      title: okCount === results.length ? '全部成功' : '部分失败',
      content: '成功 ' + okCount + '/' + results.length + '\n' + results.map((r) => r.name + '：' + r.message).join('\n'),
      showCancel: false,
    });
  },
});
