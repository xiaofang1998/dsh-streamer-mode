# Rust 增量 diff 本地性能实验（task-18）

目标：在 task-9 只跑过 JS 的基础上，真正编译 Rust 的公共前缀/后缀增量 diff，在合成数据上与 JS 比对，量出收益并判断 2.5.0 是否引入。

**结论：2.5.0 不引入 Rust。** 纯计算确实快 11–17 倍，但 diff 在已测的三段序列化成本里只占 7.8–11.9%；把 Rust 接进来的固定成本（每次 spawn 7.5–14 ms，或常驻 sidecar 往返 0.06–11 ms）已经吃掉省下的 0.04–5.2 ms。v2.5 的 pointer / scrollOnly 增量帧本来就不带 markup，不需要做全量 markup diff。

## 数字（run2，六种编辑的中位数）

| 大小 | JS naive | JS word32 | JS word64 | Rust naive | Rust chunked | 一次 spawn | sidecar 往返 | wasm 拷贝+diff | wasm 仅调用 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 64 KiB | 42.6 µs | 30.0 µs | 15.3 µs | 28.3 µs | 3.5 µs | 7.84 ms | 62.3 µs | 6.25 µs | 4.95 µs |
| 512 KiB | 381.6 µs | 249.1 µs | 160.7 µs | 254.5 µs | 27.5 µs | 8.60 ms | 477.9 µs | 61.1 µs | 38.6 µs |
| 2 MiB | 1.39 ms | 745.5 µs | 520.9 µs | 919.3 µs | 83.9 µs | 7.53 ms | 1.62 ms | 353.8 µs | 130.8 µs |
| 8 MiB | 5.61 ms | 3.14 ms | 1.91 ms | 4.09 ms | 420.0 µs | 14.00 ms | 10.98 ms | 1.44 ms | 494.1 µs |

每个格子是 6 种编辑（middle / insert / tail / head / scatter / same）的中位数；逐用例值与 p95/min 见 `results/summary.md`、`results/results.json`。`spawn` 是 `spawnSync` 起一个 Rust 进程做一次 `--diff` 的往返（含读两个文件）；`sidecar 往返` 是常驻进程经 stdin/stdout 传两份原始字节并读回 JSON 的往返；`wasm 拷贝+diff` 含把两份帧拷进 wasm 线性内存，`wasm 仅调用` 是预载后的纯调用。

按大小中位数（run2）：

| 大小 | Rust chunked vs JS naive | vs JS word64 | 省下时间 | spawn 是 JS naive 的 | sidecar 是 JS naive 的 |
|---|---:|---:|---:|---:|---:|
| 64 KiB | 12.2× | 4.4× | 39.1 µs | 184× | 1.46× |
| 512 KiB | 13.9× | 5.8× | 354.1 µs | 22.5× | 1.25× |
| 2 MiB | 16.6× | 6.2× | 1.31 ms | 5.4× | 1.16× |
| 8 MiB | 13.3× | 4.5× | 5.19 ms | 2.5× | 1.96× |

两次整轮运行（run1 在 `results/run1-results.json`，run2 是 `results/results.json`）的比值范围：Rust chunked 相对 JS naive 11.2–17.4×，相对 JS word64 4.1–6.5×，JS naive→JS word64 2.2–2.9×。绝对中位数会随分担机器的其他进程抖动（见下）。

| 大小 | JS naive run1→run2 | Rust chunked run1→run2 | JS word64 run1→run2 |
|---|---:|---:|---:|
| 64 KiB | 61.1 → 42.6 µs | 3.5 → 3.5 µs | 22.8 → 15.3 µs |
| 512 KiB | 431.7 → 381.6 µs | 38.6 → 27.5 µs | 199.4 → 160.7 µs |
| 2 MiB | 1.355 → 1.394 ms | 115.4 → 83.9 µs | 470.9 → 520.9 µs |
| 8 MiB | 6.126 → 5.606 ms | 398.8 → 420.0 µs | 2239.8 → 1908.4 µs |

