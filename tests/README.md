# 主播模式测试

这里是 2.5.0-rc.1 候选版的本地验收套件。所有用例都使用**合成 DSH 页面**和 **mock `/streamer-mode/viewer` 响应**，不读取真实会话、不打开真实观众窗口、不访问外网，也不启动服务器。

## 一键运行

```powershell
# 在仓库根目录
python tests/run_all.py
```

`run_all.py` 依次执行：

1. `node --check client.js`、`node --check index.js`
2. Python 浏览器套件（47 条，见下）
3. Node 宿主协议套件（9 条，`node --test tests/test_host_protocol.mjs`）
4. 原 `tests/desktop.py` 冒烟用例

常用选项：

```powershell
python tests/run_all.py --list            # 列出 Python 用例
python tests/run_all.py -k delay          # 只跑名字含 delay 的 Python 用例
python tests/run_all.py --skip-smoke      # 跳过 tests/desktop.py
python tests/test_client_v25.py -v        # 单独跑 2.5.0 客户端契约
python tests/test_desktop_compat.py -v    # 单独跑桌面兼容
python tests/test_viewer_v25.py -v        # 单独跑 viewer.html
node --test tests/test_host_protocol.mjs  # 单独跑 index.js 宿主协议
python tests/desktop.py                   # 原冒烟命令
```

## 环境

| 依赖 | 版本 | 说明 |
| --- | --- | --- |
| Python | 3.12+ | 仅标准库 + Playwright |
| Playwright | `playwright==1.66.0` | `python -m pip install -r tests/requirements.txt` |
| 浏览器 | Playwright Chromium 或本机 Chrome | 默认先找 `CHROME_PATH` / 常见 Chrome 路径；找不到时用 Playwright 自带 Chromium（`python -m playwright install chromium`） |
| Node.js | 24 | 宿主协议测试只用 Node 内置模块 |

环境变量：`CHROME_PATH` 指定浏览器；`NODE_BIN` 指定 node。`tests/run_all.py` 会自动把找到的 Chrome 路径传给子进程。

## 覆盖表

### 桌面兼容（`test_desktop_compat.py`，12 条）

新增网页授权、迟到截图丢弃与同源文字脱敏测试。另可运行 `electron tests/browser_preview.cjs` 检查加载遮罩和导航前后的观众端像素。

| 场景 | 用例 | 主要断言 |
| --- | --- | --- |
| 当前 0.3.x 主会话 | `test_primary_capture_privacy_and_request_shape` | 默认隐藏项（侧栏、标题、右栏、草稿、思考、日志、媒体、密钥）；公开内容完整；`data-conversation-session` 不进入画面；请求为 POST JSON + `X-Streamer: 2`；同一会话 id，非 status 请求 revision 严格递增 |
| 控件清理 | `test_dispose_removes_control_host` | 卸载后 `[data-streamer-control]` 消失 |
| 隐藏选项与自定义词 | `test_hidden_option_toggles_and_custom_words` | 10 个复选框逐一开关、日志折叠、额外隐藏词先遮屏再恢复、自定义词不落盘 |
| 嵌入会话 + 多会话 | `test_embedded_and_multisession_guard` | 嵌入会话变化不误触 guard；切主会话先遮屏、不泄露新会话帧；多主会话判歧义遮屏；丢失会话标记时 UI 提示「无法」而不是承诺已绑定；恢复重新绑定；guard 关闭后跟随新内容 |
| 旧版 DOM 形状 | `test_legacy_desktop_fixture` | 0.2.x 的 `#app` + `data-slot` 形状可捕获、可过滤、可切换；无会话标记时提示「未识别」而不承诺保护 |
| 滚动 | `test_scroll_incremental_and_mirror_attribute` | 滚动发 `scrollOnly`（slot/left/top/tail）；到底 tail=1；内容变化时完整帧带 `data-dsh-mirror-scroll` |
| 定格 | `test_freeze_stops_sync_and_resume_restores` | 定格后内容与滚动不产生 show；改隐藏项会转遮屏；`Ctrl+Shift+B`（hotkey=false 的本地路径）、#quick 都可遮屏；#end 发送 close |
| 隐私遮屏 | `test_private_key_and_global_panel_force_cover` | 私钥触发 cover 且不泄露正文；`data-global-panel` 触发 cover；恢复后正常 |
| 预设与手动覆盖持久化 | `test_presets_overrides_and_persistence` | 手动覆盖优先于预设；刷新后保持；`PRIVATE_NAME` 不进 localStorage；预设切换与 reset 生效 |
| 直播中切换预设 | `test_preset_switch_while_live_and_paused` | 切汇报隐藏提问/代码；切回直播恢复；遮屏时换预设不会偷偷恢复 |

### 2.5.0 客户端契约（`test_client_v25.py`，25 条）

