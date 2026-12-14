'use strict';
// Synthetic-only Rust vs JS incremental byte-diff benchmark for DSH Streamer Mode 2.5.
// Usage: node bench.js [--quick] [--iters-scale 1] [--rust <path>] [--out <path>]
//
// It generates deterministic synthetic HTML frames (no real content), measures the
// JS and Rust prefix/suffix diff implementations, checks output equality, and
// measures the cost of the surrounding frame pipeline for context.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');
const { syntheticHtml, applyEdit, mulberry32 } = require('./lib/synthetic.js');
const { algorithms } = require('./lib/diff-js.js');

const here = __dirname;
const argv = process.argv.slice(2);
function arg(name, fallback) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
}
const rustBin = path.resolve(arg('--rust', path.join(here, 'bin', process.platform === 'win32' ? 'diff_core.exe' : 'diff_core')));
const outFile = path.resolve(arg('--out', path.join(here, 'results', 'results.json')));
const dataDir = path.join(here, '.data');
const quick = argv.includes('--quick');
const scale = Number(arg('--iters-scale', '1')) || 1;

const SIZES = quick ? [65536, 524288] : [65536, 524288, 2097152, 8388608];
const EDITS = ['middle', 'insert', 'tail', 'head', 'scatter', 'same'];
const BASE_ITERS = { 65536: 600, 524288: 200, 2097152: 80, 8388608: 30 };
const SPAWN_ROUNDS = quick ? 5 : 11;
const SIDECAR_ROUNDS = { 65536: 30, 524288: 15, 2097152: 8, 8388608: 3 };

function pct(sorted, p) {
  return sorted[Math.round((sorted.length - 1) * p)];
}
function summarize(samplesNs) {
  const s = samplesNs.slice().sort((x, y) => x - y);
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    n: s.length,
    medianNs: Math.round(pct(s, 0.50)),
    p95Ns: Math.round(pct(s, 0.95)),
    minNs: s[0],
    meanNs: Math.round(sum / s.length),
  };
}

function benchJs(fn, a, b, iters) {
  for (let i = 0; i < 5; i++) fn(a, b);
  const first = fn(a, b);
  let checksum = 0;
  const samples = new Array(iters);
  for (let i = 0; i < iters; i++) {
    const t0 = process.hrtime.bigint();
    const d = fn(a, b);
    samples[i] = Number(process.hrtime.bigint() - t0);
    checksum = (checksum + d.prefix + d.suffix + d.aChanged + d.bChanged) % 4294967296;
  }
  return { ...summarize(samples), checksum, first };
}

function runRustBench(algo, iters, basePath, targetPath) {
  const r = spawnSync(rustBin, ['--bench', String(iters), algo, basePath, targetPath], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw new Error('rust bench spawn failed: ' + r.error.message);
  if (r.status !== 0) throw new Error('rust bench exit ' + r.status + ': ' + (r.stderr || '').trim());
  return JSON.parse(r.stdout.trim());
}

function runRustDiff(algo, basePath, targetPath) {
  const r = spawnSync(rustBin, ['--diff', algo, basePath, targetPath], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw new Error('rust diff spawn failed: ' + r.error.message);
  if (r.status !== 0) throw new Error('rust diff exit ' + r.status + ': ' + (r.stderr || '').trim());
  return JSON.parse(r.stdout.trim());
}

function sameDiff(js, rust) {
  return js.prefix === rust.prefix && js.suffix === rust.suffix
    && js.aChanged === rust.a_changed && js.bChanged === rust.b_changed
    && js.aLen === rust.a_len && js.bLen === rust.b_len;
}

// ---- persistent sidecar: binary length-prefixed frames over stdin/stdout -----
function startSidecar(algo) {
  return new Promise((resolve, reject) => {
    const child = spawn(rustBin, ['--serve', algo], { stdio: ['pipe', 'pipe', 'inherit'] });
    let buf = '';
    let ready = false;
    const waiters = [];
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
        if (!ready) {
          const hello = JSON.parse(line);
          if (!hello.ready) return reject(new Error('sidecar did not say ready'));
          ready = true;
          resolve(api);
          continue;
        }
        const waiter = waiters.shift();
        if (waiter) waiter(line);
      }
    });
    child.once('error', reject);
    child.once('exit', (code) => { for (const w of waiters.splice(0)) w(null); if (!ready) reject(new Error('sidecar exited ' + code)); });
    const api = {
      child,
      diff(a, b) {
        return new Promise((resolve1) => {
          const header = Buffer.allocUnsafe(8);
          header.writeUInt32LE(a.length, 0);
          header.writeUInt32LE(b.length, 4);
          const t0 = process.hrtime.bigint();
          waiters.push((line) => {
            const roundTripNs = Number(process.hrtime.bigint() - t0);
            if (line == null) return resolve1({ error: 'sidecar closed' });
            const d = JSON.parse(line);
            resolve1({ ...d, roundTripNs });
          });
          child.stdin.write(header);
          child.stdin.write(a);
          child.stdin.write(b);
        });
      },
      close() { try { child.stdin.end(); child.kill(); } catch {} },
    };
  });
}

