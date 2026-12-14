# Build and run the task-18 Rust vs JS incremental byte-diff benchmark.
#
# The Rust toolchain used for the recorded numbers lives only in %TEMP%
# (rustc 1.99.0, x86_64-pc-windows-gnu std + rust-mingw, linked with rust-lld).
# No PATH, registry, or system environment variable is changed; RUSTC_BOOTSTRAP
# and the toolchain paths are set for this process only.
#
# Usage (from bench/):
#   pwsh -File .\run.ps1
#   pwsh -File .\run.ps1 -SkipBuild -SkipWasm
#   pwsh -File .\run.ps1 -Quick -ItersScale 0.25
#
# Prerequisite: the temp toolchain described in README.md ('工具链') exists under
# $env:TEMP\rust-v25-toolchain\rustc-1.99.0. Pass -ToolchainDir <dir> to point at
# a copied toolchain root (a directory that contains bin\rustc.exe).
param(
  [string]$ToolchainDir = (Join-Path $env:TEMP 'rust-v25-toolchain'),
  [switch]$SkipBuild,
  [switch]$SkipWasm,
  [switch]$SkipBench,
  [switch]$Quick,
  [double]$ItersScale = 1,
  [string]$Python = 'py'
)
$ErrorActionPreference = 'Stop'
$bench = $PSScriptRoot
$bin = Join-Path $bench 'bin'
$results = Join-Path $bench 'results'
New-Item -ItemType Directory -Force $bin, $results | Out-Null

# Accept either the toolchain root or the parent folder holding rustc-1.99.0.
$tc = if (Test-Path (Join-Path $ToolchainDir 'bin\rustc.exe')) { $ToolchainDir }
      elseif (Test-Path (Join-Path $ToolchainDir 'rustc-1.99.0\bin\rustc.exe')) { Join-Path $ToolchainDir 'rustc-1.99.0' }
      else { $null }
if (-not $SkipBuild) {
  if (-not $tc) {
    throw "Rust toolchain not found under $ToolchainDir. See README.md section 'Toolchain' (or pass -ToolchainDir)."
  }
  $rustc = Join-Path $tc 'bin\rustc.exe'
  $lld = Join-Path $tc 'lib\rustlib\x86_64-pc-windows-msvc\bin\rust-lld.exe'
  $gnu = Join-Path $tc 'lib\rustlib\x86_64-pc-windows-gnu'
  $sc = Join-Path $gnu 'lib\self-contained'
  foreach ($need in @($rustc, $lld, (Join-Path $sc 'crt2.o'), (Join-Path $sc 'libkernel32.a'))) {
    if (-not (Test-Path $need)) { throw "Toolchain is missing $need. See README.md '工具链'." }
  }
  & $rustc --version
  # gnu-lld is unstable on stable rustc: bootstrap flag is process-local only.
  $env:RUSTC_BOOTSTRAP = '1'
  $exe = Join-Path $bin 'diff_core.exe'
  $rustcArgs = @(
    '--edition', '2021', '--target', 'x86_64-pc-windows-gnu',
    '-C', 'opt-level=3', '-C', 'lto=fat', '-C', 'codegen-units=1', '-C', 'panic=abort', '-C', 'strip=symbols',
    '-C', "linker=$lld", '-C', 'linker-flavor=gnu-lld', '-Z', 'unstable-options',
    '-C', "link-arg=-L$sc", '-C', ('link-arg=-L' + (Join-Path $gnu 'lib')), '-C', ('link-arg=' + (Join-Path $sc 'crt2.o')),
    '-o', $exe, (Join-Path $bench 'src\main.rs')
  )
  & $rustc @rustcArgs
  if ($LASTEXITCODE -ne 0) { throw "rustc failed: $LASTEXITCODE" }
  Get-Item $exe | ForEach-Object { "built $($_.Name) $($_.Length) bytes" }
  if (-not $SkipWasm) {
    $wasmStd = Join-Path $tc 'lib\rustlib\wasm32-unknown-unknown'
    if (Test-Path $wasmStd) {
      $wasm = Join-Path $bin 'diff_core.wasm'
      $wasmArgs = @('--edition', '2021', '--target', 'wasm32-unknown-unknown', '-C', 'opt-level=3', '-C', 'lto=fat', '-C', 'codegen-units=1', '-C', 'panic=abort', '--crate-type', 'cdylib', '-o', $wasm, (Join-Path $bench 'src\wasm.rs'))
      & $rustc @wasmArgs
      if ($LASTEXITCODE -ne 0) { throw "rustc wasm failed: $LASTEXITCODE" }
      Get-Item $wasm | ForEach-Object { "built $($_.Name) $($_.Length) bytes" }
    } else {
      Write-Host 'wasm32 std not present in toolchain; skipping wasm build.'
    }
  }
}

if (-not $SkipBench) {
  Push-Location $bench
  try {
    $benchArgs = @('bench.js', '--out', (Join-Path $results 'results.json'))
    if ($Quick) { $benchArgs += '--quick' }
    if ($ItersScale -ne 1) { $benchArgs += @('--iters-scale', [string]$ItersScale) }
    & node @benchArgs
    if ($LASTEXITCODE -ne 0) { throw "bench.js failed: $LASTEXITCODE" }
    if ((Test-Path (Join-Path $bin 'diff_core.wasm')) -and -not $SkipWasm -and -not $Quick) {
      & node wasm-bench.js --out (Join-Path $results 'wasm.json')
      if ($LASTEXITCODE -ne 0) { throw "wasm-bench.js failed: $LASTEXITCODE" }
    }
    & $Python analyze.py
    if ($LASTEXITCODE -ne 0) { throw "analyze.py failed: $LASTEXITCODE" }
  } finally { Pop-Location }
}