| 契约 | 用例 |
| --- | --- |
| 首帧 presentation 默认值、sessionKey=1、无 resume | `test_first_show_has_full_presentation_and_session_key` |
| 字号/比例/画笔/聚光灯/遮屏文字/底色进 show；pause 只带 `{presentation}`；手动恢复首帧 `resume:true` 且仅一次 | `test_presentation_controls_reach_show_and_pause` |
| 指针轻量帧（`markup:''`、`scrollOnly:[]`、`pointer`、`presentation`、`sessionKey`）与完整帧带 pointer | `test_pointer_light_frame_and_full_show_pointer` |
| pause 响应 `paused:false` 不进入已遮屏并提示「遮屏未确认」；`true` 才遮屏 | `test_pause_requires_paused_true_in_json` |
| status 返回 `paused:true` 进入遮屏、不再发帧；手动恢复第一帧 resume | `test_status_paused_true_enters_paused_and_manual_resume_clears` |
| hotkey=true 时页面快捷键只补 status 不 pause；hotkey=false 提示未注册且页面快捷键仍可遮屏 | `test_hotkey_hint_and_keyboard_behaviour` |
| 延迟：2 秒延后、队列上限 8、`delayState` 8/8、满时最新帧进 deferred 槽（`data-delay-deferred`）、`QUEUED_11` 仍到达 | `test_delay_defers_show_and_queue_is_bounded` |
| 遮屏/定格/隐私词修改立即清队列；pause<1.5s；恢复首帧绕过延迟 | `test_delay_cleared_by_pause_freeze_and_privacy_changes` |
| 隐藏项变更在 delay=5 下清空旧队列、重新捕获，但仍等 delay 到期（不绕过延迟） | `test_setting_change_clears_queue_but_respects_delay` |
| 自动遮屏（私钥）在 delay=5 下立即 direct show（<1.5s）、清空旧队列；随后 pointermove 只产生 pointer 轻量帧，不产生内容帧覆盖 cover | `test_auto_cover_is_immediate_with_delay_and_clears_pending` |
| 自动遮屏清空满队列（8）+ deferred 槽；被清掉的旧帧永不发送 | `test_auto_cover_clears_full_delay_queue_and_deferred_slot` |
| 字号等 view 设置在 delay=5 下同样清队列、重新捕获并等 delay 到期 | `test_view_setting_change_respects_delay` |
| delay>0 时滚动走完整捕获、不做 scrollOnly | `test_delay_nonzero_scroll_uses_full_capture` |
| guard 切会话在 delay=5 下立即遮屏、清队列；sessionKey 自增且不是真实会话 id | `test_guard_switch_is_immediate_with_delay_and_session_key_changes` |
| 命中计数（当前/累计）与 #preflight ok | `test_hits_counter_and_preflight` |
| 无会话标记 + guard 时开播检查 warn | `test_preflight_warns_without_a_session_marker` |
| 计时器 mm:ss、paused 仍计时、结束后隐藏并归零 | `test_timer_runs_during_session` |
| resume 之前发出的 status 迟到 `paused:true` 被 epoch 忽略，不把状态拉回遮屏 | `test_late_paused_status_after_resume_is_ignored` |
| 字号等 view 设置单独存 `dsh.streamer-mode.view.v1` 并刷新保留 | `test_view_settings_persist_in_their_own_key` |
| 自定义场景保存/套用/刷新/删除（含完整 `scenes.v1` 结构） | `test_custom_scene_save_apply_persist_delete` |
| 切换场景在 delay=5 下清空旧队列、重新捕获，但仍等 delay 到期 | `test_scene_switch_respects_delay_after_clearing_queue` |
| 选中文字临时隐藏（chip）、下一帧 `••••`、不落盘；清除后恢复 | `test_temp_hide_selection_and_clear` |
| 手动调整后 base preset 仍 aria-pressed；`presetState` 显示「已手动调整」；reset 回原样 | `test_manual_override_highlight_and_preset_state` |
| localStorage 写失败：告警文案、`data-storage-error`、修改仍生效、重试保存恢复 | `test_storage_write_failure_warns_and_retry_recovers` |
| localStorage 读失败：使用默认值并提示 | `test_storage_read_failure_uses_defaults_with_message` |

### viewer.html（`test_viewer_v25.py`，5 条）

| 契约 | 用例 |
| --- | --- |
| 字号 1.25/1.5/2 缩放并恢复；四种比例舞台几何、居中；越界字号被忽略 | `test_font_scale_and_ratio_layout` |
| 聚光灯映射（源坐标→屏幕）、指针轻量帧、`scrollOnly` 同帧 pointer、隐藏/遮屏 | `test_pointer_spotlight_and_scroll_only` |
| 本地画笔 free/arrow/clear；遮屏/恢复/切会话清笔；pen 关闭隐藏工具条；只回 shown | `test_pen_drawing_is_local_and_cleared_by_cover_and_session` |
| 遮屏文字、背景色、亮底自动深字、只用 presentation 的 coverText | `test_cover_text_and_background_colour` |
| 遮屏期间 pointer-only / scrollOnly 消息不清 cover，只有 resume 内容帧撤 cover | `test_pointer_and_scroll_only_frames_do_not_leave_cover` |

