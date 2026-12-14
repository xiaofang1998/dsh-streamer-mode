'use strict';
// Deterministic, synthetic-only HTML frames for the incremental-diff benchmark.
// No real user content is read or written: every byte below is generated in-process.

function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ['合成', '消息', '用户', '面板', '状态', '增量', '流式', '视图', '更新', '占位', '区块', '渲染', '时间', '主题', '列表', '内容', '模板', '编号', '长度', '差异'];
const REDACTIONS = ['{{USER}}', '{{MSG}}', '{{TITLE}}', '{{TIME}}', '__REDACTED__', 'user-0000'];

function ids(rand, n) {
  let s = '';
  for (let i = 0; i < n; i++) s += Math.floor(rand() * 36).toString(36);
  return s;
}

// Builds an HTML page of roughly `bytes` UTF-8 bytes. Deterministic for a seed.
function syntheticHtml(bytes, seed) {
  const rand = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  let out = '';
  let block = 0;
  out += '<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>合成页面 0000</title></head><body><main id="stream">';
  let len = Buffer.byteLength(out, 'utf8');
  while (len < bytes) {
    const id = String(block).padStart(6, '0');
    const words = Array.from({ length: 14 }, () => pick(WORDS)).join(' ');
    const blockStr = '<section class="item" data-id="s' + ids(rand, 4) + '" data-seq="' + id + '">'
      + '<h2>' + pick(WORDS) + ' ' + id + ' ' + pick(REDACTIONS) + '</h2>'
      + '<p class="meta">' + pick(REDACTIONS) + ' · 2026-01-01T00:00:' + (block % 60).toString().padStart(2, '0') + 'Z</p>'
      + '<p>' + words + '</p></section>';
    out += blockStr;
    len += Buffer.byteLength(blockStr, 'utf8');
    block++;
  }
  out += '</main></body></html>';
  return Buffer.from(out, 'utf8');
}

// Byte-level edits applied to a base frame. Return a new Buffer; never mutates base.
//   middle  replace 48 bytes around the midpoint (large-span frame change)
//   insert  insert 4 KiB at mid+123
//   tail    append 169 bytes at the end
//   head    replace 32 bytes ~1 KiB in (tiny pointer/spotlight attribute near the top)
//   scatter 8 small replacements spread over 10%..90% (timer + status + pointer-like churn)
//   same    identical bytes (no-op; exercises the prefix-only fast path)
function applyEdit(base, kind, seed) {
  const rand = mulberry32(seed);
  const mid = base.length >> 1;
  if (kind === 'middle') {
    const at = mid;
    const ins = Buffer.from('<p>修改 ' + Math.floor(rand() * 1e9).toString(36) + ' 合成差异 ' + 'x'.repeat(20) + '</p>');
    return Buffer.concat([base.subarray(0, at), ins, base.subarray(at + 48)]);
  }
  if (kind === 'insert') {
    const at = mid + 123;
    const junk = syntheticHtml(4096, seed + 1).subarray(0, 4096);
    return Buffer.concat([base.subarray(0, at), junk, base.subarray(at)]);
  }
  if (kind === 'tail') {
    return Buffer.concat([base, Buffer.from('<aside>追加合成尾部 ' + Math.floor(rand() * 1e9).toString(36) + ' {{MSG}} ' + 'y'.repeat(120) + '</aside>')]);
  }
  if (kind === 'head') {
    const at = 1024;
    return Buffer.concat([base.subarray(0, at), Buffer.from('<span data-pointer="512,288" data-spot="1">p</span>'), base.subarray(at + 32)]);
  }
  if (kind === 'scatter') {
    const parts = [];
    let from = 0;
    for (let i = 1; i <= 8; i++) {
      const at = Math.floor(base.length * i / 10);
      parts.push(base.subarray(from, at));
      parts.push(Buffer.from('<i data-tick="' + i + '-' + Math.floor(rand() * 1e9).toString(36) + '">' + (i * 37 % 100) + '</i>'));
      from = at + 16;
    }
    parts.push(base.subarray(from));
    return Buffer.concat(parts);
  }
  if (kind === 'same') return Buffer.from(base);
  throw new Error('unknown edit ' + kind);
}

module.exports = { mulberry32, syntheticHtml, applyEdit };
