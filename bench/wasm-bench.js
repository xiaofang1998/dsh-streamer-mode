'use strict';
// Optional in-process probe: the same chunked diff compiled to wasm32-unknown-unknown.
// Measures (a) copy both frames into wasm linear memory + diff, (b) diff only on
// preloaded buffers. Reads the synthetic .data files produced by bench.js.
// Usage: node wasm-bench.js [--wasm bin/diff_core.wasm] [--out results/wasm.json]

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { syntheticHtml, applyEdit } = require('./lib/synthetic.js');
const { diffNaive } = require('./lib/diff-js.js');

const here = __dirname;
const argv = process.argv.slice(2);
function arg(name, fallback) { const i = argv.indexOf(name); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback; }
const wasmPath = path.resolve(arg('--wasm', path.join(here, 'bin', 'diff_core.wasm')));
const outFile = path.resolve(arg('--out', path.join(here, 'results', 'wasm.json')));
const dataDir = path.join(here, '.data');
const sizes = [65536, 524288, 2097152, 8388608];
const edits = ['middle', 'insert', 'tail', 'head', 'scatter', 'same'];
const BASE_ITERS = { 65536: 600, 524288: 200, 2097152: 80, 8388608: 30 };

function summarize(samples) {
  const s = samples.slice().sort((x, y) => x - y);
  const sum = s.reduce((a, b) => a + b, 0);
  const p = (q) => Math.round(s[Math.round((s.length - 1) * q)]);
  return { n: s.length, medianNs: p(0.5), p95Ns: p(0.95), minNs: s[0], meanNs: Math.round(sum / s.length) };
}

async function main() {
  const bytes = fs.readFileSync(wasmPath);
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const ex = instance.exports;
  if (!ex.memory || !ex.diff || !ex.wasm_alloc) throw new Error('unexpected wasm exports: ' + Object.keys(ex));
  const maxLen = Math.max(...sizes) + 65536;
  const ptrA = ex.wasm_alloc(maxLen);
  const ptrB = ex.wasm_alloc(maxLen);
  const outPtr = ex.wasm_alloc(16);
  if (!ptrA || !ptrB || !outPtr) throw new Error('wasm alloc failed');
  const mem = new Uint8Array(ex.memory.buffer);
  const outView = new Uint32Array(ex.memory.buffer, outPtr, 4);
  const results = { generatedAt: new Date().toISOString(), wasm: wasmPath, wasmBytes: bytes.length, node: process.version, cases: [], allIdentical: true };
  const failInfo = [];

  for (const size of sizes) {
    for (const edit of edits) {
      const tag = size + '-' + edit;
      let a = path.join(dataDir, tag + '-base.bin'), b = path.join(dataDir, tag + '-target.bin');
      if (!fs.existsSync(a) || !fs.existsSync(b)) {
        fs.mkdirSync(dataDir, { recursive: true });
        const base = syntheticHtml(size, 1000 + size);
        fs.writeFileSync(a, base); fs.writeFileSync(b, applyEdit(base, edit, 2000 + size));
      }
      const ba = fs.readFileSync(a), bb = fs.readFileSync(b);
      if (ba.length > maxLen || bb.length > maxLen) throw new Error('buffer beyond wasm allocation: ' + tag);
      const expected = diffNaive(ba, bb);
      const iters = Math.max(5, BASE_ITERS[size] || 30);

      // preload once (outside timing) for the call-only measurement
      mem.set(ba, ptrA); mem.set(bb, ptrB);
      let rc = ex.diff(ptrA, ba.length, ptrB, bb.length, outPtr);
      const got = [outView[0], outView[1], outView[2], outView[3]];
      const ok = rc === 0 && got[0] === expected.prefix && got[1] === expected.suffix && got[2] === expected.aChanged && got[3] === expected.bChanged;
      if (!ok) { results.allIdentical = false; failInfo.push({ tag, where: 'initial', got, expected }); }

      const callSamples = [];
      for (let i = 0; i < iters; i++) {
        const t0 = process.hrtime.bigint();
        ex.diff(ptrA, ba.length, ptrB, bb.length, outPtr);
        callSamples.push(Number(process.hrtime.bigint() - t0));
        if (outView[0] !== expected.prefix || outView[1] !== expected.suffix) { results.allIdentical = false; failInfo.push({ tag, where: 'callOnly', i, got: [...outView], expected }); }
      }
      for (let i = 0; i < 3; i++) ex.diff(ptrA, ba.length, ptrB, bb.length, outPtr);

      const copySamples = [];
      for (let i = 0; i < iters; i++) {
        const t0 = process.hrtime.bigint();
        mem.set(ba, ptrA); mem.set(bb, ptrB);
        ex.diff(ptrA, ba.length, ptrB, bb.length, outPtr);
        copySamples.push(Number(process.hrtime.bigint() - t0));
        if (outView[0] !== expected.prefix || outView[1] !== expected.suffix) { results.allIdentical = false; failInfo.push({ tag, where: 'copyAndDiff', i, got: [...outView], expected }); }
      }
      const copyOnlySamples = [];
      for (let i = 0; i < iters; i++) {
        const t0 = process.hrtime.bigint();
        mem.set(ba, ptrA); mem.set(bb, ptrB);
        copyOnlySamples.push(Number(process.hrtime.bigint() - t0));
      }

      const row = { case: tag, size, edit, iters, identical: ok, callOnly: summarize(callSamples), copyAndDiff: summarize(copySamples), copyOnly: summarize(copyOnlySamples) };
      results.cases.push(row);
      console.log(tag, 'ok=' + ok, 'call=' + row.callOnly.medianNs, 'copy+diff=' + row.copyAndDiff.medianNs, 'copyOnly=' + row.copyOnly.medianNs);
    }
  }
  results.failInfo = failInfo.slice(0, 5);
  if (failInfo.length) console.log('FAILINFO', JSON.stringify(results.failInfo));
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2) + '\n');
  console.log('ALL_IDENTICAL=' + results.allIdentical + ' results=' + outFile);
  if (!results.allIdentical) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });