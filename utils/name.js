// 称呼：不直呼其名，取姓氏 + 「同学」。
// 难点是复姓（欧阳、司马、上官……）不能被砍成第一个字，否则「欧阳娜娜」会变成「欧同学」。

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

module.exports = {
  surname: surname,
  classmate: classmate,
  COMPOUND: COMPOUND,
};