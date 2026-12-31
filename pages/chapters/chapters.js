// 课程章节与任务点列表（P0 只读）。
// 章节目录来自学习通 web 端点，任务点卡片按节懒加载；本期只展示类型与完成状态，不进入答题/播放。

const store = require('../../utils/store');
const log = require('../../utils/log');
const chapter = require('../../api/chaoxing-chapter');

Page({
  data: {
    courseId: '',
    classId: '',
    cpi: '',
    courseName: '',
    chapters: [],
    loading: false,
    error: '',
  },

  onLoad(query) {
    this.setData({
      courseId: query.courseId || '',
      classId: query.classId || '',
      cpi: query.cpi || '',
      courseName: decodeURIComponent(query.name || '章节任务点'),
    });
    if (this.data.courseName) {
      wx.setNavigationBarTitle({ title: this.data.courseName });
    }
    this.load();
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh());
  },

  async load() {
    const uid = store.getCurrentSession();
    if (!uid) {
      this.setData({ error: '未登录' });
      return;
    }
    this.setData({ loading: true, error: '' });
    try {
      const list = await chapter.getChapterTree(uid, this.data.courseId, this.data.classId, this.data.cpi);
      const chapters = (list || []).map((c) => ({
        ...c,
        expanded: true,
        sections: c.sections.map((s) => ({ ...s, expanded: false, loaded: false, loading: false })),
      }));
      this.setData({ chapters, loading: false, error: list ? '' : '获取章节失败，登录可能已失效' });
    } catch (e) {
      log.error('加载章节失败', e && e.message);
      this.setData({ chapters: [], loading: false, error: '加载异常：' + (e && e.message ? e.message : e) });
    }
  },

  onTapChapter(e) {
    const { index } = e.currentTarget.dataset;
    const key = 'chapters[' + index + '].expanded';
    this.setData({ [key]: !this.data.chapters[index].expanded });
  },

  async onTapSection(e) {
    const { chapterIndex, sectionIndex } = e.currentTarget.dataset;
    const section = this.data.chapters[chapterIndex].sections[sectionIndex];
    if (!section) return;

    // 再次点击收起
    if (section.expanded) {
      this.setData({ ['chapters[' + chapterIndex + '].sections[' + sectionIndex + '].expanded']: false });
      return;
    }

    this.setData({ ['chapters[' + chapterIndex + '].sections[' + sectionIndex + '].expanded']: true });

    // 未加载过则懒加载任务点卡片
    if (section.loaded) return;
    this.setData({ ['chapters[' + chapterIndex + '].sections[' + sectionIndex + '].loading']: true });

    const uid = store.getCurrentSession();
    try {
      const cards = await chapter.getSectionCards(uid, this.data.courseId, this.data.classId, this.data.cpi, section.id);
      this.setData({
        ['chapters[' + chapterIndex + '].sections[' + sectionIndex + '].cards']: cards || [],
        ['chapters[' + chapterIndex + '].sections[' + sectionIndex + '].loaded']: true,
        ['chapters[' + chapterIndex + '].sections[' + sectionIndex + '].loading']: false,
      });
    } catch (err) {
      log.error('加载任务点失败', err && err.message);
      this.setData({ ['chapters[' + chapterIndex + '].sections[' + sectionIndex + '].loading']: false });
    }
  },
});