## 判断：为什么不引入

1. **收益有上限。** 2 MiB 时 JS naive diff 是 1.39 ms；同一台机同一帧的 `JSON.stringify` + base64 编码 + 接收端 base64 解码/JSON.parse 三段合计 12.38 ms（`results/summary.md`：diff 占这三段合计的 11.3%）。还没算 `capture()`、WebView2 里 innerHTML 重排等更贵的部分。即使 Rust 把 diff 降到 0，2 MiB 帧最多省约 1.4 ms。
2. **spawn 太贵。** 一次 `spawnSync` 往返 7.5–14.0 ms，是省下时间的 2.7–200 倍、Rust 纯计算的 33–2239 倍。逐帧起进程直接出局。
3. **常驻 sidecar 也贵。** 把两份原始字节经 stdin/stdout 送进常驻 Rust 进程再取回 JSON：64 KiB 62 µs、512 KiB 478 µs、2 MiB 1.62 ms、8 MiB 10.98 ms，是 Rust 纯计算的 17–26 倍，而且在四个尺寸上都比 JS naive 本身慢 1.16–1.96 倍。即使 sidecar 里的 diff 算得零耗时，光是送帧也赢不了 JS naive。
4. **wasm 是不新起进程的可行方案，但省得很少。** 本机没有 MSVC 构建链，NAPI 原生 addon 走不通；wasm32 版把两份帧拷进线性内存后：2 MiB 为 354 µs，比 JS word64 的 521 µs 省 0.17 ms（约为同帧三段序列化成本 12.38 ms 的 1.4%）；比 JS naive 省 1.04 ms。代价是 108,529 B 的 `diff_core.wasm`、加载/分配/拷贝代码和一层新的错误边界。
5. **纯 JS 就有便宜替代。** 新写的 `word64`（DataView 每次比 4/8 字节，约 30 行）比 naive 快 2.2–2.9×（2 MiB 1.39→0.52 ms），不用新语言、新构建链。要省时间先考虑它，而不是 Rust。
6. **v2.5 的增量帧不走全量 markup。** 计划里的 pointer 位置可与 `scrollOnly` 搭配发送（`frame.pointer` + `scrollOnly:[]`），viewer 的 `applyScrollOnly` 只改滚动；这类帧不带 markup，也就没有全量 markup diff 可算。真正能省帧成本的是少发 markup（协议层增量），不是换语言算 diff。

## 算法与数据

- 算法同 task-9：`prefix` = 最长公共前缀；`suffix` = 从末尾起的最长公共后缀，且 `suffix ≤ min(len) − prefix` 不越过前缀；输出 `prefix`、`suffix`、`a_changed = len(a)−prefix−suffix`、`b_changed = len(b)−prefix−suffix`。
- Rust（`src/main.rs`）：`naive` 是 task-9 的逐字节循环；`chunked` 用 `chunks_exact(8)` 逐 8 字节比较，尾部逐字节，后缀从不越过前缀的窗口里倒着按 8 字节块比。`--bench <iters> <algo> <base> <target>`、`--diff`、`--serve <algo>`（二进制长度前缀协议）。`src/wasm.rs` 是同一 `chunked` 的 wasm32 导出版。
- JS（`lib/diff-js.js`）：`naive` 是 task-9 的 `diff-core.js` 同算法；`word32` / `word64` 是 DataView 的 32/64 位比较变体（同一语义，只用于检验“Rust 优势是不是 JS 循环写得差”）。
- 合成数据（`lib/synthetic.js`）：mulberry32 定种子生成的中文合成 HTML，不读任何真实会话。大小 64 KiB / 512 KiB / 2 MiB / 8 MiB（8 MiB 是压力点；HTTP body 上限 12,000,000 字符）。6 种编辑：`middle`（中点替换 48 B）、`insert`（中点 +123 插 4 KiB）、`tail`（尾附 169 B）、`head`（1024 字节处替换 32 B，模拟顶部 pointer/spotlight 属性）、`scatter`（10%–90% 处 8 个小替换）、`same`（完全相同）。
- 每次迭代用 `hrtime.bigint()` / `Instant::now()` 单独计时；每用例预热后跑 600 / 200 / 80 / 30 次（按大小），报中位数、p95、min、mean；spawn 每用例 11 轮，sidecar 每用例 30/15/8/3 轮。
- 周边链路（`pipeline`）：同帧的 JSON.stringify、base64 编码、base64 解码+JSON.parse 循环均值；不下结论为端到端，只作占比参照。

