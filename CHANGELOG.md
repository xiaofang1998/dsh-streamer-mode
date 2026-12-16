# 更新日志 / Changelog

DSH Streamer Mode（`@xiaofang1998/dsh-streamer-mode`）的版本变更。日期按 Asia/Shanghai。仓库的历史从 `2.2.0` 起才可追溯；更早版本的变更摘要没有纳入。

## 未发布 · test — 2026-12-16

- 修复观众窗口右侧网页空白或停在「正在打开…」的问题，跳转后同步更新可见网页。
- 新增「同步右侧网页（仅本次）」，默认关闭。网页截图不做文字脱敏。

## 2.5.0-rc.1 — 2026-12-14

**状态**：`test` 分支候选，目标 DSH Desktop 0.3.0-rc.2（Windows x64）。合成页面与隔离宿主测试通过；真实 DSH Desktop、OBS、会议软件尚未验收。见 [兼容性](docs/compatibility.md) · [验证范围](docs/verification.md)。

### 新增

- **开播检查**：点击后汇总当前会话识别、隐藏项、敏感字段替换、额外屏蔽词、切换保护、捕获/命中、全局热键与观众窗状态，给出「可以开播」或「有 N 项需要确认」的结论。
- **计时**：观众窗口打开后在 dock 显示 `mm:ss`，结束或关闭后停止并隐藏。
- **命中计数**：显示「当前命中 N 处 · 累计 M 处」，统计敏感字段和额外屏蔽词的替换。
- **临时隐藏**：选中会话文字后点 **隐藏选中的文字**，可在 **临时隐藏** 列表逐项取消或 **清除临时隐藏**；只存在内存里，回滚不读取。
- **自定义场景**：保存名称、隐藏项、切换保护、观众画面设置与延迟（最多 30 个），在下拉里整套切换、删除；应用场景会清空手动覆盖并使用快照本身。
- **观众字号**：100% / 125% / 150% / 200%，只放大观众 iframe 的文本（`font-size` 与数值 `line-height`），100% 完成还原。
- **窗口比例**：自动适配 / 16:9 横屏 / 9:16 竖屏 / 4:3 标准。观众端按比例居中留边，原生 `Viewer.exe` 同时在当前屏工作区按最大内接尺寸调整窗口；自动适配恢复切换前的窗口位置与大小。
- **指针聚光灯**：`pointer` 为源视口像素坐标；观众端以它为中心压暗整屏并留柔光圆孔。指针移出后消失。
- **观众画笔（本地）**：观众窗口底部出现「画笔 / 箭头 / 清除」；笔画只在观众窗口本地，不上传、不共享、不落盘。遮屏、切会话、手动恢复或关闭画笔会清空笔画。
- **自定义遮屏**：遮屏文字默认「画面已暂停」（≤120 字），遮屏背景色默认 `#161920`；文字色按背景亮度自动切换。手动遮屏和全局热键遮屏都使用这套外观。
- **延迟保护**：0 / 2 / 5 秒。只延迟内容刷新；队列最多 8 帧、约 6,000,000 字符。队列满时新帧进入唯一的「待入队」槽（只保留最新 1 帧），有空位按到期时间插入（防饿死；`data-delay-deferred`）。手动遮屏、宿主回报暂停、定格、切换保护、屏蔽词修改、隐藏项或切换保护变化、临时隐藏增删、场景切换都会立即清空队列并强制重新捕获，但新帧仍按延迟入队；**只有手动恢复首帧立即发送并绕过延迟**。**任何遮屏都不经过延迟队列**：手动遮屏走 `pause` 请求，`capture()` 的自动遮屏会立即清空队列并直接 `show`。延迟开启时滚动改用完整捕获。面板显示「延迟队列 n/8 · 待入队 1 · 延迟 N 秒」。
- **配置保存失败保护**：写入或校验失败时显示「设置未保存：本机存储不可用或已写满（…）。本次修改仍生效，刷新后会回到上次保存的设置。」并可 **重试保存**；读取失败显示「无法读取本机设置，已使用默认值（…）。」；成功保存后告警消失。
- **全局遮屏 `Ctrl + Shift + B`**：观众窗口打开期间由 `Viewer.exe` 用 `RegisterHotKey` 注册系统级热键，先在本地铺原生遮屏并锁定，再通知宿主和控制台进入已遮屏；只有显式恢复才解锁。热键被占用时 `hotkey:false`，控制台提示「系统热键未注册，页面内 Ctrl+Shift+B 仍可用。」
- **协议字段**：`frame.presentation = { fontScale, ratio, pen, spotlight, coverText, coverColor }`、`frame.pointer = [x, y]`（可与 `scrollOnly: []` 同帧）、`pause` 的 `frame: {presentation}`、手动恢复第一帧 `frame.resume = true`。
- **新的响应契约**：`status` / `show` / `pause` 成功返回 `{ paused: boolean, hotkey: boolean }`；客户端只在 `paused === true` 时进入遮屏；`hotkey` 只表示全局热键是否注册。

### 变更

