//! Byte-level incremental diff for the Streamer Mode 2.5 benchmark.
//!
//! Common prefix + common suffix (never overlapping), zero third-party crates.
//! Two implementations: `naive` (byte loop, the task-9 reference algorithm) and
//! `chunked` (8-byte word comparison, the fastest safe Rust variant here).
//!
//! Modes:
//!   diff_core --version
//!   diff_core --diff <algo> <base> <target>
//!   diff_core --bench <iters> <algo> <base> <target>
//!   diff_core --serve <algo>        (binary length-prefixed request/response)
//!
//! `--serve` protocol, little-endian:
//!   request:  u32 len_a | u32 len_b | a bytes | b bytes
//!   response: one JSON line, flushed
//! On start it prints {"ready":true,...} once.

use std::env;
use std::fs;
use std::hint::black_box;
use std::io::{self, Read, Write};
use std::time::Instant;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Diff {
    prefix: usize,
    suffix: usize,
    a_changed: usize,
    b_changed: usize,
}

#[inline]
fn diff_naive(a: &[u8], b: &[u8]) -> Diff {
    let shared = a.len().min(b.len());
    let mut prefix = 0usize;
    while prefix < shared && a[prefix] == b[prefix] {
        prefix += 1;
    }
    let mut suffix = 0usize;
    let max_suffix = shared - prefix;
    while suffix < max_suffix && a[a.len() - 1 - suffix] == b[b.len() - 1 - suffix] {
        suffix += 1;
    }
    Diff {
        prefix,
        suffix,
        a_changed: a.len() - prefix - suffix,
        b_changed: b.len() - prefix - suffix,
    }
}

#[inline]
fn diff_chunked(a: &[u8], b: &[u8]) -> Diff {
    let shared = a.len().min(b.len());
    let sa = &a[..shared];
    let sb = &b[..shared];

    // Prefix: 8-byte chunks via chunks_exact (one bounds check per chunk, no
    // per-byte bounds checks in the hot loop), then a byte tail for the remainder.
    let mut prefix = 0usize;
    for (x, y) in sa.chunks_exact(8).zip(sb.chunks_exact(8)) {
        if x == y {
            prefix += 8;
        } else {
            let mut j = 0usize;
            while j < 8 && x[j] == y[j] {
                j += 1;
            }
            prefix += j;
            break;
        }
    }
    while prefix < shared && a[prefix] == b[prefix] {
        prefix += 1;
    }

    // Suffix: walk 8-byte chunks backwards inside the window that cannot overlap
    // the prefix, then the short leading remainder from its last byte backwards.
    let max_suffix = shared - prefix;
    let aw = &a[a.len() - max_suffix..];
    let bw = &b[b.len() - max_suffix..];
    let rem = max_suffix % 8;
    let mut suffix = 0usize;
    let mut mismatched = false;
    for (x, y) in aw[rem..].chunks_exact(8).rev().zip(bw[rem..].chunks_exact(8).rev()) {
        if x == y {
            suffix += 8;
        } else {
            let mut j = 7usize;
            while j > 0 && x[j] == y[j] {
                j -= 1;
            }
            suffix += 7 - j;
            mismatched = true;
            break;
        }
    }
    if !mismatched {
        for k in (0..rem).rev() {
            if aw[k] == bw[k] {
                suffix += 1;
            } else {
                break;
            }
        }
    }

    Diff {
        prefix,
        suffix,
        a_changed: a.len() - prefix - suffix,
        b_changed: b.len() - prefix - suffix,
    }
}

fn run_diff(algo: &str, a: &[u8], b: &[u8]) -> Diff {
    match algo {
        "naive" => diff_naive(a, b),
        "chunked" => diff_chunked(a, b),
        other => fail(&format!("unknown algo {other:?}; expected naive or chunked")),
    }
}

fn percentile(sorted: &[u128], p: f64) -> u128 {
    let idx = (((sorted.len() - 1) as f64) * p).round() as usize;
    sorted[idx]
}

fn fail(msg: &str) -> ! {
    eprintln!("diff_core: {msg}");
    std::process::exit(2);
}

fn read_file(path: &str) -> Vec<u8> {
    fs::read(path).unwrap_or_else(|e| fail(&format!("read {path}: {e}")))
}

