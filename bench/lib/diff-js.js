'use strict';
// JS reference implementations of the common-prefix / common-suffix byte diff.
// They return the same four fields as the Rust code in src/main.rs.

// Same algorithm as streamer-mode/lab/rust/diff-core.js (task-9).
function diffNaive(a, b) {
  const shared = Math.min(a.length, b.length);
  let prefix = 0;
  while (prefix < shared && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  const maxSuffix = shared - prefix; // never overlap the prefix
  while (suffix < maxSuffix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  return {
    prefix,
    suffix,
    aLen: a.length,
    bLen: b.length,
    aChanged: a.length - prefix - suffix,
    bChanged: b.length - prefix - suffix,
  };
}

// 4-byte word comparison (little-endian) with a byte tail. This is the honest
// JS best effort: V8 typed-array loads, no Buffer.compare call overhead.
function diffWord32(a, b) {
  const shared = Math.min(a.length, b.length);
  const av = new DataView(a.buffer, a.byteOffset, a.byteLength);
  const bv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let prefix = 0;
  while (prefix + 4 <= shared && av.getUint32(prefix, true) === bv.getUint32(prefix, true)) prefix += 4;
  while (prefix < shared && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  const maxSuffix = shared - prefix;
  while (suffix + 4 <= maxSuffix && av.getUint32(a.length - suffix - 4, true) === bv.getUint32(b.length - suffix - 4, true)) suffix += 4;
  while (suffix < maxSuffix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  return {
    prefix,
    suffix,
    aLen: a.length,
    bLen: b.length,
    aChanged: a.length - prefix - suffix,
    bChanged: b.length - prefix - suffix,
  };
}

// 8-byte word comparison via two 32-bit loads (avoids BigInt allocation).
function diffWord64(a, b) {
  const shared = Math.min(a.length, b.length);
  const av = new DataView(a.buffer, a.byteOffset, a.byteLength);
  const bv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let prefix = 0;
  while (prefix + 8 <= shared
    && av.getUint32(prefix, true) === bv.getUint32(prefix, true)
    && av.getUint32(prefix + 4, true) === bv.getUint32(prefix + 4, true)) prefix += 8;
  while (prefix < shared && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  const maxSuffix = shared - prefix;
  let ai = a.length - 8, bi = b.length - 8;
  while (suffix + 8 <= maxSuffix
    && av.getUint32(ai, true) === bv.getUint32(bi, true)
    && av.getUint32(ai + 4, true) === bv.getUint32(bi + 4, true)) { suffix += 8; ai -= 8; bi -= 8; }
  while (suffix < maxSuffix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  return {
    prefix,
    suffix,
    aLen: a.length,
    bLen: b.length,
    aChanged: a.length - prefix - suffix,
    bChanged: b.length - prefix - suffix,
  };
}

const algorithms = { naive: diffNaive, word32: diffWord32, word64: diffWord64 };

module.exports = { diffNaive, diffWord32, diffWord64, algorithms };
