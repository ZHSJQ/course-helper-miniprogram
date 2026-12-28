// 随堂练习、投票、问卷、评分。
// 对应原工程 lib/api/quiz.dart 与 lib/api/evaluate.dart。

const http = require('../utils/http');
const store = require('../utils/store');
const K = require('../utils/const');

const BASE = 'https://mobilelearn.chaoxing.com';

function headers() {
  return K.chaoxingHeaders(store.getUniqueId());
}

// ------------------------------------------------------------ 随堂练习

// 练习是否仍开启：{status:1,type:42,source:15}
async function checkQuizStatus(classId, activeId, userId) {
  const res = await http.request({
    url: BASE + '/pptTestPaperStu/checkActiveStatus',
    method: 'POST',
    body: { classId: classId, activePrimaryId: activeId, appType: '15' },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok || !res.data || res.data.status === undefined) return null;
  return res.data.status === 1;
}

// 提交随堂练习答案。answer 为题目数组的 JSON 字符串
async function submitQuizAnswer(classId, courseId, activeId, answer, userId) {
  const res = await http.request({
    url: BASE + '/v2/apis/studentQuestion/doQuestionAnswering',
    method: 'POST',
    params: {
      activeId: activeId,
      courseId: courseId,
      classId: classId,
      DB_STRATEGY: 'PRIMARY_KEY',
      STRATEGY_PARA: 'activeId',
    },
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers()),
    body: answer,
    bodyType: 'json',
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

// 练习详情（投票 / 问卷共用这个接口取题目）
async function getQuizDetail(activeId, v2, userId) {
  const url = v2
    ? BASE + '/v2/apis/quiz/quizDetail'
    : BASE + '/v2/apis/quiz/quizDetail2';
  const params = v2
    ? { activeId: activeId }
    : {
        activeId: activeId,
        moreClassAttendEnc: '',
        DB_STRATEGY: 'PRIMARY_KEY',
        STRATEGY_PARA: 'activeId',
      };

  const res = await http.request({ url: url, params: params, headers: headers(), userId: userId });
  if (!res.ok || !res.data || !res.data.data) return null;
  return res.data.data;
}

// ------------------------------------------------------------ 投票

async function submitVote(courseId, classId, activeId, questionId, answer, userId) {
  const res = await http.request({
    url: BASE + '/widget/quickvote/doQuestion',
    method: 'POST',
    body: {
      courseId: courseId,
      classId: classId,
      activeId: activeId,
      questionId: questionId,
      option: answer,
    },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

// ------------------------------------------------------------ 问卷

// answers: { questionId: [选项值, ...] }
async function submitQuestionnaire(courseId, classId, activeId, answers, userId) {
  let body = 'preventsubmit=1&courseId=' + courseId + '&classId=' + classId + '&activeId=' + activeId;
  Object.keys(answers || {}).forEach((questionId) => {
    body += '&questionId=' + questionId;
    (answers[questionId] || []).forEach((answer) => {
      body += '&answer' + questionId + '=' + encodeURIComponent(String(answer));
    });
  });

  const res = await http.request({
    url: BASE + '/v2/apis/studentQuestion/doQuestion',
    method: 'POST',
    body: body,
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

// ------------------------------------------------------------ 评分

async function submitScore(activeId, classId, courseId, score, content, scoreList, userId) {
  const res = await http.request({
    url: BASE + '/v2/apis/score/stuSubmitAnswer',
    method: 'POST',
    body: {
      classId: classId,
      content: content || '',
      score: String(score),
      scoreList: JSON.stringify(scoreList || []),
      activeId: activeId,
      courseId: courseId,
    },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok || !res.data) return false;
  return res.data.result === 1;
}

async function getScoreDetail(activeId, classId, courseId, userId) {
  const res = await http.request({
    url: BASE + '/v2/apis/score/getStuScoreDetail',
    params: { activeId: activeId, classId: classId, courseId: courseId },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

module.exports = {
  checkQuizStatus: checkQuizStatus,
  submitQuizAnswer: submitQuizAnswer,
  getQuizDetail: getQuizDetail,
  submitVote: submitVote,
  submitQuestionnaire: submitQuestionnaire,
  submitScore: submitScore,
  getScoreDetail: getScoreDetail,
};
