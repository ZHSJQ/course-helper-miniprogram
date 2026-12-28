// 纯 JS 加密实现。小程序没有 Node crypto，也无法引入 npm 依赖，
// 因此 AES / RSA / MD5 / Base64 全部在此手写。
// 对照原工程 lib/utils/encrypt.dart 逐个方法实现。

// ---------------------------------------------------------------- UTF-8

function utf8Encode(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(++i);
      const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return bytes;
}

function utf8Decode(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i++];
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if (b < 0xe0) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++] & 0x3f));
    } else if (b < 0xf0) {
      out += String.fromCharCode(
        ((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
      );
    } else {
      const cp =
        ((b & 0x07) << 18) |
        ((bytes[i++] & 0x3f) << 12) |
        ((bytes[i++] & 0x3f) << 6) |
        (bytes[i++] & 0x3f);
      const off = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (off >> 10), 0xdc00 + (off & 0x3ff));
    }
  }
  return out;
}

// ---------------------------------------------------------------- Base64

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64Encode(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    out += has1 ? B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += has2 ? B64_CHARS[b2 & 63] : '=';
  }
  return out;
}

function base64Decode(str) {
  const clean = String(str).replace(/[^A-Za-z0-9+/]/g, '');
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = i + 2 < clean.length ? B64_CHARS.indexOf(clean[i + 2]) : -1;
    const c3 = i + 3 < clean.length ? B64_CHARS.indexOf(clean[i + 3]) : -1;
    if (c1 < 0) break;
    out.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) out.push(((c2 & 3) << 6) | c3);
  }
  return out;
}

function hexDecode(hex) {
  const out = [];
  const s = String(hex);
  for (let i = 0; i + 1 < s.length; i += 2) {
    out.push(parseInt(s.substr(i, 2), 16));
  }
  return out;
}

function hexEncode(bytes) {
  return bytes.map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

// ---------------------------------------------------------------- MD5

function md5Bytes(bytes) {
  const K = [];
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  }
  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];

  const msg = bytes.slice();
  const origBitLen = bytes.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  // 64 位小端长度
  const lo = origBitLen >>> 0;
  const hi = Math.floor(origBitLen / 4294967296) >>> 0;
  for (let i = 0; i < 4; i++) msg.push((lo >>> (i * 8)) & 0xff);
  for (let i = 0; i < 4; i++) msg.push((hi >>> (i * 8)) & 0xff);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let off = 0; off < msg.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++) {
      M[i] =
        msg[off + i * 4] |
        (msg[off + i * 4 + 1] << 8) |
        (msg[off + i * 4 + 2] << 16) |
        (msg[off + i * 4 + 3] << 24);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const rotated = ((F << S[i]) | (F >>> (32 - S[i]))) >>> 0;
      B = (B + rotated) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = [];
  [a0, b0, c0, d0].forEach((v) => {
    for (let i = 0; i < 4; i++) out.push((v >>> (i * 8)) & 0xff);
  });
  return out;
}

function md5Hash(text) {
  return hexEncode(md5Bytes(utf8Encode(text)));
}

// ---------------------------------------------------------------- AES

const SBOX = [
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
];

const RCON = [
  0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36, 0x6c, 0xd8, 0xab, 0x4d, 0x9a,
];

function expandKey(key) {
  const Nk = key.length / 4;
  const Nr = Nk + 6;
  const w = [];
  for (let i = 0; i < Nk; i++) {
    w.push([key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]]);
  }
  for (let i = Nk; i < 4 * (Nr + 1); i++) {
    let temp = w[i - 1].slice();
    if (i % Nk === 0) {
      temp = [temp[1], temp[2], temp[3], temp[0]].map((b) => SBOX[b]);
      temp[0] ^= RCON[i / Nk - 1];
    } else if (Nk > 6 && i % Nk === 4) {
      temp = temp.map((b) => SBOX[b]);
    }
    const prev = w[i - Nk];
    w.push([
      prev[0] ^ temp[0],
      prev[1] ^ temp[1],
      prev[2] ^ temp[2],
      prev[3] ^ temp[3],
    ]);
  }
  return { w: w, Nr: Nr };
}

function xtime(a) {
  return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
}

function addRoundKey(s, w, round) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      s[r + 4 * c] ^= w[round * 4 + c][r];
    }
  }
}

