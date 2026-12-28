// 联调冒烟测试：用假网络应答驱动页面，验证「请求 → 解析 → 渲染数据」这条链路。
// 用法：node scripts/smoke.js

const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const storage = {};

function storageGet(key) {
  return storage[key] === undefined ? '' : storage[key];
}

const responses = [];

global.wx = {
  getStorageSync: storageGet,
  setStorageSync: (k, v) => {
    storage[k] = v;
  },
  removeStorageSync: (k) => {
    delete storage[k];
  },
  clearStorageSync: () => {
    Object.keys(storage).forEach((k) => delete storage[k]);
  },
  request(opts) {
    const hit = responses.find((r) => opts.url.indexOf(r.match) >= 0);
    const reply = hit ? hit.reply : { statusCode: 404, data: { error: 'no mock: ' + opts.url } };
    setTimeout(() => {
      opts.success({
        statusCode: reply.statusCode || 200,
        header: reply.header || {},
        data: typeof reply.data === 'string' ? reply.data : JSON.stringify(reply.data),
      });
    }, 0);
  },
  uploadFile: () => {},
  downloadFile: () => {},
  connectSocket: () => ({
    send: () => {},
    close: () => {},
    onOpen: () => {},
    onMessage: () => {},
    onError: () => {},
    onClose: () => {},
  }),
  chooseMedia: (opts) => opts && opts.fail && opts.fail({ errMsg: 'mock' }),
  chooseLocation: (opts) => opts && opts.fail && opts.fail({ errMsg: 'mock' }),
  getLocation: (opts) => opts && opts.fail && opts.fail({ errMsg: 'mock' }),
  scanCode: (opts) => opts && opts.fail && opts.fail({ errMsg: 'mock' }),
  showToast: () => {},
  showModal: () => {},
  setNavigationBarTitle: () => {},
  setClipboardData: () => {},
  getSystemInfoSync: () => ({ platform: 'devtools' }),
  canIUse: () => true,
};

let captured = null;
global.Page = (options) => {
  captured = options;
};
global.getCurrentPages = () => [{ route: 'pages/index/index' }, { route: 'pages/courses/courses' }];
global.getApp = () => ({ globalData: {} });
global.App = () => {};

const store = require(path.join(ROOT, 'utils/store'));
store.addAccount({ uid: 'u1', name: '小明', platform: 'chaoxing', uniqueId: 'dev1' });
store.setCurrentSession('u1');
store.setCookies('u1', [{ name: '_uid', value: '1' }]);
store.setRCToken('u1', { bearer: 'rc-bearer' });

function reset(kind) {
  // 部分页面用模块级字段缓存状态，重新 require 前清理缓存
  Object.keys(require.cache).forEach((key) => {
    if (key.indexOf(ROOT) === 0 && key.indexOf('scripts') < 0) delete require.cache[key];
  });
  captured = null;
  return require(path.join(ROOT, 'pages', kind, kind + '.js'));
}

function instantiate(options) {
  const page = Object.assign({}, options);
  page.data = JSON.parse(JSON.stringify(options.data || {}));
  page.setData = function setData(patch) {
    Object.keys(patch).forEach((k) => {
      this.data[k] = patch[k];
    });
  };
  return page;
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms || 60));
}

const failures = [];
function expect(name, cond, detail) {
  if (!cond) failures.push(name + (detail ? '：' + detail : ''));
}

