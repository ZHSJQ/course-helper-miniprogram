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

const QUOTES = [
  // —— 金句：说人话的那种
  '慢一点没关系，方向对了就不算绕路。',
  '先把今天过完，明天的事明天再想办法。',
  '你不需要一直有动力，你只需要开始五分钟。',
  '计划赶不上变化，但计划能让你少慌一点。',
  '别人在刷进度，你在攒底子，早晚用得上。',
  '把大目标切成小块，是因为人只能一口一口吃。',
  '情绪上来的时候先别做决定，它比你先冷静。',
  '不想做的时候做十分钟，往往就顺了。',
  '休息不是偷懒，是给下一段留力气。',
  '焦虑多半是因为想得比做得多。',
  '今天记住的一个知识点，就是明天的底气。',
  '状态差也能学，只是慢一点，慢也是走。',
  '允许自己做得不完美，但不允许自己不做。',
  '与其担心考不好，不如先做一道题。',
  '别把时间花在后悔昨天上，今天还长。',
  '一天能完成三件事的人，一年能完成一千件。',
  '宿舍是休息的地方，图书馆才是干活的地方。',
  '手机放在包里，效率能翻一倍，这是真的。',
  '写下来比记在脑子里可靠，脑子太忙了。',
  '你不是懒，你只是不知道下一步做什么。',

  // —— 冷笑话：短、干净、不用解释
  '三分熟的牛排为什么不理七分熟的？因为它们不熟。',
  '一只北极熊闲着没事拔自己的毛，拔完说：好冷。',
  '什么动物最爱贴在墙上？海豹，因为海报（海豹）。',
  '火柴头痒，挠了挠，然后着火了，去医院变成了棉签。',
  '两个香蕉走着走着，前面那个说好热，把皮脱了，后面那个摔倒了。',
  '小明剪了个像风筝的发型，被笑哭了，哭着哭着就飞了。',
  '一颗鸡蛋去茶馆，出来变成了茶叶蛋。',
  '什么鸡最慢？尼可·基曼（鸡慢）。',
  '怎样让麻雀安静？压它一下——鸦雀无声。',
  '土豆一拳把洋葱打哭了，洋葱说：别打了，大家都跟着流泪。',
  '老师说用「世世代代」造句，小明写：我们家世世代代都姓张。',
  '食堂阿姨手一抖，鸡块就剩两块，她说：你看你吓我一跳。',
  '我问理发师能不能剪个能找到对象的发型，他说：考验我的时候到了。',
  '夜跑减肥有效，跑完太饿点了外卖，这就是减肥平台期。',
  '一只未成年的小龙被揍了，因为它偷看成龙电影。',
  '为什么程序员分不清万圣节和圣诞节？因为 Oct 31 等于 Dec 25。',

  // —— 冷知识：听完能用上的那种
  '人的注意力大概 40 分钟一轮，所以两节课之间要起来走两步。',
  '打哈欠会传染，看别人打也想打，这是共情机制在工作。',
  '睡眠不足时记东西，等于把书塞进漏的抽屉。',
  '站起来伸个懒腰，比再喝一杯咖啡更能提神。',
  '手指泡水会皱，是身体在给湿滑的东西增加摩擦力。',
  '一天里记忆力最好的时段，往往是你最清醒的那两小时。',
  '喝水少会让人觉得累，因为血容量下降，供氧变慢。',
  '抄一遍不如讲一遍，讲的时候大脑在重新组织信息。',
  '光看不动手，学会的错觉最强，这叫流畅性错觉。',
  '把手机调成灰度，刷它的欲望会明显下降。',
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

/**
 * 换下一条：随机但不会和当前这条重复，避免点了像没反应。
 */
function nextQuote(current) {
  const cur = String(current || '');
  const pool = QUOTES.filter((q) => q !== cur);
  const list = pool.length ? pool : QUOTES;
  return list[Math.floor(Math.random() * list.length)];
}

module.exports = {
  getDayInfo: getDayInfo,
  nextBless: nextBless,
  QUOTES: QUOTES,
  nextQuote: nextQuote,
  FESTIVALS: FESTIVALS,
  BLESSINGS: BLESSINGS,
};
