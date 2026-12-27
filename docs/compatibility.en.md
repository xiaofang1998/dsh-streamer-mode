# Compatibility

This page records the environments and host contracts DSH Streamer Mode 2.5.0-rc.1 is built for, and what has or has not been verified. A declared range is not a test result; the last column says what backs each row.

## Version matrix

| Plugin | DSH Desktop | Status | Evidence / boundary |
| --- | --- | --- | --- |
| **2.5.0-rc.1** (`test` branch) | Target **0.3.0-rc.2**; `engines.dsh` is `^0.2.2-rc.5 \|\| ^0.3.0-rc.2 \|\| ^0.4.0-rc.1` | Candidate. Synthetic-page and isolated-host automation passes; real DSH Desktop, OBS and meeting software have not been accepted. 0.4.0-rc.1 was only checked for load and entry in the isolated CLI sandbox | [Verification scope](verification.md) |
| 2.2.1-rc.1 (commit `1970826`) | 0.3.0-rc.2; keeps the 0.2.2-rc.5 claim | Previous baseline, used as the regression control | `git show 1970826`; old README |
| 2.2.0 | 0.2.2-rc.5 | Previous stable release; not re-tested in this round | README shipped in the 2.2.0 package |
| 2.1.1 and earlier | 0.2.2-rc.5 and earlier | Historical; outside this round | — |

> `engines.dsh` is an installer compatibility range, not a list of tested builds. This round targets DSH Desktop 0.3.0-rc.2. 0.2.2-rc.5 is kept as a declaration plus a legacy-DOM-shape test; it was not re-run on a real 0.2.2 desktop.

### Environment snapshot for this round (read-only, 2026-12-14)

| Item | Measured | Meaning for acceptance |
| --- | --- | --- |
| OS | Windows 10 Home 22H2 (10.0.19045), x64 | Meets Windows x64 |
| DSH Desktop | 0.3.0-rc.2, build `7196f87a…` | Target version present |
| Electron / Node / WebView2 | 44.11.5 / 24.22.3 / 158.0.4370.61 | WebView2 requirement met |
| Display | One screen, 1707×960 logical (2560×1440 at 150%), no second screen | Second-display placement cannot be checked |
| OBS | Not installed | OBS window capture acceptance is blocked |
| Tencent Meeting | 3.46.11.413 installed, never launched or joined | Receiver not verified |
| Streamer plugin active during collection | A different `@local/dsh-streamer-mode` 2.2.0, not this candidate | This round did not replace or restart the running desktop |
| `dsh` on PATH | npm-installed 0.2.2-rc.5; refuses to manage the desktop profile | Do not use it to roll back the desktop app, see [rollback](rollback.en.md) |
| CUA input | `systemInput=false` (window-level keyboard only) | The global `Ctrl+Shift+B` needs a manual check |

## Requirements

| Item | Requirement | Notes |
| --- | --- | --- |
| OS | Windows x64 | `package.json` declares `os: ["win32"]`, `cpu: ["x64"]`; macOS, Linux, TUI and remote hosts are not supported |
| DSH | DSH Desktop in the declared range `^0.2.2-rc.5 \|\| ^0.3.0-rc.2` | This round targets 0.3.0-rc.2 |
| WebView2 | Microsoft Edge WebView2 Runtime | The audience window is a local WebView2 window; it makes no outbound network requests |
| Display | A normal, non-topmost window | Prefer the second display; bring it forward with **定位窗口** |
| Browser (dev tests only) | Playwright + Chromium, or `CHROME_PATH` pointing at local Chrome | Needed only for `tests/`, not for using the plugin |

## Host contracts relied on