- 控制台选项改为可折叠分组：**预设与自定义场景**、**切换保护**、**在观众窗口隐藏**、**观众画面与延迟**、**开播检查与命中**；保留原有控件 ID。
- 新增 `dsh.streamer-mode.view.v1` 与 `dsh.streamer-mode.scenes.v1`；`dsh.streamer-mode.preferences.v1` 保持原结构，`preset` 可为 `scene:<名字>`。
- 手动修改后仍保留基础预设的 `aria-pressed`，并显示「当前：工作汇报（已手动调整）」；刷新后一致；默认「恢复默认」不高亮。
- 修改隐藏项、屏蔽词、临时隐藏、场景等隐私相关设置会立即清空延迟队列并强制重新捕获；除手动恢复首帧外，新帧仍按延迟入队。在定格中修改会转为遮屏。
- 手动恢复使用 `resumeEpoch` 忽略恢复前发出的迟到 `paused:true` 回执，避免恢复后又被按回遮屏或重新带上 `resume`。
- 已经 `paused` 的宿主状态会经心跳（2 秒）同步给控制台；`hotkey:true` 时窗口内 `Ctrl+Shift+B` 不再重复发送 pause，只触发一次状态补查。
- 观众窗口标题为 `DSH · 观众窗口`；观众端被改为只读舞台（`inert`、禁脚本/外链；比例内接；遮屏层）。
- `webServer.register` 的路由声明 `auth: 'required'`，并保留同源校验与旧请求校验；宿主对 `presentation` 做归一化和白名单校验。

### 修复

- 保存失败不再静默回退：可见告警、可重试，并明确「本次修改仍生效，刷新后会回到上次保存的设置」。
- 手动改动之后，预设高亮与刷新后的状态一致；`presetState` 说明是否已手动调整。
- 补回焦点管理：控件隐藏时焦点回到主按钮，面板收起后回到 **主播模式**，`Escape` 只收起面板不再透传。
- 快捷键冲突：热键已注册时页面内 `Ctrl+Shift+B` 不重复触发 pause；未注册时仍走本地 pause；输入法组合输入期间忽略。
- 样式/滚动/隐私归类问题在 2.5 的每次捕获中仍按 2.2.1 的规则处理（例如折叠日志、嵌入会话跟随右侧栏隐藏）。
- 修复 delay > 0 时 `capture()` 自动遮屏（私钥 / 等待会话）仍走 `show` 延迟队列并被 pointer 帧覆写的问题：现在立即 `clearDelayState()` 并直接 `show`；cover 为独立 `kind='cover'`，pointer 帧不覆写、deferred 不挤掉。新增 2 条客户端用例与 1 条 viewer 用例。

### 测试与文档

- 新增合成页面浏览器测试（`tests/test_client_v25.py`、`tests/test_viewer_v25.py`、`tests/test_desktop_compat.py`）与 Node 宿主协议测试（`tests/test_host_protocol.mjs`）；`tests/run_all.py` 统一入口。
- 新增只读 GitHub Actions CI（`.github/workflows/ci.yml`），不发布、不上传、不需要写权限。
- 新增双语文档与演示：`README.en.md`、`docs/compatibility*.md`、`docs/rollback*.md`、`docs/protocol.md`、`docs/verification.md`、`docs/demo.gif`。

### 未验证（发布前需要）

- 真实 DSH Desktop 0.3.0-rc.2 的安装/加载/开观众窗；OBS 窗口采集（本机未安装 OBS）；腾讯会议接收端（已安装但未入会）；双屏（本机只有单屏）；全局热键的真实按键（CUA `systemInput=false`，需人工）。
- 0.2.2-rc.5 真实桌面；本轮只有旧 DOM 形状的合成用例。
- 真实 profile 上的 2.5.0-rc.1 安装/回滚。隔离安装器演练用的是 2.2.1-rc.1 与 2.2.0（24/24）。

### 已知限制

- 6,000,000 字符是队列非空时的累计上限；队列为空时允许第一帧超过它。

## 2.2.1-rc.1 — 2026-12-14

提交 `1970826`：`Support embedded conversations in DSH Desktop 0.3.0-rc.2`。

- 适配 DSH Desktop 0.3.0-rc.2；`package.json` 增加 `engines.dsh: "^0.2.2-rc.5 || ^0.3.0-rc.2"`。
- 右侧栏的嵌入会话跟随右栏隐藏，不再被当作主会话切换依据（`currentSession` 排除 `data-conversation-variant="embedded"`）。
- 新增 `tests/desktop.py` 合成页面 smoke。

## 2.2.0 — 2026-12-14

提交 `2b57f3f`：`Release DSH Streamer Mode 2.2.0 for Windows x64`。

- 上一正式发布，验证基线为 DSH Desktop 0.2.2-rc.5、Windows x64、WebView2 Runtime。
- 双窗口只读观众窗口、隐藏选项与敏感字段替换、预设、定格、切换会话自动遮屏、窗口定位。

> 2.2.1-rc.1 之前的条目没有独立的 CHANGELOG 可追溯；2.2.0 的行为描述来自其发行包 README。
