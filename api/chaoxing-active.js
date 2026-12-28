// 活动详情。
// 对应原工程 lib/api/active.dart。

const http = require('../utils/http');
const store = require('../utils/store');
const K = require('../utils/const');

const BASE = 'https://mobilelearn.chaoxing.com';

function headers() {
  return K.chaoxingHeaders(store.getUniqueId());
}

// Web 详情：带 otherId / ifphoto / showVCode / numberCount / normList 等签到与评分参数
async function getActiveInfoWeb(activeId, userId) {
  const res = await http.request({
    url: BASE + '/v2/apis/active/getPPTActiveInfo',
    params: { activeId: activeId },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok || !res.data || res.data.result !== 1) return null;
  return res.data.data;
}

// App 详情
async function getActiveInfo(activeId, userId) {
  const res = await http.request({
    url: BASE + '/widget/active/getActiveInfo',
    params: { id: activeId },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

module.exports = {
  getActiveInfoWeb: getActiveInfoWeb,
  getActiveInfo: getActiveInfo,
};