async function main() {
  // ------------------------------------------------------------ 课程列表
  responses.length = 0;
  responses.push({
    match: 'mycourse/backclazzdata',
    reply: {
      data: {
        result: 1,
        channelList: [
          { content: { course: { data: [{ id: 100, name: '高等数学', teacherfactor: '张三' }] }, id: 900, state: 0, cpi: 'abc' } },
        ],
      },
    },
  });

  reset('courses');
  const coursesPage = instantiate(captured);
  coursesPage.onLoad({ platform: 'chaoxing' });
  await wait(120);
  expect('课程列表解析', coursesPage.data.courses && coursesPage.data.courses.length === 1, JSON.stringify(coursesPage.data.courses));

  // ------------------------------------------------------------ 活动列表
  responses.length = 0;
  responses.push({
    match: 'taskactivelist',
    reply: {
      data: {
        activeList: [
          { id: 501, name: '签到', activeType: 2, status: 1, signType: 0, otherId: 0, url: '', extras: '' },
          { id: 502, name: '随堂练习', activeType: 42, status: 1, otherId: 0, url: 'https://mobilelearn.chaoxing.com/pptTestPaperStu/toTestPaperStudent?activePrimaryId=502', extras: '' },
        ],
      },
    },
  });
  responses.push({ match: 'v2/apis/active/student/activelist', reply: { data: { data: { activeList: [] } } } });

  reset('actives');
  const activesPage = instantiate(captured);
  activesPage.onLoad({ courseId: '100', classId: '900', cpi: 'abc' });
  await wait(120);
  expect('活动列表解析', activesPage.data.actives.length >= 2, JSON.stringify(activesPage.data.actives));

  // ------------------------------------------------------------ 选人
  responses.length = 0;
  responses.push({
    match: 'pickAttend',
    reply: { data: { result: 1, data: { count: 2, userListChoose: [{ name: '小红', userId: 1 }, { name: '小刚', userId: 2 }] } } },
  });
  reset('activity');
  const pickPage = instantiate(captured);
  pickPage.onLoad({ type: 'pick', activeId: '601', name: encodeURIComponent('选人') });
  await wait(120);
  expect('选人结果渲染', pickPage.data.pickCount === 2 && pickPage.data.pickList.length === 2, JSON.stringify(pickPage.data));

  // ------------------------------------------------------------ 投票
  responses.length = 0;
  responses.push({
    match: 'quiz/quizDetail',
    reply: {
      data: {
        data: {
          questionlist: [
            { id: 7, type: 3, content: '<p>选哪个？</p>', answer: [{ name: 'A', content: '选项一' }, { name: 'B', content: '选项二' }] },
          ],
        },
      },
    },
  });
  reset('activity');
  const votePage = instantiate(captured);
  votePage.onLoad({ type: 'vote', activeId: '602', name: encodeURIComponent('投票') });
  await wait(120);
  expect('投票选项解析', votePage.data.voteOptions.length === 2, JSON.stringify(votePage.data.voteOptions));

  // ------------------------------------------------------------ 问卷
  responses.length = 0;
  responses.push({
    match: 'quiz/quizDetail',
    reply: {
      data: {
        data: {
        questionlist: [
          { id: 11, type: 0, content: '单选题干', ismust: 1, answer: [{ name: 'A', content: '对的' }, { name: 'B', content: '错的' }] },
          { id: 12, type: 1, content: '多选题干', ismust: 0, answer: [{ name: 'A', content: '甲' }, { name: 'B', content: '乙' }] },
          { id: 13, type: 4, content: '简答题干', ismust: 1, answer: [] },
        ],
        },
      },
    },
  });
  reset('activity');
  const quizPage = instantiate(captured);
  quizPage.onLoad({ type: 'questionnaire', activeId: '603', name: encodeURIComponent('问卷') });
  await wait(120);
  expect('问卷题目解析', quizPage.data.questions.length === 3, JSON.stringify(quizPage.data.questions));

  quizPage.onSingleChoose({ currentTarget: { dataset: { qi: 0, oi: 1 } } });
  expect('问卷单选选中', quizPage.data.answers['11'][0] === 'B', JSON.stringify(quizPage.data.answers));
  quizPage.onMultiToggle({ currentTarget: { dataset: { qi: 1, oi: 0 } } });
  quizPage.onMultiToggle({ currentTarget: { dataset: { qi: 1, oi: 1 } } });
  expect('问卷多选累加', (quizPage.data.answers['12'] || []).length === 2, JSON.stringify(quizPage.data.answers['12']));
  quizPage.onTextAnswer({ currentTarget: { dataset: { qi: 2 } }, detail: { value: '我的回答' } });
  expect('问卷简答写入', quizPage.data.answers['13'][0] === '我的回答');

  // ------------------------------------------------------------ 随堂练习（HTML 解析）
  const html = `<script>
    var questionList = [{"id":1,"type":0,"content":"1+1=?","score":2,"answer":[{"name":"A","content":"1","isanswer":false},{"name":"B","content":"2","isanswer":true}],"personAnswer":{"myoption":"A"},"studentAnswer":null},
    {"id":2,"type":1,"content":"下列哪些是质数","score":3,"answer":[{"name":"A","content":"2","isanswer":true},{"name":"B","content":"3","isanswer":true},{"name":"C","content":"4","isanswer":false}],"personAnswer":{"myoption":""},"studentAnswer":null},
    {"id":3,"type":2,"content":"填空","score":2,"answer":[{"content":"北京;Beijing"}],"personAnswer":{"blankAnswer":[]},"studentAnswer":null}];
    var active = {"id":701,"status":1,"name":"随堂练习"};
  </script>`;
  responses.length = 0;
  responses.push({ match: 'pptTestPaperStu', reply: { data: html } });

  reset('quiz');
  const quiz = instantiate(captured);
  quiz.onLoad({ activeId: '701', courseId: '100', classId: '900', url: encodeURIComponent('https://mobilelearn.chaoxing.com/pptTestPaperStu/toTestPaperStudent?activePrimaryId=701') });
  await wait(150);
  expect('练习题目解析', quiz.data.questions.length === 3, JSON.stringify(quiz.data).slice(0, 300));
  expect('单选自动填充', quiz.data.questions[0].options[1].on === true, JSON.stringify(quiz.data.questions[0].options));
  expect('多选自动填充', quiz.data.questions[1].options.filter((o) => o.on).length === 2);
  expect('填空自动填充', quiz.data.questions[2].blanks[0].value === '北京', JSON.stringify(quiz.data.questions[2].blanks));

  const payload = JSON.parse(JSON.stringify(quiz.buildSubmitData()));
  expect('提交结构与原题对齐', payload.length === 3 && payload[0].personAnswer.myoption === 'B' && payload[2].personAnswer.blankAnswer[0].content === '北京', JSON.stringify(payload));

  // ------------------------------------------------------------ 位置签到
  responses.length = 0;
  responses.push({
    match: 'course_meta/learning_list',
    reply: { data: { data: [{ course_id: 88, classroom_id: 99, course_name: '线性代数', teacher: { name: '李四' }, classroom_name: '1 班' }] } },
  });
  responses.push({
    match: 'classroom/on-lesson',
    reply: { data: { code: 0, data: { onLessonClassrooms: [{ lessonId: 888, courseId: 88 }] } } },
  });
  store.addAccount({ uid: 'u2', name: '雨课堂账号', platform: 'yuketang' });
  store.setRCToken('u2', { bearer: 'rc-bearer' });
  store.setCurrentSession('u2');
  reset('courses');
  const rcPage = instantiate(captured);
  rcPage.onLoad({ platform: 'yuketang' });
  await wait(120);
  expect('雨课堂进行中课堂', rcPage.data.courses.length === 1 && rcPage.data.courses[0].lessonId === '888', JSON.stringify(rcPage.data.courses));

  // ------------------------------------------------------------ 结果
  if (failures.length === 0) {
    console.log('冒烟测试通过：课程、活动、选人、投票、问卷、随堂练习、雨课堂课堂 7 条链路正常。');
  } else {
    console.log('冒烟测试发现 ' + failures.length + ' 个问题：');
    failures.forEach((f) => console.log(' - ' + f));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.log('冒烟测试异常：' + e.stack);
  process.exitCode = 1;
});
