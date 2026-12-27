# DSH Streamer Mode · 主播模式

A read-only audience window for DeepSeek Harness. Keep working in the main window while the audience window mirrors the filtered session; freeze, cover, or add a spotlight and pen when you need them.

Listed on [DSH Plugin Market](https://dsh-plugin.market/plugin/xiaofang1998/dsh-streamer-mode) (independent community registry).

**2.5.0-rc.1 · `test` branch candidate**: targets DSH Desktop 0.3.0-rc.2 on Windows x64 with Microsoft Edge WebView2 Runtime. Synthetic-page and isolated-host automation passes; **the real DSH Desktop, OBS and meeting software have not been accepted yet**. See [Compatibility](docs/compatibility.en.md) and [Verification scope](docs/verification.md). 中文：[README.md](README.md).

![DSH Streamer Mode 2.5.0-rc.1 synthetic-data demo](docs/demo.gif)

> The demo uses synthetic conversation data: real `client.js` and `viewer.html` from this repository are loaded in Playwright against a synthetic DSH page, then screenshots are composed. It contains no real session, personal path or user data, and is not a screen recording of a real desktop window. Storyboard and re-recording steps: [docs/demo.md](docs/demo.md).

## What is new in 2.5.0

- **Pre-flight helpers**: launch checklist, session timer, sensitive-hit counter, temporary hide of selected text.
- **Audience view**: font scale 100% / 125% / 150% / 200%; window ratio auto / 16:9 / 9:16 / 4:3; pointer spotlight; viewer-local pen (freehand / arrow / clear).
- **Cover**: custom cover text and background colour; while the audience window is open, a system-wide `Ctrl + Shift + B` covers and locks it immediately until you explicitly resume.
- **Delay protection**: 0 / 2 / 5 seconds. Only content refreshes are delayed; the queue is bounded (8 frames plus one deferred slot). Manual cover, freeze, session switch and privacy-related changes clear it at once. **No cover goes through the delay queue**: manual cover uses the `pause` request; automatic covers from `capture()` (no session, private key) clear the queue and go straight to `show`.
- **Custom scenes**: save the hidden options, switch guard, view settings and delay, then restore the whole snapshot in one click.
- **Settings protection**: a visible warning and retry when local storage cannot be written; defaults plus a notice when it cannot be read.
- **Protocol**: `frame.presentation`, `frame.pointer`, `frame.resume`; successful `status` / `show` / `pause` return `{paused, hotkey}`; the client enters paused only when `paused` is `true`; an unregistered hotkey is reported.

## Install

Requires Windows x64, DSH Desktop (declared range `^0.2.2-rc.5 || ^0.3.0-rc.2 || ^0.4.0-rc.1`; the desktop target is 0.3.0-rc.2; 0.4.0-rc.1 was only checked for load and entry in the isolated CLI sandbox) and Microsoft Edge WebView2 Runtime.

1. End any audience session and **fully quit DSH Desktop**.
2. Open DSH Desktop's **Plugins** page: enter `https://github.com/xiaofang1998/dsh-streamer-mode`, or choose a prebuilt tgz. The 2.5.0-rc.1 tgz comes from [Releases](https://github.com/xiaofang1998/dsh-streamer-mode/releases); if it is not there yet, run `npm pack` at the pinned commit and install the generated tgz.
3. **Do not enable** `@local/dsh-streamer-mode` and the public package `@xiaofang1998/dsh-streamer-mode` at the same time. If you previously used the local build, remove the public package before re-enabling it; for the 2.5.0-rc.1 upgrade keep exactly one streamer bundle.
4. Restart DSH Desktop. The **主播模式** entry at the bottom-right means it loaded.

Installing, upgrading and rolling back on the real profile has not been exercised in this round. See [Rollback](docs/rollback.en.md) and [Compatibility](docs/compatibility.en.md) for boundaries.

## Going live

1. Click **主播模式** at the bottom-right. Pick **直播编程** or **工作汇报**, or load a saved custom scene.
2. Open **开播检查与命中** and click **开播检查** to see whether the conclusion says you are clear to start. Enter extra hidden words (comma separated) in **额外隐藏的词**, or select session text and click **隐藏选中的文字** (hide selected text).
3. Click **打开观众窗口** (open audience window). In OBS or meeting software share only **DSH · 观众窗口** (the DSH audience window). Go back to the main window and work as usual.
4. Scrolling and typing follow in the audience window. With **延迟保护** on, content updates arrive 0 / 2 / 5 seconds later.
5. To hold a conclusion, click **定格** (freeze). The audience keeps the last frame; after checking your own screen click **恢复当前画面** (resume current frame).
6. To blank the audience immediately, click **遮屏** (cover), or press the system-wide `Ctrl + Shift + B` while the audience window is open. Covering never resumes by itself; after checking the session click **恢复同步** (resume sync).
7. For emphasis, turn on **指针聚光灯** (pointer spotlight) and **观众画笔（本地）** (local viewer pen) in **观众画面与延迟**.
8. Click **结束** (end) or close the audience window.

> Temporary windows, overlays and system input-method popups do not enter the audience view; check the audience window before sharing.

## Console

The panel has collapsible groups: **预设与自定义场景** (presets & scenes), **切换保护** (switch guard), **在观众窗口隐藏** (hide in audience window), **观众画面与延迟** (view & delay) and **开播检查与命中** (pre-flight & hits). Main actions sit at the bottom. The console only changes the audience copy, never the original session.

### Presets and custom scenes

| Preset | Questions and code blocks | Session switch |
| --- | --- | --- |
| 恢复默认 (original) | shown | follow |
| 直播编程 (live coding) | shown | auto cover |
| 工作汇报 (work report) | hidden | auto cover |

- **A manual check or uncheck beats any preset.** Switching presets only changes items you have not manually changed; after manual changes, `#presetState` shows e.g. 「当前：工作汇报（已手动调整）」 while the preset button stays highlighted. **恢复默认** clears manual overrides and returns to the initial settings.
- Type a name in **场景名称**, then **保存当前为场景** saves hidden options, switch guard, view settings (font scale, ratio, spotlight, pen, cover text/colour) and delay; **mask words and temporary hides are not saved**. Pick a scene in **选择自定义场景…** to apply the whole snapshot; **删除场景** removes the selected scene. Up to 30 scenes.

### Switch guard

- **切换会话自动遮屏**: after the audience window opens it binds the current main session. A main-session switch, more than one visible main session, or a lost session marker covers first.
- The note under the checkbox explains the current binding. If it says 「未识别当前会话，切换时无法自动遮屏」, cover manually before switching.
- Embedded conversations in the right rail do not participate in main-session detection (they follow **右侧文件和终端**).

### Hide in the audience window

Ten checkboxes; checked means **hide** (default in brackets):

| Option | Default |
| --- | --- |
| 左侧会话和工作区 (sidebar/workspaces) | hidden |
| 顶部标题和标签 (title/tabs) | hidden |
| 右侧文件和终端 (right rail) | hidden |
| 输入框和草稿 (composer/draft) | hidden |
| 我发出的消息 (my messages) | shown |
| 思考过程 (reasoning) | hidden |
| 工具调用和执行日志 (tool logs) | hidden |
| 代码块 (code blocks) | shown |
| 图片和附件 (images/attachments) | hidden |
| 常见密钥、邮箱、手机和路径 (common secrets, emails, phones, paths) | hidden |

- **额外隐藏的词**: comma, enumeration comma or newline separated, up to 320 characters. Typing covers immediately and resends; **not written to disk**.
- **隐藏选中的文字**: select text in the session (across paragraphs is fine), then click the button. The text is added to **临时隐藏** (temporary hidden words), each with an × to remove; **清除临时隐藏** clears them all. Temporary hides live only in this page and disappear on refresh.
- **Hit counter**: the group shows 「当前命中 N 处 · 累计 M 处」 — the replacements of sensitive fields and extra hidden words in the current capture, and the running total.

### Audience view and delay

| Control | Values | Notes |
| --- | --- | --- |
| 观众字号 (font scale) | 100% / 125% / 150% / 200% | scales text and numeric line height inside the audience iframe only, never the main window; 100% restores it |
| 窗口比例 (ratio) | 自动适配 / 16:9 横屏 / 9:16 竖屏 / 4:3 标准 | the audience stage is letterboxed to the ratio; the native window is resized too (auto restores the previous bounds) |
| 指针聚光灯 (spotlight) | on / off | dims the stage and leaves a soft hole around the pointer when a pointer position exists and the view is live |
| 观众画笔（本地）(pen) | on / off | viewer-local toolbar 「画笔 / 箭头 / 清除」; draws inside the stage only, **never uploaded, shared or persisted** |
| 遮屏文字 (cover text) | default 「画面已暂停」; up to 120 chars | used by manual cover and the global hotkey cover |
| 遮屏背景色 (cover colour) | default `#161920` | six-digit hex; text colour switches dark/light by luminance |
| 延迟保护 (delay) | off (immediate) / 2 s / 5 s | content refresh only; the actions below clear the queue at once |

The panel shows 「延迟队列 n/8 · 延迟 N 秒」. The queue holds at most 8 frames and ~6,000,000 characters. When all 8 slots are full, a new frame goes to a single deferred slot (only the newest is kept, shown as 「待入队 1」) and is inserted by due time when a slot frees up, so old frames cannot starve the latest picture. **Queue-clearing actions**: manual cover, host-reported pause, freeze, switch-guard trigger, mask-word edit, hidden-option or guard change, temporary hide change, scene switch. After clearing, a fresh capture is forced, but the new frame is still enqueued with `due = now + delay`; **only the first manual-resume frame is sent immediately and bypasses the delay**. **No cover is delayed**: manual cover uses the separate `pause` request; automatic covers from `capture()` (no session, private key) clear the queue and go straight to `show` under a dedicated `cover` kind that pointer frames cannot overwrite. With delay > 0, scrolling uses full captures instead of incremental scroll frames.

### Pre-flight and hits

Click **开播检查** for a checklist with ✓ / ⚠: whether one session is recognised, how many region types are hidden, whether sensitive-field replacement is on, the number of extra hidden words, switch guard, capture and hit probe, global hotkey state and audience-window state. It ends with:

- `结论：可以开播。` (clear to start)
- or `结论：有 N 项需要确认，暂不建议开播。` (N items need attention; not recommended to start)

### Bottom actions and status

| Control | Effect |
| --- | --- |
| 打开观众窗口 | opens when idle; becomes **立即遮屏** while live; becomes resume while paused/frozen |
| 定格 | visible while live only; holds the last frame |
| 遮屏 | visible while live or frozen |
| 结束 / 定位窗口 | closes the audience window; brings it forward |
| Timer | `mm:ss` in the dock, starts with the audience window, hides after end/close |

State text: `主播模式` (idle) → `正在打开` → `同步中` → `遮屏中…` → `已遮屏`, or `已定格` when frozen.

## Cover, freeze and resume

- **Manual cover** (button, global hotkey or console pause) is immediate and bypasses the delay queue. It clears the audience view and shows the cover text/colour; **pressing the hotkey again does not resume**. After checking the session, click **恢复同步**. Automatic covers from `capture()` also clear the queue and are sent immediately.
- **Global `Ctrl + Shift + B`** is registered by `Viewer.exe` with `RegisterHotKey` while the audience window is open, so it works when another window has focus. It first draws the native cover locally, then tells the host and console to enter covered state; it stays locked until an explicit resume. Triggering it while minimised does not steal focus.
- **Hotkey taken**: when registration fails the console says 「系统热键未注册，页面内 Ctrl+Shift+B 仍可用。」 In that case the main-window `Ctrl + Shift + B` covers through the console itself. On success it says 「全局快捷键 Ctrl + Shift + B 已启用：由观众窗口统一遮屏。」; the in-page key only re-checks status instead of sending a second pause.
- **Manual resume**: the first frame carries `resume:true`, is sent immediately and bypasses the delay; it also clears the viewer pen. Until `resume:true` arrives, the host ignores ordinary `show` frames.
- **Freeze** keeps the last frame locally and sends no request. Changing hidden options or privacy settings while frozen switches to cover. Freeze cannot take back what the audience already saw; use cover to hide the current screen.

## Audience window

- Window title is `DSH · 观众窗口`; a normal, **non-topmost** window. Prefer the second display.
- Can't find it? Click the **同步中** dock label, then **定位窗口** (bring window forward).
- The audience window is read-only: the captured page is `inert`, takes no mouse or keyboard input, runs no script from captured content and makes no external resource requests (the local pen canvas is the only pointer-taking overlay).
- **Ratio**: after choosing 16:9 / 9:16 / 4:3, `Viewer.exe` centres the largest fitting window in the current screen's work area; the stage letterboxes at the same time, so manually stretching the window does not distort the picture. Auto restores the previous size and position.
- **Spotlight**: centred on the source-viewport pixel `pointer`; the hole disappears when the pointer leaves. Hidden while covered.
- **Pen**: only when **观众画笔（本地）** is on and the viewer is live. The toolbar has 「画笔」「箭头」「清除」; freehand is a yellow round stroke, arrows are yellow. Cover, session switch, manual resume and turning pen off clear all strokes.

## Privacy and sharing scope

The read-only window shows a copy of the session UI. Hidden options never change the original session.

By default the sidebars, title, draft, images/attachments, reasoning and tool logs are hidden, and common sensitive fields (emails, phones, IPs, URLs, local paths, tokens) are replaced. Your own questions and code blocks are visible by default. Mask words use comma/enumeration-comma separators and live only in memory, like temporary hidden words; editing them covers first.

**Right-side browser:** Clear 右侧文件和终端, then enable 同步右侧网页（仅本次） for this session. Desktop checks the visible page every 250 ms and sends changed snapshots. Text in screenshots is not redacted. Web mode mirrors same-origin text only.

**Not copied**: other external previews, native menus, video, canvas, overlays; terminals rendered on canvas are not shown either. Hiding regions reflows text. Rules do not read text in images and can miss values that were not fully emitted; the hit counter is only the replacement count for the current capture, not a guarantee. Check the audience window before sharing.

When browser local storage cannot be written, 2.5.0 warns instead of silently falling back (next section).

## Settings and save failures

Settings live in the DSH page's browser local storage (not the plugin directory). 2.5.0 uses three keys:

| Key | Content |
| --- | --- |
| `dsh.streamer-mode.preferences.v1` | preset name and manual overrides (hidden options, switch guard) |
| `dsh.streamer-mode.view.v1` | font scale, ratio, spotlight, pen, cover text, cover colour, delay |
| `dsh.streamer-mode.scenes.v1` | custom-scene snapshots |

- **Save failure** (local storage unavailable or full): a red warning appears at the top of the panel starting 「设置未保存：本机存储不可用或已写满（…）。」 and saying 「本次修改仍生效，刷新后会回到上次保存的设置。」; **重试保存** retries, and the warning disappears on success.
- **Read failure**: shows 「无法读取本机设置，已使用默认值（…）。」 and continues with defaults.
- **恢复默认** clears manual overrides and returns to the initial settings; custom scenes and view settings are adjusted by their own controls.
- Mask words and temporary hidden words are never written to storage; they disappear on refresh.

## Manual tests

All automated tests use synthetic pages and mock hosts; they never read a real session, never use the network and never open native windows:

```powershell
# syntax only
npm test

# full suite (about 1–2 minutes)
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/run_all.py
```

- `run_all.py` runs `node --check client.js`, `node --check index.js`, the Python browser suite, the Node host protocol suite and the legacy `tests/desktop.py` smoke. Use `-k <name>` to filter, or `--skip-host` / `--skip-smoke` / `--skip-syntax` to skip phases.
- The browser comes from Playwright; to use local Chrome/Chromium instead of Playwright's Chromium, set `CHROME_PATH`. `NODE_BIN` overrides Node.
- 2026-12-14 result: all 5 phases pass — 45 browser tests, 9 Node host protocol tests, 1 legacy smoke and 2 syntax checks. Scope, gaps and evidence: [Verification scope](docs/verification.md).

**Real-desktop acceptance cannot be replaced by automation.** After each DSH or plugin upgrade, use a session with **no real sensitive content** and walk the [manual acceptance checklist](docs/compatibility.en.md#manual-acceptance-after-upgrading): entry & single window → hiding/masking/switch guard → freeze/cover/resume → font scale/ratio/spotlight/pen/delay → global hotkey → end and cleanup.

## Compatibility and rollback

- Target: DSH Desktop 0.3.0-rc.2, Windows x64, WebView2 Runtime. The declared range `^0.2.2-rc.5 || ^0.3.0-rc.2 || ^0.4.0-rc.1` is an installer range; the real environment this round is 0.3.0-rc.2. 0.4.0-rc.1 was only checked for load and entry in the isolated CLI sandbox, not on a real desktop.
- Verified vs. unverified boundary and the measured environment: [docs/compatibility.en.md](docs/compatibility.en.md).
- Rollback steps, the two verified isolated rollback mechanisms and preference leftovers: [docs/rollback.en.md](docs/rollback.en.md).

**Rollback in short**: click **结束**, fully quit DSH (tray too, no `Viewer.exe`) → restore the private `%DSH_HOME%\profiles\desktop` snapshot, or restore `package.json` + `pnpm-lock.yaml` and reinstall in the Plugins page → restart → confirm one entry and one audience window. Never enable `@local` and the public package together. **Do not copy `dsh plugin --profile desktop ...`**: the `dsh` on PATH here is 0.2.2-rc.5 and refuses to manage the desktop profile.

## Development and packaging

- Source layout: `client.js` (console, capture, filtering, delay, state machine), `index.js` (host route and child-process protocol), `Viewer.cs` (native window / global hotkey / ratio), `viewer.html` (audience renderer). Frames and state machine: [docs/protocol.md](docs/protocol.md) (Chinese).
- Rebuild `Viewer.exe`: from the repo root, `powershell -ExecutionPolicy Bypass -File .\build.ps1` (Windows .NET Framework `csc.exe`); `-Verify` produces `VerifyViewer.exe` with the `capture` test command.
- `npm pack` builds the installer. The package carries runtime files only (`files` in `package.json`), not `tests/` or `docs/`.
- Test entry and coverage: `tests/run_all.py`; after a change run `npm test` and `python tests/run_all.py`.

## Changelog

Full 2.5.0-rc.1 changes are in [CHANGELOG.md](CHANGELOG.md).

## License

Code under [MIT](LICENSE). WebView2 components follow the [Microsoft license](WebView2.LICENSE.txt).