function encryptBlock(input, w, Nr) {
  const s = input.slice(0, 16);
  addRoundKey(s, w, 0);
  for (let round = 1; round < Nr; round++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    for (let r = 1; r < 4; r++) {
      const row = [s[r], s[r + 4], s[r + 8], s[r + 12]];
      const shifted = row.slice(r).concat(row.slice(0, r));
      s[r] = shifted[0];
      s[r + 4] = shifted[1];
      s[r + 8] = shifted[2];
      s[r + 12] = shifted[3];
    }
    for (let c = 0; c < 4; c++) {
      const a0 = s[4 * c];
      const a1 = s[4 * c + 1];
      const a2 = s[4 * c + 2];
      const a3 = s[4 * c + 3];
      s[4 * c] = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
      s[4 * c + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
      s[4 * c + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
      s[4 * c + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
    }
    addRoundKey(s, w, round);
  }
  for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
  for (let r = 1; r < 4; r++) {
    const row = [s[r], s[r + 4], s[r + 8], s[r + 12]];
    const shifted = row.slice(r).concat(row.slice(0, r));
    s[r] = shifted[0];
    s[r + 4] = shifted[1];
    s[r + 8] = shifted[2];
    s[r + 12] = shifted[3];
  }
  addRoundKey(s, w, Nr);
  return s;
}

function pkcs7Pad(bytes) {
  const pad = 16 - (bytes.length % 16);
  const out = bytes.slice();
  for (let i = 0; i < pad; i++) out.push(pad);
  return out;
}

// AES-CBC 加密，IV 与 key 相同（原实现 encrypt.IV.fromUtf8(key)）。返回 Base64。
function aesCbcEncrypt(text, key) {
  const keyBytes = utf8Encode(key);
  const iv = keyBytes.slice(0, 16);
  const expanded = expandKey(keyBytes);
  const data = pkcs7Pad(utf8Encode(text));
  const out = [];
  let prev = iv;
  for (let off = 0; off < data.length; off += 16) {
    const block = data.slice(off, off + 16);
    for (let i = 0; i < 16; i++) block[i] ^= prev[i];
    const enc = encryptBlock(block, expanded.w, expanded.Nr);
    out.push.apply(out, enc);
    prev = enc;
  }
  return base64Encode(out);
}

// AES-ECB 加密。返回 Base64。
function aesEcbEncrypt(text, key) {
  const keyBytes = utf8Encode(key);
  const expanded = expandKey(keyBytes);
  const data = pkcs7Pad(utf8Encode(text));
  const out = [];
  for (let off = 0; off < data.length; off += 16) {
    const enc = encryptBlock(data.slice(off, off + 16), expanded.w, expanded.Nr);
    out.push.apply(out, enc);
  }
  return base64Encode(out);
}

// ---------------------------------------------------------------- RSA

// 解析 SPKI DER 公钥，提取 modulus / exponent。
// 结构：SEQUENCE { AlgorithmIdentifier, BIT STRING { SEQUENCE { INTEGER n, INTEGER e } } }
function parsePublicKey(publicKeyBase64) {
  function makeReader(buf) {
    let pos = 0;
    return function readTlv() {
      const tag = buf[pos++];
      let len = buf[pos++];
      if (len & 0x80) {
        const count = len & 0x7f;
        len = 0;
        for (let i = 0; i < count; i++) len = (len << 8) | buf[pos++];
      }
      const value = buf.slice(pos, pos + len);
      pos += len;
      return { tag: tag, value: value };
    };
  }

  const readTop = makeReader(base64Decode(publicKeyBase64));
  const top = readTop(); // 外层 SEQUENCE

  const readInner = makeReader(top.value);
  readInner(); // AlgorithmIdentifier
  const bitString = readInner(); // BIT STRING
  const pubKeyDer = bitString.value.slice(1); // 跳过 unused bits 字节

  const readPub = makeReader(pubKeyDer);
  const outer = readPub(); // 内层 SEQUENCE
  const readFields = makeReader(outer.value);
  const nTlv = readFields(); // modulus
  const eTlv = readFields(); // exponent

  const modulus = bytesToBigInt(nTlv.value);
  return {
    modulus: modulus,
    exponent: bytesToBigInt(eTlv.value),
    keyLength: Math.ceil(bitLength(modulus) / 8),
  };
}

function bitLength(n) {
  let bits = 0;
  let v = n;
  const zero = BigInt(0);
  while (v > zero) {
    bits++;
    v = v >> BigInt(1);
  }
  return bits;
}

function modPow(base, exp, mod) {
  let result = BigInt(1);
  let b = base % mod;
  let e = exp;
  const one = BigInt(1);
  const zero = BigInt(0);
  while (e > zero) {
    if ((e & one) === one) result = (result * b) % mod;
    b = (b * b) % mod;
    e = e >> one;
  }
  return result;
}

function toBytes(n, length) {
  const out = new Array(length).fill(0);
  let v = n;
  const zero = BigInt(0);
  for (let i = length - 1; i >= 0 && v > zero; i--) {
    out[i] = Number(v & BigInt(0xff));
    v = v >> BigInt(8);
  }
  return out;
}

function bytesToBigInt(bytes) {
  let v = BigInt(0);
  for (let i = 0; i < bytes.length; i++) {
    v = (v << BigInt(8)) | BigInt(bytes[i]);
  }
  return v;
}

function randomNonZeroBytes(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    let b = 0;
    while (b === 0) b = Math.floor(Math.random() * 256);
    out.push(b);
  }
  return out;
}

// RSA 公钥加密（PKCS#1 v1.5，type 2），自动分段。返回 Base64。
function rsaEncrypt(text, publicKeyBase64) {
  const pub = parsePublicKey(publicKeyBase64);
  const keyLength = pub.keyLength;
  const maxChunk = keyLength - 11;
  const plain = utf8Encode(text);
  const out = [];

  for (let i = 0; i < plain.length; i += maxChunk) {
    const chunk = plain.slice(i, i + maxChunk);
    const psLen = keyLength - chunk.length - 3;
    const em = [0x00, 0x02].concat(randomNonZeroBytes(psLen), [0x00], chunk);
    const c = modPow(bytesToBigInt(em), pub.exponent, pub.modulus);
    out.push.apply(out, toBytes(c, keyLength));
  }
  return base64Encode(out);
}

// PKCS#1 v1.5 解包，兼容 BT 1 与 BT 2，且容忍首字节缺失 0x00。
function pkcs1Unpad(padded) {
  if (padded.length < 3) return null;
  let bt;
  let dataStart;
  if (padded[0] === 0x00) {
    bt = padded[1];
    dataStart = 2;
  } else {
    bt = padded[0];
    dataStart = 1;
  }
  if (bt !== 1 && bt !== 2) return null;
  let sep = -1;
  for (let i = dataStart; i < padded.length; i++) {
    if (padded[i] === 0x00) {
      sep = i;
      break;
    }
  }
  if (sep === -1 || sep + 1 >= padded.length) return null;
  return padded.slice(sep + 1);
}

// RSA 公钥解密（原始幂运算 + PKCS#1 解包），自动分段。
function rsaDecrypt(ciphertextBase64, publicKeyBase64) {
  if (!ciphertextBase64) return '';
  try {
    const pub = parsePublicKey(publicKeyBase64);
    const keyLength = pub.keyLength;
    const cipher = base64Decode(ciphertextBase64);
    const out = [];
    for (let i = 0; i < cipher.length; i += keyLength) {
      const chunk = cipher.slice(i, i + keyLength);
      const m = modPow(bytesToBigInt(chunk), pub.exponent, pub.modulus);
      const unpadded = pkcs1Unpad(toBytes(m, keyLength));
      if (unpadded) out.push.apply(out, unpadded);
    }
    return utf8Decode(out);
  } catch (e) {
    return '';
  }
}

// ---------------------------------------------------------------- UUID

function uuidV4() {
  const hex = [];
  for (let i = 0; i < 256; i++) hex[i] = (i + 0x100).toString(16).slice(1);
  const r = new Array(16);
  for (let i = 0; i < 16; i++) r[i] = Math.floor(Math.random() * 256);
  r[6] = (r[6] & 0x0f) | 0x40;
  r[8] = (r[8] & 0x3f) | 0x80;
  return (
    hex[r[0]] + hex[r[1]] + hex[r[2]] + hex[r[3]] + '-' +
    hex[r[4]] + hex[r[5]] + '-' +
    hex[r[6]] + hex[r[7]] + '-' +
    hex[r[8]] + hex[r[9]] + '-' +
    hex[r[10]] + hex[r[11]] + hex[r[12]] + hex[r[13]] + hex[r[14]] + hex[r[15]]
  );
}

module.exports = {
  utf8Encode: utf8Encode,
  utf8Decode: utf8Decode,
  base64Encode: base64Encode,
  base64Decode: base64Decode,
  hexDecode: hexDecode,
  hexEncode: hexEncode,
  md5Hash: md5Hash,
  aesCbcEncrypt: aesCbcEncrypt,
  aesEcbEncrypt: aesEcbEncrypt,
  rsaEncrypt: rsaEncrypt,
  rsaDecrypt: rsaDecrypt,
  uuidV4: uuidV4,
};