async function benchSidecar(sc, a, b, rounds) {
  const first = await sc.diff(a, b);
  if (first.error) throw new Error('sidecar: ' + first.error);
  const rt = [], compute = [];
  for (let i = 0; i < rounds; i++) {
    const d = await sc.diff(a, b);
    if (d.error) throw new Error('sidecar: ' + d.error);
    rt.push(d.roundTripNs);
    compute.push(d.compute_ns);
  }
  return { roundTrip: summarize(rt), compute: summarize(compute), first };
}

// ---- correctness: edge cases + fuzz through the sidecar ---------------------
async function correctness(rustSidecars) {
  const edges = [
    ['empty', Buffer.alloc(0), Buffer.alloc(0)],
    ['empty-one', Buffer.alloc(0), Buffer.from('x')],
    ['one-empty', Buffer.from('x'), Buffer.alloc(0)],
    ['equal-1', Buffer.from('a'), Buffer.from('a')],
    ['equal-7', Buffer.from('abcdefg'), Buffer.from('abcdefg')],
    ['equal-8', Buffer.from('abcdefgh'), Buffer.from('abcdefgh')],
    ['equal-9', Buffer.from('abcdefghi'), Buffer.from('abcdefghi')],
    ['prefix-overlap', Buffer.from('aaaa'), Buffer.from('aaa')],
    ['prefix-overlap2', Buffer.from('aaaaaaaab'), Buffer.from('aaaaaaaac')],
    ['suffix-only', Buffer.from('xabcdefgh'), Buffer.from('yabcdefgh')],
    ['full-replace', Buffer.from('abcdefghij'), Buffer.from('klmnopqrst')],
    ['insert-1', Buffer.from('abcdefghijklmnop'), Buffer.concat([Buffer.from('abcdefg'), Buffer.from('X'), Buffer.from('hijklmnop')])],
    ['delete-1', Buffer.from('abcdefghijklmnop'), Buffer.from('abcdefgijklmnop')],
    ['zeros', Buffer.alloc(64), Buffer.concat([Buffer.alloc(30), Buffer.from([1,2,3]), Buffer.alloc(31)])],
  ];
  const results = { edgeCases: edges.length, edges: [], fuzz: { cases: 0, mismatches: 0 } };
  const jsNames = Object.keys(algorithms);
  for (const [name, a, b] of edges) {
    for (const algo of ['naive', 'chunked']) {
      const r = await rustSidecars[algo].diff(a, b);
      for (const jn of jsNames) {
        const j = algorithms[jn](a, b);
        if (!sameDiff(j, r)) { results.edges.push({ name, algo, js: jn, ok: false }); }
      }
    }
  }
  results.edgesOk = results.edges.length === 0;
  const rand = mulberry32(0xC0FFEE);
  for (let k = 0; k < 500; k++) {
    const la = Math.floor(rand() * 600);
    const lb = Math.floor(rand() * 600);
    const a = Buffer.alloc(la), b = Buffer.alloc(lb);
    for (let i = 0; i < la; i++) a[i] = Math.floor(rand() * 8);
    for (let i = 0; i < lb; i++) b[i] = Math.floor(rand() * 8);
    // give many pairs a shared prefix and/or suffix
    const p = Math.min(la, lb, Math.floor(rand() * 80));
    for (let i = 0; i < p; i++) b[i] = a[i];
    const s = Math.min(la, lb - p, Math.floor(rand() * 80));
    for (let i = 0; i < s; i++) b[lb - 1 - i] = a[la - 1 - i];
    for (const algo of ['naive', 'chunked']) {
      const r = await rustSidecars[algo].diff(a, b);
      for (const jn of jsNames) {
        const j = algorithms[jn](a, b);
        if (!sameDiff(j, r)) results.fuzz.mismatches++;
      }
    }
    results.fuzz.cases++;
  }
  return results;
}