## 正确性（已测）

- 24 个主用例：JS 3 个实现与 Rust 2 个实现的 prefix/suffix/a_changed/b_changed（及 a_len/b_len）全部一致（`allIdentical=true`）。
- 14 个边界：空/单字节/长度不等/前缀后缀在边界相接（`aaaa` vs `aaa`）、全替换、插删 1 字节、零字节等。
- 500 对随机模糊：随机长度 0–600、共享前缀/后缀、随机字节；Rust 两个实现与 JS 三个实现 0 mismatch。
- wasm32：24/24 用例输出一致（`results/wasm.json`）。
- 另外 `--serve` 每次响应带 `compute_ns`，并与 bench 的 pure 中位数同量级（如 64 KiB 3.8 µs），说明量到的确实是 diff 计算。

## 工具链（临时、未改系统）

本机原来没有 rustc/cargo/link.exe/Windows SDK。本次用到的 `rustc 1.99.0 (b940084d7 2026-09-28)` 来自本机 `%LOCALAPPDATA%\puccinialin\...\Cache` 里已有的 msvc 工具链，整份复制到了 `%TEMP%\rust-v25-toolchain\rustc-1.99.0`，再从官方 1.99.0 分发包（`https://static.rust-lang.org/dist/2026-10-01/`，SHA-256 与工具链自带 manifest 的 xz_hash 一致）补了：

- `rust-std-1.99.0-x86_64-pc-windows-gnu.tar.xz`（28,385,812 B，sha256 `a2382bf189d5621e09db647da419a8e1d4c604d60941cb116da00ce34042b1dd`）
- `rust-mingw-1.99.0-x86_64-pc-windows-gnu.tar.xz`（5,493,568 B，sha256 `ad2b4b41362a99a86e20a8dbcec4be81b99f2d507f6408a72c7a139bc1919080`）
- `rust-std-1.99.0-wasm32-unknown-unknown.tar.xz`（23,152,600 B，sha256 `b760b0c9b08a6843c05de0098bd6802e23178ff473c4715ae57c1d679125bf22`）
- 以及 `rustc` / `rust-std` 的 msvc 组件（供从零重建，`setup-toolchain.ps1` 用）

链接：msvc 目标缺 `kernel32.lib` 等（没有 Windows SDK），所以编 `--target x86_64-pc-windows-gnu`，用工具链自带的 `rust-lld.exe`（`-C linker-flavor=gnu-lld`，stable 上需 `-Z unstable-options`，只对编译进程设 `RUSTC_BOOTSTRAP=1`），加 `-L ...\x86_64-pc-windows-gnu\lib\self-contained` 并显式带上 `crt2.o`（否则 `mainCRTStartup` 未定义）。`-C opt-level=3 -C lto=fat -C codegen-units=1 -C panic=abort -C strip=symbols`。Windows 自带 tar 没有 xz 过滤器，用 Python `tarfile` 的 lzma 解压。全程只写 `%TEMP%`，没有改 PATH、注册表或系统环境变量。

`setup-toolchain.ps1` 可从零重建这份工具链并校验 SHA-256（已在本机另一个临时目录跑通）；`run.ps1 -ToolchainDir <dir>` 可指向任意一份。

## 已测范围与未测 / 问题