The plugin does not patch DSH. It relies on the desktop contracts below. They can change between DSH releases, so run the [manual acceptance](#manual-acceptance-after-upgrading) after every upgrade.

| Contract | Used for | Risk |
| --- | --- | --- |
| Same-origin `POST /streamer-mode/viewer` with `X-Streamer: 2`, `Content-Type: application/json`; JSON body carries `action` / `id` / `revision` / `frame` | Open, pause, show, query status, bring the window forward and close the audience window | The host keeps checking `connection.requestRejection` and stale requests; route registration uses the target-version `webServer.register` options (including `auth: 'required'`). **Whether 0.2.2-rc.5 accepts that option has not been verified.** |
| `window.__ModuleLoader__.load`; `package.json` `dsh.client` injects `@deepseek-ai/dsh-client-ui-chat` | Loads the console in the main window | Same client module loader used by the old build |
| Session DOM markers `[data-conversation-content]`, `[data-conversation-session]`, `[data-conversation-variant="embedded"]`, `[data-chat-flow]`, `[data-chat-flow-kind]`, `[data-composer-*]`, `[data-slot="sidebar"]`, `[data-rightbar-col]` and so on | Pick the visible main session and hide regions; capture styles and scroll positions | 0.3.x markers are covered by synthetic tests; the 0.2.x shape (`#app` + `data-slot`) also has a compatibility case |
| Standard input/output | Host drives `Viewer.exe` with base64 JSON lines and `front`; the viewer returns `ready` / `shown` / `failed` / `locked` / `hotkey` | Local pipes only; `hotkey` is sent when the global hotkey is registered |
| Win32 global hotkey `Ctrl + Shift + B` | Registered while the audience window is open (`MOD_CONTROL \| MOD_SHIFT \| MOD_NOREPEAT`) | If another program owns it, the host reports `hotkey:false` and the console warns; the focused-window shortcut still works |

### Frame and response contract (2.5.0-rc.1)

- `frame.presentation = { fontScale: 1 | 1.25 | 1.5 | 2, ratio: 'auto' | '16:9' | '9:16' | '4:3', pen: boolean, spotlight: boolean, coverText: string, coverColor: '#rrggbb' }`
- `frame.pointer = [x, y]` in source-viewport pixels; can be sent together with `scrollOnly: []`.
- A `pause` request sends `frame: { presentation }`; the first manually resumed frame carries `frame.resume = true`.
- Successful `status`, `show` and `pause` return JSON `{ paused: boolean, hotkey: boolean }`. The client enters paused only when `paused` is `true`. `hotkey:false` means the global shortcut is not registered.
- The delay queue is bounded. Manual cover (a `pause` request), automatic cover (a `capture()` cover clears the queue and goes straight to `show`), freeze, session switches and privacy-related settings changes clear the queue immediately. **No cover goes through the delay queue**.

For fields and state transitions see [protocol.md](protocol.md) (Chinese).

## Verified and not verified

### Verified (synthetic data)

- Current 0.3.x DOM markers and the legacy DOM shape: main-session capture, embedded-session exclusion, multi-session stop-and-cover.
- Privacy filtering, hidden options, incremental scrolling, freeze, presets and manual hidden-preference persistence.
- 2.5.0-rc.1 additions through synthetic and isolated-host cases.
- The bundled `tests/` use synthetic pages and mock `/streamer-mode/viewer` responses; they never read a real session.
- Isolated install/rollback **mechanism drill**, 24/24: in a fully synthetic `DSH_HOME`, baseline `2.2.1-rc.1` (1970826) → second package `2.2.0` (**not 2.5.0-rc.1**) → both rollback routes returned to a byte-identical state; the live profile was untouched. Installer layer only; no UI was loaded.

### Not verified (still needs a real-desktop check before release)

- Installing in a real DSH Desktop 0.3.0-rc.2, restarting, loading and opening the real audience window.
- This round did not replace the running `@local/dsh-streamer-mode` 2.2.0 or restart DSH.
- OBS window capture (OBS is not installed here); Tencent Meeting receiver (3.46.11.413 installed, never launched or joined).
- Second-display and multi-monitor placement (one screen, 1707×960 at 150% scaling), portrait window.
- Real key presses for global `Ctrl + Shift + B` (CUA `systemInput=false`, so manual only), hotkey conflicts with other programs, and the unregistered-hotkey message path.
- Running on a real 0.2.2-rc.5 desktop; this round only has a synthetic legacy-DOM test.
- Long-run memory trend, real screen readers, real Chinese IME, very long real sessions.
- Installing, upgrading and rolling back 2.5.0-rc.1 on the real profile (see [rollback](rollback.en.md)).

## Manual acceptance after upgrading

After every DSH Desktop or plugin upgrade, use a session with **no real sensitive content** and check, in order:

1. Open **主播模式** at the bottom-right of the main window. The panel appears with no leftover controls from an older version.
2. Click **打开观众窗口**. Exactly one `DSH · 观众窗口` appears; no second old entry or duplicate window.
3. Look at the audience window: sidebar, title, right rail, draft, reasoning, tool logs, images and other defaults stay hidden; email addresses, paths and keys are replaced.
4. Scroll the main window. The audience window scrolls incrementally without jumping back.
5. Switch to another main session. It covers automatically; switch back and resume manually.
6. Try **定格 → 恢复** and **遮屏 → 恢复** in turn.
7. 2.5.0 additions: change the font size, ratio, delay, cover text/colour; turn on spotlight and pen; trigger the global cover with `Ctrl + Shift + B`; try a save-failure warning (in DevTools only: replace `setItem` or fill localStorage).
8. Click **结束** or close the audience window. The process exits and the console returns to idle.

If any step fails, [roll back](rollback.en.md) to the previous version.

## Known limits

- Rules do not recognise text inside images; values that have not been fully emitted can leak. Check the audience window before sharing.
**Right-side browser:** Clear 右侧文件和终端, then enable 同步右侧网页（仅本次） for this session. Desktop checks the visible page every 250 ms and sends changed snapshots. Text in screenshots is not redacted. Web mode mirrors same-origin text only.

- other external previews, native menus, video, canvas, overlays and cross-origin iframes are not copied; terminals drawn on canvas are not shown either.
- Hiding regions reflows text; toggling hidden options may shift the picture.
- Switch protection depends on the DSH session marker. When the panel says the session is unrecognised, cover before switching.
- The audience window is not topmost and does not steal focus; put it on the second display.
- When browser local storage cannot be written, 2.5.0 warns about the failed save and stops the silent fallback (see [settings and save failures](../README.en.md#settings-and-save-failures)).
- Delay protection delays ordinary content updates only. Manual cover, automatic cover, freeze, session switches and privacy changes are immediate.

See also: [Rollback](rollback.en.md) · [Verification scope](verification.md) · [Changelog](../CHANGELOG.md)