// ---- surrounding pipeline cost (context for the prompt: is diff the bottleneck?)
function pipelineCosts(sizes, scale) {
  const out = [];
  for (const size of sizes) {
    const base = syntheticHtml(size, 1000 + size);
    const markup = base.toString('utf8');
    const css = Array.from({ length: 200 }, (_, i) => `.item[data-seq="${String(i).padStart(6, '0')}"]{color:#123456;padding:4px 6px;border:1px solid #dde}`).join('\n');
    const frame = { markup, css, w: 1280, h: 720, htmlAttrs: [['lang', 'zh']], bodyAttrs: [['class', 'dark']] };
    let json;
    const iters = Math.max(5, Math.round({ 65536: 20, 524288: 12, 2097152: 8, 8388608: 4 }[size] * scale));
    for (let i = 0; i < 2; i++) json = JSON.stringify(frame);
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < iters; i++) json = JSON.stringify(frame);
    const stringifyNs = Number(process.hrtime.bigint() - t0) / iters;
    const t1 = process.hrtime.bigint();
    let b64;
    for (let i = 0; i < iters; i++) b64 = Buffer.from(json, 'utf8').toString('base64');
    const base64Ns = Number(process.hrtime.bigint() - t1) / iters;
    const t2 = process.hrtime.bigint();
    let back;
    for (let i = 0; i < iters; i++) back = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    const decodeNs = Number(process.hrtime.bigint() - t2) / iters;
    out.push({
      size, markupBytes: base.length, jsonBytes: Buffer.byteLength(json, 'utf8'),
      jsonStringifyNs: Math.round(stringifyNs), base64EncodeNs: Math.round(base64Ns),
      base64DecodeJsonParseNs: Math.round(decodeNs), decodedMarkupLength: back.markup.length,
    });
  }
  return out;
}