fn diff_json(algo: &str, a: &[u8], b: &[u8], d: &Diff) -> String {
    format!(
        "{{\"algo\":\"{algo}\",\"prefix\":{},\"suffix\":{},\"a_len\":{},\"b_len\":{},\"a_changed\":{},\"b_changed\":{}}}",
        d.prefix, d.suffix, a.len(), b.len(), d.a_changed, d.b_changed
    )
}

fn bench(iters: usize, algo: &str, base_path: &str, target_path: &str) {
    if iters == 0 {
        fail("iterations must be > 0");
    }
    let base = read_file(base_path);
    let target = read_file(target_path);
    let first = run_diff(algo, &base, &target);
    let mut checksum = 0u64;
    let mut samples: Vec<u128> = Vec::with_capacity(iters);
    for _ in 0..iters {
        let start = Instant::now();
        let d = run_diff(algo, black_box(&base), black_box(&target));
        let elapsed = start.elapsed().as_nanos();
        checksum = checksum.wrapping_add((d.prefix + d.suffix + d.a_changed + d.b_changed) as u64);
        samples.push(elapsed);
        black_box(&d);
    }
    let mut sorted = samples.clone();
    sorted.sort_unstable();
    let median = percentile(&sorted, 0.50);
    let p95 = percentile(&sorted, 0.95);
    let min = sorted[0];
    let mean: u128 = sorted.iter().sum::<u128>() / sorted.len() as u128;
    println!(
        "{{\"algo\":\"{algo}\",\"prefix\":{},\"suffix\":{},\"a_len\":{},\"b_len\":{},\"a_changed\":{},\"b_changed\":{},\"iterations\":{iters},\"median_ns\":{median},\"p95_ns\":{p95},\"min_ns\":{min},\"mean_ns\":{mean},\"checksum\":{checksum}}}",
        first.prefix, first.suffix, base.len(), target.len(), first.a_changed, first.b_changed
    );
}

fn read_exact_or_eof(r: &mut impl Read, buf: &mut [u8]) -> bool {
    let mut filled = 0usize;
    while filled < buf.len() {
        match r.read(&mut buf[filled..]) {
            Ok(0) => return false,
            Ok(n) => filled += n,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => fail(&format!("stdin read: {e}")),
        }
    }
    true
}

fn serve(algo: &str) {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut input = stdin.lock();
    let mut output = stdout.lock();
    let _ = writeln!(output, "{{\"ready\":true,\"algo\":\"{algo}\"}}");
    let _ = output.flush();
    let mut header = [0u8; 8];
    loop {
        if !read_exact_or_eof(&mut input, &mut header) {
            break;
        }
        let a_len = u32::from_le_bytes([header[0], header[1], header[2], header[3]]) as usize;
        let b_len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        let mut a = vec![0u8; a_len];
        let mut b = vec![0u8; b_len];
        if !read_exact_or_eof(&mut input, &mut a) || !read_exact_or_eof(&mut input, &mut b) {
            break;
        }
        let start = Instant::now();
        let d = run_diff(algo, &a, &b);
        let compute_ns = start.elapsed().as_nanos();
        let line = format!(
            "{{\"algo\":\"{algo}\",\"prefix\":{},\"suffix\":{},\"a_len\":{a_len},\"b_len\":{b_len},\"a_changed\":{},\"b_changed\":{},\"compute_ns\":{compute_ns}}}\n",
            d.prefix, d.suffix, d.a_changed, d.b_changed
        );
        if output.write_all(line.as_bytes()).is_err() || output.flush().is_err() {
            break;
        }
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() == 2 && args[1] == "--version" {
        println!("diff_core 2.5.0-bench (rustc {} {})", "1.99.0", std::env::consts::OS);
        return;
    }
    if args.len() == 5 && args[1] == "--diff" {
        let algo = &args[2];
        let a = read_file(&args[3]);
        let b = read_file(&args[4]);
        let d = run_diff(algo, &a, &b);
        println!("{}", diff_json(algo, &a, &b, &d));
        return;
    }
    if args.len() == 6 && args[1] == "--bench" {
        let iters: usize = args[2].parse().unwrap_or_else(|_| fail("iterations must be an integer"));
        bench(iters, &args[3], &args[4], &args[5]);
        return;
    }
    if args.len() == 3 && args[1] == "--serve" {
        serve(&args[2]);
        return;
    }
    fail("usage: diff_core --version | --diff <algo> <base> <target> | --bench <iters> <algo> <base> <target> | --serve <algo>");
}
