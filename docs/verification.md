# 验证范围（2.5.0-rc.1）

2026-12-14，仓库 `test` 分支，基线提交 `1970826`，目标版本 `2.5.0-rc.1`。本页记录**实际跑过什么、没跑过什么**；不把合成验证写实机验证。环境快照见 [兼容性](compatibility.md#本轮环境快照2026-12-14-只读采集)。

## 一句话结论

合成页面 + 隔离宿主的自动化**已通过**；真实 DSH Desktop 0.3.0-rc.2 的安装、加载、真实观众窗口、OBS、会议、多屏 DPI 与全局热键按键**未验收**。

## 已运行

```powershell
npm test
python -m pip install -r tests/requirements.txt
python -m playwright install chromium   # 或设置 CHROME_PATH 指向 Chrome / Chromium
python tests/run_all.py
```

- 本机用的是 Playwright 1.66.0、Python 3.12、Node 24.22.3；`CHROME_PATH` 指向本机 Chromium，`NODE_BIN` 指向 Node 24。
- 全量 `python tests/run_all.py` 均为 **5 个阶段 PASS，exit 0**；自动遮屏修复后最近一次 87.8 秒，修复前为 74–78 秒：

| 阶段 | 数量 | 结果 |
| --- | ---: | --- |
| `node --check client.js`、`node --check index.js` | 2 | PASS |
| Python 浏览器套件 | 45 | PASS |
| Node 宿主协议套件（`node --test tests/test_host_protocol.mjs`） | 9 | PASS |
| 旧冒烟 `tests/desktop.py` | 1 | PASS（`PASS primary session, embedded privacy and switch guard`） |

45 条浏览器用例的构成：`test_desktop_compat.py` 10 条、`test_client_v25.py` 25 条、`test_viewer_v25.py` 5 条、`test_ci_contract.py` 5 条。每条覆盖的断言在 [tests/README.md](../tests/README.md) 的覆盖表里。

单项入口：

```powershell
python tests/test_desktop_compat.py -v
python tests/test_client_v25.py -v
python tests/test_viewer_v25.py -v
python tests/test_ci_contract.py -v
node --test tests/test_host_protocol.mjs
python tests/desktop.py
```

## 已验证（合成页面 + 隔离宿主 / mock viewer）

- **0.3.x 当前 DOM 标记**：主会话捕获、嵌入会话排除、多会话判歧义并遮屏、丢失标记时提示无法保护、恢复后重新绑定。
- **旧版 0.2.x DOM 形状**：`#app` + `data-slot` 可捕获、过滤、切换。
- **隐私与捕获**：10 个隐藏选项、日志折叠、图片/附件、常见密钥/邮箱/手机/IP/路径替换、私钥与 `data-global-panel` 强制遮屏、额外屏蔽词、临时隐藏与命中计数。
- **滚动**：`scrollOnly` 增量帧、slot/left/top/tail、`data-dsh-mirror-scroll`；延迟 > 0 时改为完整捕获。
- **定格 / 遮屏 / 恢复 / 预设 / 手动覆盖持久化**。
- **2.5.0 客户端契约**：`presentation` 六字段、`pointer` 轻量帧、`pause` 只带 `presentation`、手动恢复首帧 `resume:true` 且仅一次、`{paused,hotkey}` 响应、`paused:false` 不进入遮屏、`hotkey:false` 提示与页面快捷键、延迟队列 8 帧上限与立即清理、`delayState`、deferred 槽（`data-delay-deferred`）与满队列不饿死、设置/隐私/场景变化清队列后仍遵守 delay、`resumeEpoch` 忽略迟到 `paused:true`、**自动遮屏立即绕过 delay 并清空 pending/deferred**、场景、临时隐藏、命中、开播检查、计时器、storage 读写失败保护、手动覆盖高亮。
- **viewer.html**：字号四档与还原、四种比例舞台与居中、聚光灯映射、本地画笔（自由画/箭头/清除，遮屏/恢复/切会话清笔）、遮屏文字与背景色（亮底自动深字）、遮屏期间 pointer-only / scrollOnly 帧不撤 cover。
- **`index.js` 协议**（fake Viewer child）：`normalizePresentation` 校验与截断、open/status/close 生命周期、`show` 传 presentation/pointer、pause 锁存与 `resume:true` 解锁、revision 幂等、403/400/413 校验、hotkey 与 locked 事件锁存、dispose 清理。
- **隔离安装/回滚机制演练**（`desktop-v25` 的 `20261214-drill-01`）：全合成 `DSH_HOME`，24/24 项检查通过；baseline `2.2.1-rc.1`（1970826 tgz）→ `2.2.0` 第二个包 → 两种回滚回到字节级一致；live profile 未改（7973 项元数据摘要前后一致）。**第二个包是 2.2.0，不是 2.5.0-rc.1**；只验证安装器层，没有加载 UI。

## 未验证

- 在**真实 DSH Desktop 0.3.0-rc.2** 中安装 2.5.0-rc.1、重启、加载并打开真实观众窗口；本轮没有替换正在运行的 `@local/dsh-streamer-mode` 2.2.0，也没有重启 DSH。
- **OBS** 窗口采集（本机未安装 OBS）；**腾讯会议** 接收端（3.46.11.413 已安装，未启动、未入会）。
- 真实 **多显示器 / 副屏 / DPI 缩放 / 竖屏窗口**（本机单屏 1707×960 逻辑像素，150% 缩放）。
- 全局 `Ctrl + Shift + B` 的**真实按键**（CUA `systemInput=false`，只能窗口级输入，需人工）与跨程序热键占用冲突。
- 真实 **0.2.2-rc.5 桌面**：只有旧 DOM 形状的合成用例。
- 6,000,000 字符上限没有构造超大帧实测；只验证了 8 帧条数上限和正常帧路径（队列为空时允许单帧超过 6M，见 [已知问题](#已知问题)）。
- 长时间运行的内存趋势（另见 `soak-v25/` 的短测计划）、真实读屏软件、真实中文输入法、超长真实会话。
- 真实 profile 上的 2.5.0-rc.1 安装 / 升级 / 回滚。
- 演示 GIF 是合成数据 Playwright 录制，不是真实桌面录屏。

## 已修复问题（audit-v25 复核）

- **delay > 0 时 `capture()` 自动遮屏被队列延迟 / 指针帧覆写**：audit-v25 在 21:49 快照发现，`capture()` 返回的 cover 没有 `markup`，在 `sync()` 里走 `enqueueDelayed` 并被归为 `kind='pointer'`；延迟期间 `pointermove` 的 `queuePointerFrame` 可覆写队列末尾的 cover，deferred 分支也可能把它挤掉，且该路径没有 `clearDelayState()`。console-v25 已修：`capture()` 返回 cover 时 `clearDelayState()` 并立即 direct `show`（绕过 delay）；cover 用独立 `kind='cover'`，pointer 不覆写、deferred 不挤掉。新增 2 条客户端用例（`test_auto_cover_is_immediate_with_delay_and_clears_pending`、`test_auto_cover_clears_full_delay_queue_and_deferred_slot`）与 1 条 viewer 用例（`test_pointer_and_scroll_only_frames_do_not_leave_cover`）；45 条全量通过。

## 已知问题

- **6,000,000 字符是队列非空时的累计上限，不是单帧上限。** `client.js` 的 `enqueueDelayed` 在 `pending.length === 0` 时允许第一帧超过 6,000,000 字符；只有队列非空时才按累计字符数检查。本轮没有构造超大帧实测。

## 已知观察

- 早期 35 条全量运行曾出现 3 条失败；复核为**测试驱动问题**，断言未删：`test_delay_cleared_by_pause_freeze_and_privacy_changes` 在面板已开时又 `click('#open')` 把面板关掉（改为幂等 `open_panel`）；`test_view_settings_persist_in_their_own_key` reload 的新页面没挂 mock 路由（为新 page 新建 Bridge）；`test_freeze_stops_sync_and_resume_restores` 在 `hotkey:true` mock 下用页面 `Ctrl+Shift+B` 期待 pause（2.5 契约下 `hotkey:true` 只补 status，改用 `hotkey:false` mock；`hotkey:true` 行为由 `test_hotkey_hint_and_keyboard_behaviour` 覆盖）。修后 42 条全量 PASS；此后自动遮屏修复新增 3 条用例，45 条全量 PASS。若 CI 偶发超时，先看是否存在超时而非行为不符（见 [tests/README.md](../tests/README.md#边界与未验证)）。
- 浏览器用例完全离线：`tests/` 不读取真实会话，fixture 中的邮箱、路径、密钥是编造的；`tests/` 与 `docs/` 不在发行包 `files` 里。
- 本机 PATH 上的 `dsh` 是 npm 0.2.2-rc.5，用 `dsh plugin --profile desktop` 会因 desktop profile 只归 Electron 管理而退出 1。回滚步骤见 [回滚](rollback.md)。

## 复现与证据位置

| 内容 | 位置 |
| --- | --- |
| 测试入口与覆盖表 | [tests/README.md](../tests/README.md)、[tests/run_all.py](../tests/run_all.py) |
| 桌面兼容用例 | [tests/test_desktop_compat.py](../tests/test_desktop_compat.py) |
| 2.5 客户端契约 | [tests/test_client_v25.py](../tests/test_client_v25.py) |
| viewer 2.5 契约 | [tests/test_viewer_v25.py](../tests/test_viewer_v25.py) |
| 宿主协议 | [tests/test_host_protocol.mjs](../tests/test_host_protocol.mjs) |
| CI 结构守卫 | [tests/test_ci_contract.py](../tests/test_ci_contract.py) |
| CI | [.github/workflows/ci.yml](../.github/workflows/ci.yml)（windows-latest，只读权限，无发布/上传） |
| 隔离安装/回滚演练 | 本轮工作区 `desktop-v25/results/drill-20261214-drill-01.md`（不在发行包内） |
| 环境快照 | 本轮工作区 `desktop-v25/docs/environment.md`；摘要见 [兼容性](compatibility.md) |
| 演示 | [demo.md](demo.md)、[demo.gif](demo.gif) |

相关：[兼容性](compatibility.md) · [回滚](rollback.md) · [更新日志](../CHANGELOG.md)
