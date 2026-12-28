// 坐标转换与位置漂移。
// 小程序 wx.getLocation / wx.chooseLocation 给的是 GCJ-02（火星坐标），
// 学习通 App 端用百度地图（BD-09）提交，这里做一次转换保持与 App 一致。

const X_PI = (3.14159265358979324 * 3000.0) / 180.0;
const PI = 3.14159265358979324;
const A = 6378245.0;
const EE = 0.00669342162296594323;

function outOfChina(lat, lng) {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
  return ret;
}

function wgs84ToGcj02(lat, lng) {
  if (outOfChina(lat, lng)) return { latitude: lat, longitude: lng };
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return { latitude: lat + dLat, longitude: lng + dLng };
}

function gcj02ToBd09(lat, lng) {
  const x = lng;
  const y = lat;
  const z = Math.sqrt(x * x + y * y) + 0.00002 * Math.sin(y * X_PI);
  const theta = Math.atan2(y, x) + 0.000003 * Math.cos(x * X_PI);
  return { latitude: z * Math.sin(theta) + 0.006, longitude: z * Math.cos(theta) + 0.0065 };
}

function bd09ToGcj02(lat, lng) {
  const x = lng - 0.0065;
  const y = lat - 0.006;
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
  const theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
  return { latitude: z * Math.sin(theta), longitude: z * Math.cos(theta) };
}

// 以中心点做半径内的随机漂移（米）
function jitter(lat, lng, radiusMeters, ratio) {
  const r = Math.max(0, Number(radiusMeters) || 0) * (ratio === undefined ? 0.6 : ratio);
  if (r <= 0) return { latitude: lat, longitude: lng };
  const distance = Math.sqrt(Math.random()) * r;
  const bearing = Math.random() * 2 * Math.PI;
  const dLat = (distance * Math.cos(bearing)) / 111320;
  const dLng = (distance * Math.sin(bearing)) / (111320 * Math.cos((lat * Math.PI) / 180) || 1);
  return { latitude: lat + dLat, longitude: lng + dLng };
}

function toFixed(value, digits) {
  const n = Number(value);
  if (!isFinite(n)) return '0';
  return n.toFixed(digits === undefined ? 6 : digits);
}

module.exports = {
  wgs84ToGcj02: wgs84ToGcj02,
  gcj02ToBd09: gcj02ToBd09,
  bd09ToGcj02: bd09ToGcj02,
  jitter: jitter,
  toFixed: toFixed,
};
