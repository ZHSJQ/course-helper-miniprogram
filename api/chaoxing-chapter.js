// 学习通章节目录与任务点卡片（P0 只读）。
// 数据来自 PC web 端点的 HTML：章节树 studentstudycourselist、任务点 knowledge/cards，
// 小程序无 DOM，用正则从 HTML 与内嵌 mArg JSON 提取，解析依据见抓包结论文档。

const http = require('../utils/http');
const store = require('../utils/store');
const K = require('../utils/const');
const log = require('../utils/log');

const BASE_MOOC2 = 'https://mooc1-2.chaoxing.com';

function headers(userId) {
  return K.chaoxingHeaders(store.getUniqueId());
}

// HTML 实体与空白还原，便于页面直接展示标题
function decodeHtml(s) {
  return String(s || '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

// 去掉块内 <span class="hideChapterNumber">编号</span> 子串，再抽纯文本
function plainText(block) {
  const t = block.replace(/<span class="hideChapterNumber">[\s\S]*?<\/span>/g, '');
  return decodeHtml(t.replace(/<[^>]+>/g, ''));
}

const CARD_TYPE_LABEL = {
  document: '文档',
  video: '视频',
  workid: '测验',
};

/**
 * 章节树。
 * @returns {Promise<Array|null>} 章列表，章下带 sections；取不到返回 null
 */
async function getChapterTree(userId, courseId, classId, cpi, chapterId) {
  const res = await http.request({
    url: BASE_MOOC2 + '/mooc-ans/mycourse/studentstudycourselist',
    params: {
      courseId: courseId,
      chapterId: chapterId || '',
      clazzid: classId,
      cpi: cpi,
    },
    headers: headers(userId),
    userId: userId,
    raw: true,
  });

  if (!res.ok || typeof res.data !== 'string') {
    log.warn('获取章节树失败', res.data || res.error);
    return null;
  }
  return parseChapterTree(res.data);
}

// 解析章节树 HTML：h3 为章，h4 为节，按出现顺序归属到最近的章
function parseChapterTree(html) {
  const re = /<h3\s+id="(\d+)"[\s\S]*?<\/h3>|<h4\s+id="cur(\d+)"[\s\S]*?<\/h4>/g;
  let m;
  const nodes = [];
  while ((m = re.exec(html))) nodes.push({ chapterId: m[1], sectionId: m[2], block: m[0] });

  const chapters = [];
  let current = null;
  nodes.forEach((node) => {
    if (node.chapterId) {
      current = { id: node.chapterId, title: plainText(node.block), sections: [] };
      chapters.push(current);
    } else if (node.sectionId) {
      const onclick = node.block.match(/getTeacherAjax\('([^']*)','([^']*)','([^']*)'/);
      const titleAttr = node.block.match(/title="([^"]*)"/);
      const state = node.block.match(/roundpointStudent\s+([a-zA-Z]+)/);
      const section = {
        id: node.sectionId,
        title: titleAttr ? decodeHtml(titleAttr[1]) : plainText(node.block),
        state: state ? state[1] : '',
        courseId: onclick ? onclick[1] : '',
        classId: onclick ? onclick[2] : '',
        cards: [],
      };
      (current = current || { sections: [] }).sections.push(section);
    }
  });

  return chapters.length ? chapters : null;
}

/**
 * 某一节的任务点卡片。
 * @returns {Promise<Array|null>} 任务点列表，取不到返回 null
 */
async function getSectionCards(userId, courseId, classId, cpi, knowledgeId) {
  const res = await http.request({
    url: BASE_MOOC2 + '/mooc-ans/knowledge/cards',
    params: {
      clazzid: classId,
      courseid: courseId,
      knowledgeid: knowledgeId,
      num: 0,
      ut: 's',
      cpi: cpi,
      v: '2025-0424-1038-3',
      mooc2: 0,
      isMicroCourse: false,
      editorPreview: 0,
    },
    headers: headers(userId),
    userId: userId,
    raw: true,
  });

  if (!res.ok || typeof res.data !== 'string') {
    log.warn('获取章节卡片失败', res.data || res.error);
    return null;
  }
  return parseCards(res.data);
}

// 从卡片 HTML 内嵌的 mArg JSON 提取任务点
function parseCards(html) {
  const m = html.match(/mArg\s*=\s*(\{[\s\S]*?\})\s*;/);
  if (!m) return null;

  let mArg;
  try {
    mArg = JSON.parse(m[1]);
  } catch (e) {
    log.warn('解析 mArg 失败', e && e.message);
    return null;
  }

  const list = (mArg.attachments || []).map((a) => {
    const p = a.property || {};
    const type = a.type || '';
    return {
      type: type,
      typeLabel: CARD_TYPE_LABEL[type] || '其他',
      title: p.title || p.name || '',
      objectid: p.objectid || a.objectId || '',
      workid: p.workid || '',
      jobid: a.jobid || p.jobid || '',
      enc: a.enc || '',
      passed: typeof a.isPassed === 'boolean' ? a.isPassed : null,
      raw: a,
    };
  });

  return list.length ? list : [];
}

module.exports = {
  BASE_MOOC2: BASE_MOOC2,
  getChapterTree: getChapterTree,
  getSectionCards: getSectionCards,
  parseChapterTree: parseChapterTree,
  parseCards: parseCards,
};