### 宿主协议（`test_host_protocol.mjs`，9 条）

用临时副本把 `index.js` 的 `node:child_process` 换成 `tests/fake_viewer.mjs`（模拟 Viewer.exe 的 ready/shown/locked/hotkey 行），不改仓库源码。

- `normalizePresentation` 默认值、校验、覆盖文本 200 字截断
- open/status/close 生命周期返回 `{paused,hotkey}`，重复 open 409、未知 id 410
- show 传 presentation/pointer，旧帧补默认 presentation，非法值被清洗
- pause 带 presentation 锁存；无 resume 的 show 不转发；`resume:true` 解锁
- status/front 不递增 revision；旧 revision 幂等；front 转发
- 方法/头/JSON 校验、400/413、无效帧 400
- 全局 hotkey 事件锁存 pause；`hotkey:false` 只报告不暂停
- viewer 回 `locked` 时锁存 pause
- dispose 关闭子进程与看门狗

### CI 结构守卫（`test_ci_contract.py`，5 条）

| 守卫 | 断言 |
| --- | --- |
| 只读权限 | workflow 与 job 的 permission scope 只有 read，不出现任意 `: write` 或 `write-all` |
| 无发布通道 | 有效 YAML 中无 `npm publish`、`gh release`、`upload-artifact`、`pull_request_target`、`id-token`、`secrets.` |
| 使用文档入口 | 包含 `python tests/run_all.py`、`pull_request`、Windows runner、`persist-credentials: false` |
| 包不发布测试 | `package.json` 为 2.5.0-rc.1，`files` 不含 tests/.github，无 `publishConfig` |
| 套件齐全 | 10 个测试/支撑文件存在 |

### 原冒烟（`desktop.py`）

主会话捕获、嵌入隐私、切会话遮屏；沿用旧命令 `python tests/desktop.py`。

## CI

`.github/workflows/ci.yml` 在 `windows-latest` 上跑 Node 24 / Python 3.12：

- `permissions: contents: read`（workflow 与 job 都只有只读权限）
- `persist-credentials: false`
- 无 `npm publish`、无 release、无 artifact upload、无 secrets
- 安装 `playwright==1.66.0` 与 Chromium 后执行 `python tests/run_all.py`

## 边界与未验证

这些用例证明的是**合成页面与隔离宿主下的协议/行为**，不能替代真实桌面验收：

- 不启动真实的 DSH Desktop、`Viewer.exe` 窗口、OBS 或会议软件。宿主测试用 fake child 替代 `Viewer.exe`；viewer 测试用假的 `window.chrome.webview` 驱动 `viewer.html`。
- 旧版 0.2.x 只有 DOM 形状的合成用例，没有在真实 0.2.2-rc.5 桌面重跑。
- 延迟队列的 6,000,000 字符上限没有构造超大帧实测（只验证了 8 帧条数上限与 deferred 槽行为）。
- 延迟语义：除手动恢复首帧和自动遮屏（私钥/等待 DSH 会话 cover 立即 direct show）外，设置/隐私/场景/切会话变化都先清空旧队列并重新捕获，但新捕获同样按 delay 到期才发送（不再 urgent 绕过）。
- 自动遮屏（capture 得到 cover）不入延迟队列：立即 clearDelayState 并直接 show，delay=5 下也 <1.5s 到达；cover 之后只有 pointer 轻量帧可以排队，且不会覆写 cover。
- 未验证真实多显示器/DPI、真实输入法、真实内存趋势；这些由 `desktop-v25/` 与 `soak-v25/` 的实机/长测计划覆盖。
- 时序断言用宽阈值（例如 pause 立即 < 1.5s、delay 2s 的帧 > 1.2s 且 < 5s），在共享 CI 机器上偶发慢时可能波动；失败先看是否超时而非产品断言。
- 测试不读取真实会话；fixture 中的邮箱、路径、密钥都是编造的测试串。

## 与 2.2.1 基线的差异

- `tests/desktop.py` 的 fetch stub 改为按 action 返回 JSON（pause → `paused:true`，其余 `paused:false,hotkey:true`），以匹配 2.5.0「只有 paused===true 才进入遮屏」的契约。
- 断言用 `content_show()` 区分捕获帧与指针轻量帧；不再把所有 show 都当成内容帧。
- 原 10 项基线行为（隐私、滚动、冻结、预设、guard）均保留在新套件中。