已测：上表全部数字；24 主用例 + 14 边界 + 500 模糊 + wasm 24 的一致性；两次几乎相同的整轮运行；单机 Windows x64（AMD Ryzen 5 5600X，12 逻辑核，Node v24.19.0，Rust 1.99.0）。

未测 / 局限：
- 没有测真实 DSH `capture()`、WebView2 的 innerHTML/布局重排、HTTP 往返和整条真实帧链路的端到端耗时；`pipeline` 只是三段序列化的同机参照，真链接口按 v2.5 还在别的任务里改。
- 机器同时有其他代理的 Playwright/Chrome 测试，中位数抖动可达 ±30%（两次整轮已给出）；没有做 CPU pinning，也没有 profiler 计数，limiter 是按“扫描字节数 × 单位时间”推断的（Rust chunked 8 MiB ≈ 16.8 MB / 420 µs ≈ 40 GB/s，接近缓存带宽；JS naive 约 0.66 ns/B，像 JIT 循环限制），未用 perf/CPU profile 证实。
- `word32`/`word64` 是这次新写的 JS 变体，只做了 fuzz 与输出一致检查，没有 code review，也没有进产品代码。
- 只有一台机、一个 Node 版本；没有测旧 Node、32 位或其它 CPU。
- 工具链是手工拼的 GNU 目标（`RUSTC_BOOTSTRAP=1` + `gnu-lld`）。若真引入 Rust，这笔构建/维护成本要另算；`cargo build` 未实测（`Cargo.toml` 仅说明包结构，实际用 rustc 直编）。
- 8 MiB 是压力尺寸，不代表日常会话；8 MiB 的 wasm/序列化数字更长，不改变判断。

## 文件与复现

```text
bench/
  README.md                 本报告
  bench.js                  合成数据 + JS/Rust 纯计算 + spawn + sidecar + pipeline 主基准
  wasm-bench.js             wasm32 in-process 对照（含拷贝/仅调用）
  analyze.py                由 results/*.json 生成 results/summary.md
  lib/synthetic.js          确定性合成 HTML 与 6 种编辑
  lib/diff-js.js            JS naive / word32 / word64（同一语义）
  src/main.rs               Rust diff_core：naive / chunked，--diff / --bench / --serve
  src/wasm.rs               wasm32 导出版（同 chunked）
  Cargo.toml / package.json Cargo.toml 仅描述包；实际用 rustc 直编
  run.ps1                   构建 exe + wasm、跑基准、生成摘要
  setup-toolchain.ps1       从官方 1.99.0 重建 %TEMP% 工具链（可 -SkipWasm）
  bin/diff_core.exe         编译产物 289,792 B
  bin/diff_core.wasm        编译产物 108,529 B
  results/results.json      run2 原始数据（24 用例、spawn、sidecar、pipeline）
  results/run1-results.json run1 原始数据
  results/wasm.json         wasm 对照（run2）；run1-wasm.json 是 run1
  results/summary.md        自动生成的逐用例/按大小/派生表格
  .data/                    运行时生成（约 129 MB），已删；bench.js 会重建
```

```powershell
cd dsh-streamer-mode\bench
pwsh -File .\setup-toolchain.ps1   # 可选：从零重建 %TEMP%\rust-v25-toolchain（约 140 MB 下载 + 解压）
pwsh -File .\run.ps1             # 构建 + bench.js + wasm-bench.js + analyze.py
node bench.js --quick            # 只跑 64K/512K 的快速冒烟
```

`run.ps1` 依次编译 `bin\diff_core.exe`、`bin\diff_core.wasm`，跑 `bench.js`（写 `results/results.json`）、`wasm-bench.js`（写 `results/wasm.json`），最后 `analyze.py` 生成 `results/summary.md`。环境变量 `RUSTC_BOOTSTRAP` 只在 `run.ps1` 进程内设置。

约束：只写 `dsh-streamer-mode/bench/`；没有读真实会话、没有上传数据、没有改系统配置、没有 commit/push。
