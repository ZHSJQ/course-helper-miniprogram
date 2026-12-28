// 选人、主题讨论。
// 对应原工程 lib/api/pick.dart 与 lib/api/topic_discuss.dart。

const http = require('../utils/http');
const store = require('../utils/store');
const K = require('../utils/const');

const BASE = 'https://mobilelearn.chaoxing.com';
const BASE_GROUP = 'https://groupyd.chaoxing.com';

function headers() {
  return K.chaoxingHeaders(store.getUniqueId());
}

// ------------------------------------------------------------ 选人

// 返回 {userListChoose: [...], count, status}
async function getPickList(activeId, userId) {
  const res = await http.request({
    url: BASE + '/widget/webcache/pick/stu/pickAttend',
    params: {
      activeId: activeId,
      qasort: '0',
      screenMode: '0',
      webCacheId: activeId,
      _: String(Date.now()),
    },
    headers: headers(),
    userId: userId,
  });

  if (!res.ok || !res.data) return null;
  if (res.data.result === 0) return { userListChoose: [], count: 0, status: 0 };
  if (res.data.result === 1) return res.data.data;
  return null;
}

// ------------------------------------------------------------ 主题讨论

async function getTopic(topicId, userId) {
  const params = Object.assign({}, K.encParams({}));
  const res = await http.request({
    url: BASE_GROUP + '/apis/topic/getTopic',
    method: 'POST',
    params: params,
    body: { puid: userId, maxW: '1080', topicId: topicId },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

async function getReplies(uuid, userId) {
  const res = await http.request({
    url: BASE_GROUP + '/apis/invitation/getReplys2',
    method: 'POST',
    params: K.encParams({}),
    body: {
      puid: userId,
      uuid: uuid,
      maxW: '1080',
      lastValue: '',
      lastAuxValue: '',
      order: '0',
    },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

async function addReply(message, anonymous, uuid, userId) {
  const params = {
    puid: userId,
    uuid: require('../utils/crypto').uuidV4(),
    maxW: '1080',
    topicUUID: uuid,
    anonymous: anonymous ? '1' : '0',
  };
  const signed = Object.assign({}, params, K.encParams(params));

  const res = await http.request({
    url: BASE_GROUP + '/apis/invitation/addReply',
    method: 'POST',
    params: signed,
    body: { content: message },
    headers: headers(),
    userId: userId,
  });
  if (!res.ok) return null;
  return res.data;
}

module.exports = {
  getPickList: getPickList,
  getTopic: getTopic,
  getReplies: getReplies,
  addReply: addReply,
};
