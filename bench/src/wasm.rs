//! wasm32-unknown-unknown probe for the incremental byte diff.
//!
//! Optional experiment: can Rust run in-process inside Node via WebAssembly,
//! without a subprocess? Same prefix/suffix algorithm as src/main.rs `chunked`.
//!
//! Exports: memory (cdylib default), wasm_alloc, wasm_dealloc, diff.
//! diff returns 0 and writes [prefix, suffix, a_changed, b_changed] as u32
//! (little-endian) into `out`. Inputs are raw wasm linear memory pointers.

use std::alloc::{alloc, dealloc, Layout};

#[no_mangle]
pub extern "C" fn wasm_alloc(len: usize) -> *mut u8 {
    unsafe { alloc(Layout::from_size_align_unchecked(len.max(1), 8)) }
}

#[no_mangle]
pub extern "C" fn wasm_dealloc(ptr: *mut u8, len: usize) {
    unsafe { dealloc(ptr, Layout::from_size_align_unchecked(len.max(1), 8)) }
}

#[no_mangle]
pub extern "C" fn diff(
    aptr: *const u8,
    alen: usize,
    bptr: *const u8,
    blen: usize,
    out: *mut u32,
) -> u32 {
    let a = unsafe { std::slice::from_raw_parts(aptr, alen) };
    let b = unsafe { std::slice::from_raw_parts(bptr, blen) };
    let shared = a.len().min(b.len());
    let sa = &a[..shared];
    let sb = &b[..shared];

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

    unsafe {
        *out = prefix as u32;
        *out.add(1) = suffix as u32;
        *out.add(2) = (a.len() - prefix - suffix) as u32;
        *out.add(3) = (b.len() - prefix - suffix) as u32;
    }
    0
}
