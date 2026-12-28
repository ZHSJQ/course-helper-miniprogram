// 首页问候卡的数据：日期、星期、今天是什么日子、一句祝福。
// 全部按运行时日期计算，不写死年份，跨年也不会错。

const FESTIVALS = {
  '01-01': { name: '元旦', greet: '元旦快乐', wish: '新年第一天，愿你今年所求皆如愿。' },
  '02-14': { name: '情人节', greet: '情人节快乐', wish: '愿有人与你立黄昏，有人问你粥可温。' },
  '03-08': { name: '妇女节', greet: '节日快乐', wish: '今天请把最好的赞美送给身边的她。' },
  '03-12': { name: '植树节', greet: '植树节快乐', wish: '种一棵树最好的时间是十年前，其次是现在。' },
  '04-01': { name: '愚人节', greet: '愚人节快乐', wish: '今天说的话可以不算，但认真生活的态度要算。' },
  '04-23': { name: '世界读书日', greet: '读书日快乐', wish: '今天读十页，也比计划读完一本更算数。' },
  '05-01': { name: '劳动节', greet: '劳动节快乐', wish: '劳动节快乐，也记得给自己放个假。' },
  '05-04': { name: '青年节', greet: '青年节快乐', wish: '心里有火，眼里有光，青年节快乐。' },
  '06-01': { name: '儿童节', greet: '儿童节快乐', wish: '愿你永远有一半的自己，是个孩子。' },
  '07-01': { name: '建党节', greet: '节日快乐', wish: '七月第一天，愿一切顺利。' },
  '08-01': { name: '建军节', greet: '节日快乐', wish: '致敬最可爱的人。' },
  '09-10': { name: '教师节', greet: '教师节快乐', wish: '别忘了给喜欢的老师发一句节日快乐。' },
  '10-01': { name: '国庆节', greet: '国庆快乐', wish: '国庆快乐，旅途顺利。' },
  '10-31': { name: '万圣夜', greet: '万圣夜快乐', wish: '今晚可以名正言顺地幼稚一次。' },
  '11-11': { name: '双十一', greet: '今天双十一', wish: '想买的别硬凑，需要的才值得。' },
  '12-24': { name: '平安夜', greet: '平安夜快乐', wish: '平安夜，愿你今晚睡个好觉。' },
  '12-25': { name: '圣诞节', greet: '圣诞快乐', wish: '圣诞快乐，愿收到的惊喜都合心意。' },
  '12-31': { name: '跨年夜', greet: '跨年夜快乐', wish: '这一年辛苦了，明年继续一起。' },
};

// 倒计时只用公历固定节日，避免农历换算带来的错位
const COUNTDOWN = [
  ['01-01', '元旦'],
  ['03-08', '妇女节'],
  ['05-01', '劳动节'],
  ['06-01', '儿童节'],
  ['09-10', '教师节'],
  ['10-01', '国庆节'],
  ['12-25', '圣诞节'],
];

const BLESSINGS = [
  '今天也慢慢来，来得及。',
  '把要做的事拆小一点，就都能做完。',
  '抬头看看窗外，眼睛比作业更需要休息。',
  '状态不好也没关系，先做五分钟试试。',
  '记得喝水，别等口渴了才想起来。',
  '进度慢不等于走错路。',
  '今天能完成一件小事，就算赢。',
  '累了就停一下，天不会塌。',
  '你已经在往前走了，这很了不起。',
  '别拿自己的第一章，去比别人的第十章。',
  '该交的作业早点交，心里会松快很多。',
  '睡前少刷十分钟手机，明天会感谢你。',
];

const WEEKS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function mmdd(d) {
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function dayStart(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// 同一天内祝福语保持稳定：用日期做种子
function pick(list, seed) {
  if (!list.length) return '';
  return list[seed % list.length];
}

function greetingOf(hour) {
  if (hour < 5) return '夜深了';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  if (hour < 23) return '晚上好';
  return '夜深了';
}

// 下一个公历节日还有几天（含今天=0）
function countdownOf(d) {
  const today = dayStart(d);
  let best = null;
  for (let y = d.getFullYear(); y <= d.getFullYear() + 1; y += 1) {
    COUNTDOWN.forEach((item) => {
      const parts = item[0].split('-');
      const target = new Date(y, Number(parts[0]) - 1, Number(parts[1]));
      const diff = Math.round((dayStart(target) - today) / 86400000);
      if (diff >= 0 && (best === null || diff < best.days)) {
        best = { days: diff, name: item[1] };
      }
    });
  }
  return best;
}

/**
 * 生成欢迎卡数据。
 * @param {Date} now 可注入，便于测试
 * @returns {Object} { greeting, dateText, weekText, tag, bless, tail }
 */
function getDayInfo(now) {
  const d = now || new Date();
  const key = mmdd(d);
  const seed = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const fest = FESTIVALS[key];
  const cd = countdownOf(d);

  let tag = '';
  if (fest) {
    tag = fest.name;
  } else if (cd && cd.days === 0) {
    tag = cd.name;
  } else if (cd && cd.days === 1) {
    tag = '明天是' + cd.name;
  } else if (cd && cd.days <= 30) {
    tag = '距' + cd.name + ' ' + cd.days + ' 天';
  }

  const month = d.getMonth() + 1;
  const yearLeft = Math.round(
    (dayStart(new Date(d.getFullYear() + 1, 0, 1)) - dayStart(d)) / 86400000
  );
  let tail = '';
  if (month === 12) {
    tail = yearLeft <= 10 ? '今年还剩 ' + yearLeft + ' 天' : '期末季，早点睡';
  } else if (month === 1) {
    tail = '新的一年，慢慢来';
  } else if (month === 6 || month === 7) {
    tail = '考试季，记得吃饭';
  }

  const hour = d.getHours();
  return {
    // 节日当天直接说节日祝福，平时的时段问候让位
    greeting: fest && fest.greet ? fest.greet : greetingOf(hour),
    isFest: !!fest,
    night: hour >= 18 || hour < 5,
    dateText: d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日',
    weekText: WEEKS[d.getDay()],
    tag: tag,
    bless: fest ? fest.wish : pick(BLESSINGS, seed),
    tail: tail,
  };
}

// 换一句祝福：随机但要跟上一句不同，避免点了没反应
function nextBless(current) {
  const cur = String(current || '');
  const pool = BLESSINGS.filter((b) => b !== cur);
  const list = pool.length ? pool : BLESSINGS;
  return list[Math.floor(Math.random() * list.length)];
}

module.exports = {
  getDayInfo: getDayInfo,
  nextBless: nextBless,
  FESTIVALS: FESTIVALS,
  BLESSINGS: BLESSINGS,
};
