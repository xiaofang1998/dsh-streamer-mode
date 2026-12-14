# Rebuild the temporary Rust 1.99.0 toolchain the task-18 benchmark was built with.
# Everything stays under $ToolchainDir (default %TEMP%\rust-v25-toolchain).
# No PATH, registry, or system environment variable is modified.
#
# It assembles an x86_64-pc-windows-msvc rustc with the x86_64-pc-windows-gnu
# std + rust-mingw components (plus optional wasm32 std) from the official
# 1.99.0 distribution, because this host has no MSVC linker / Windows SDK.
#
# Usage: pwsh -File .\setup-toolchain.ps1
#        pwsh -File .\setup-toolchain.ps1 -ToolchainDir D:\tmp\rust-v25 -SkipWasm
param(
  [string]$ToolchainDir = (Join-Path $env:TEMP 'rust-v25-toolchain'),
  [string]$Python = 'py',
  [switch]$SkipWasm
)
$ErrorActionPreference = 'Stop'
$baseUrl = 'https://static.rust-lang.org/dist/2026-10-01'
$dl = Join-Path $ToolchainDir '_downloads'
$ex = Join-Path $ToolchainDir '_extract'
New-Item -ItemType Directory -Force $dl, $ex | Out-Null
$tc = Join-Path $ToolchainDir 'rustc-1.99.0'
if (Test-Path (Join-Path $tc 'bin\rustc.exe')) {
  Write-Host "toolchain already present at $tc"
  exit 0
}
$archives = @(
  @{ key='rustc';    name='rustc-1.99.0-x86_64-pc-windows-msvc.tar.xz';       sha='20fed82e629c1ed145f9e9bdee9aad65e790d4237a49bcfc61221eda69e35b14' },
  @{ key='std-msvc'; name='rust-std-1.99.0-x86_64-pc-windows-msvc.tar.xz';   sha='adadeafff137a7610884696912b853d4de259c4299ab035b66661e2e0f923ff0' },
  @{ key='std-gnu';  name='rust-std-1.99.0-x86_64-pc-windows-gnu.tar.xz';    sha='a2382bf189d5621e09db647da419a8e1d4c604d60941cb116da00ce34042b1dd' },
  @{ key='mingw';    name='rust-mingw-1.99.0-x86_64-pc-windows-gnu.tar.xz';  sha='ad2b4b41362a99a86e20a8dbcec4be81b99f2d507f6408a72c7a139bc1919080' }
)
if (-not $SkipWasm) {
  $archives += @{ key='wasm-std'; name='rust-std-1.99.0-wasm32-unknown-unknown.tar.xz'; sha='b760b0c9b08a6843c05de0098bd6802e23178ff473c4715ae57c1d679125bf22' }
}
foreach ($a in $archives) {
  $p = Join-Path $dl $a.name
  if (-not (Test-Path $p)) {
    Write-Host "downloading $($a.name)"
    Invoke-WebRequest -Uri ($baseUrl + '/' + $a.name) -OutFile $p -UseBasicParsing -TimeoutSec 600
  }
  $got = (Get-FileHash $p -Algorithm SHA256).Hash.ToLower()
  if ($got -ne $a.sha) { throw "SHA-256 mismatch for $($a.name): $got" }
  $dest = Join-Path $ex $a.key
  if (-not (Test-Path $dest)) {
    New-Item -ItemType Directory -Force $dest | Out-Null
    # Windows tar lacks an xz filter on this host; Python's tarfile has lzma built in.
    & $Python -c "import tarfile,sys; tarfile.open(sys.argv[1],'r:xz').extractall(sys.argv[2])" $p $dest
    if ($LASTEXITCODE -ne 0) { throw "extract failed for $($a.name)" }
  }
}
function Copy-Tree([string]$src, [string]$dst) {
  New-Item -ItemType Directory -Force $dst | Out-Null
  robocopy $src $dst /E /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed ($LASTEXITCODE): $src -> $dst" }
}
# rustc component: <archive>/rustc/* becomes the toolchain root.
$rustcRoot = Get-ChildItem (Join-Path $ex 'rustc') -Directory | Select-Object -First 1
Copy-Tree (Join-Path $rustcRoot.FullName 'rustc') $tc
# target std / mingw libs are merged into lib/rustlib/<target>.
function Install-Target([string]$key, [string]$target, [string]$inner) {
  $root = Get-ChildItem (Join-Path $ex $key) -Directory | Select-Object -First 1
  $src = Join-Path $root.FullName $inner
  $dst = Join-Path $tc ('lib\rustlib\' + $target)
  if (-not (Test-Path $src)) { throw "missing $src" }
  Copy-Tree $src $dst
}
Install-Target 'std-msvc' 'x86_64-pc-windows-msvc' 'rust-std-x86_64-pc-windows-msvc\lib\rustlib\x86_64-pc-windows-msvc'
Install-Target 'std-gnu'  'x86_64-pc-windows-gnu'  'rust-std-x86_64-pc-windows-gnu\lib\rustlib\x86_64-pc-windows-gnu'
Install-Target 'mingw'    'x86_64-pc-windows-gnu'  'rust-mingw\lib\rustlib\x86_64-pc-windows-gnu'
if (-not $SkipWasm) {
  Install-Target 'wasm-std' 'wasm32-unknown-unknown' 'rust-std-wasm32-unknown-unknown\lib\rustlib\wasm32-unknown-unknown'
}
& (Join-Path $tc 'bin\rustc.exe') --version
Write-Host "toolchain ready at $tc"