async function main() {
  if (!fs.existsSync(rustBin)) {
    console.error('missing Rust binary: ' + rustBin + '\nbuild it first (see README.md / run.ps1)');
    process.exit(2);
  }
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  let rustVersion = 'n/a';
  try { rustVersion = spawnSync(rustBin, ['--version'], { encoding: 'utf8' }).stdout.trim(); } catch {}
  const results = {
    generatedAt: new Date().toISOString(),
    syntheticOnly: true,
    node: process.version,
    platform: process.platform + ' ' + process.arch,
    cpu: os.cpus()[0] ? os.cpus()[0].model.trim() : 'unknown',
    rustBin,
    rustVersion,
    quick, scale,
    sizes: SIZES, edits: EDITS,
    cases: [],
    correctness: null,
    spawn: [],
    sidecar: { algo: 'chunked', cases: [] },
    pipeline: null,
  };

  const sidecars = { naive: await startSidecar('naive'), chunked: await startSidecar('chunked') };
  try {
    results.correctness = await correctness(sidecars);
    console.log('correctness: edgesOk=' + results.correctness.edgesOk + ' fuzz=' + results.correctness.fuzz.cases + ' mismatches=' + results.correctness.fuzz.mismatches);

    for (const size of SIZES) {
      const base = syntheticHtml(size, 1000 + size);
      for (const edit of EDITS) {
        const target = applyEdit(base, edit, 2000 + size);
        const tag = size + '-' + edit;
        const bp = path.join(dataDir, tag + '-base.bin');
        const tp = path.join(dataDir, tag + '-target.bin');
        fs.writeFileSync(bp, base);
        fs.writeFileSync(tp, target);
        const iters = Math.max(5, Math.round((BASE_ITERS[size] || 30) * scale));

        const js = {};
        for (const name of Object.keys(algorithms)) {
          const r = benchJs(algorithms[name], base, target, iters);
          js[name] = r;
        }
        const rust = {};
        for (const algo of ['naive', 'chunked']) {
          const r = runRustBench(algo, iters, bp, tp);
          rust[algo] = r;
        }
        const ref = js.naive.first;
        const checks = [];
        for (const name of Object.keys(js)) {
          if (js[name].first.prefix !== ref.prefix || js[name].first.suffix !== ref.suffix || js[name].first.aChanged !== ref.aChanged || js[name].first.bChanged !== ref.bChanged) checks.push('js:' + name);
        }
        for (const algo of Object.keys(rust)) {
          if (!(rust[algo].prefix === ref.prefix && rust[algo].suffix === ref.suffix && rust[algo].a_changed === ref.aChanged && rust[algo].b_changed === ref.bChanged && rust[algo].a_len === ref.aLen && rust[algo].b_len === ref.bLen)) checks.push('rust:' + algo);
        }
        const row = {
          case: tag, size, edit, iters,
          aLen: base.length, bLen: target.length,
          prefix: ref.prefix, suffix: ref.suffix, aChanged: ref.aChanged, bChanged: ref.bChanged,
          allIdentical: checks.length === 0,
          js: Object.fromEntries(Object.entries(js).map(([k, v]) => [k, { medianNs: v.medianNs, p95Ns: v.p95Ns, minNs: v.minNs, meanNs: v.meanNs }])),
          rust: Object.fromEntries(Object.entries(rust).map(([k, v]) => [k, { medianNs: v.median_ns, p95Ns: v.p95_ns, minNs: v.min_ns, meanNs: v.mean_ns }])),
          speedup: {
            naive_js_over_rust_naive: Number((js.naive.medianNs / Math.max(1, rust.naive.median_ns)).toFixed(2)),
            naive_js_over_rust_chunked: Number((js.naive.medianNs / Math.max(1, rust.chunked.median_ns)).toFixed(2)),
            word32_js_over_rust_chunked: Number((js.word32.medianNs / Math.max(1, rust.chunked.median_ns)).toFixed(2)),
            word64_js_over_rust_chunked: Number((js.word64.medianNs / Math.max(1, rust.chunked.median_ns)).toFixed(2)),
          },
        };

        // one-shot spawn round trip (what a per-update rust subprocess would cost)
        if (argv.includes('--no-spawn')) {
          // skipped
        } else {
          const sp = [];
          for (let i = 0; i < SPAWN_ROUNDS; i++) {
            const t0 = process.hrtime.bigint();
            const d = runRustDiff('chunked', bp, tp);
            sp.push(Number(process.hrtime.bigint() - t0));
            if (i === 0 && !(d.prefix === ref.prefix && d.suffix === ref.suffix && d.a_changed === ref.aChanged && d.b_changed === ref.bChanged)) row.allIdentical = false;
          }
          results.spawn.push({ case: tag, ...summarize(sp) });
        }

        // persistent sidecar round trip (best realistic way to call Rust per frame)
        const sbr = await benchSidecar(sidecars.chunked, base, target, SIDECAR_ROUNDS[size] || 3);
        if (sbr.first.prefix !== ref.prefix || sbr.first.suffix !== ref.suffix || sbr.first.a_changed !== ref.aChanged || sbr.first.b_changed !== ref.bChanged) row.allIdentical = false;
        results.sidecar.cases.push({ case: tag, ...sbr });

        results.cases.push(row);
        console.log(tag, 'ok=' + row.allIdentical, 'jsNaive=' + js.naive.medianNs, 'rustChunked=' + rust.chunked.median_ns, 'x' + row.speedup.naive_js_over_rust_chunked, 'spawn=' + (results.spawn.at(-1)?.medianNs ?? 'skip'), 'sidecarRT=' + sbr.roundTrip.medianNs);
      }
    }

    results.pipeline = pipelineCosts(SIZES, scale);
    results.allIdentical = results.cases.every((c) => c.allIdentical)
      && results.correctness.edgesOk && results.correctness.fuzz.mismatches === 0;
  } finally {
    for (const sc of Object.values(sidecars)) sc.close();
  }
  results.summary = {
    allIdentical: results.allIdentical,
    cases: results.cases.length,
    bySize: SIZES.map((size) => {
      const rows = results.cases.filter((c) => c.size === size);
      const avg = (f) => Number((rows.reduce((a, r) => a + f(r), 0) / rows.length).toFixed(1));
      const spawnRows = results.spawn.filter((s) => s.case.startsWith(size + '-'));
      const sideRows = results.sidecar.cases.filter((s) => s.case.startsWith(size + '-'));
      return {
        size,
        jsNaiveMedianNsAvg: avg((r) => r.js.naive.medianNs),
        jsWord64MedianNsAvg: avg((r) => r.js.word64.medianNs),
        rustNaiveMedianNsAvg: avg((r) => r.rust.naive.medianNs),
        rustChunkedMedianNsAvg: avg((r) => r.rust.chunked.medianNs),
        spawnMedianNsAvg: spawnRows.length ? Math.round(spawnRows.reduce((a, r) => a + r.medianNs, 0) / spawnRows.length) : null,
        sidecarRoundTripMedianNsAvg: sideRows.length ? Math.round(sideRows.reduce((a, r) => a + r.roundTrip.medianNs, 0) / sideRows.length) : null,
      };
    }),
  };
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2) + '\n');
  console.log('ALL_IDENTICAL=' + results.allIdentical + ' results=' + outFile);
  if (!results.allIdentical) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });
