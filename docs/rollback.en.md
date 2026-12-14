# Rollback

When and how to return to `2.2.1-rc.1` (commit `1970826`) or `2.2.0`, what to check afterwards, and how far this round's verification goes.

## When to roll back

- The **主播模式** entry is missing from the bottom-right of the main window, or the panel will not open.
- The audience window will not open, opens twice, is black, errors, or keeps showing new content after you stop syncing.
- Switching the main session does not cover automatically, or old content is still visible after covering.
- Global `Ctrl + Shift + B` gets stuck or is often taken by another program.
- The DSH main window hangs or crashes and you suspect this plugin.

Do not swap files mid-stream. Click **遮屏** or **结束** first, then follow the steps below.

## Before upgrading

1. Note the current plugin version and source (the Plugins page shows `2.5.0-rc.1`).
2. Make a **private backup** of `%DSH_HOME%\profiles\desktop` somewhere that is never committed (an encrypted disk or a local backup folder). It contains your personal configuration; keep it out of repositories, chats and tickets.
3. Keep the installer for the version you want to return to. The previous baseline is `2.2.1-rc.1` at commit `1970826`; you can also return to the `2.2.0` release. If you have no package yet, `npm pack` from the pinned commit (do not switch branches under your live checkout):

   ```powershell
   git worktree add ..\streamer-mode-1970826 1970826
   Push-Location ..\streamer-mode-1970826
   npm pack
   Pop-Location
   ```

4. You can close the audience window and console. Hidden preferences, font scale and ratio live in the DSH page's browser local storage, not in the plugin directory; replacing the plugin does not delete them.

## Rollback routes

All routes start the same way: click **结束** → **fully quit DSH Desktop** (including the tray; no `DeepSeek Harness` or `Viewer.exe` in Task Manager) → roll back → restart.

### Route A: whole-directory snapshot (safest, recommended)

1. Overwrite `%DSH_HOME%\profiles\desktop` with the private `profiles\desktop` backup made before upgrading.
2. Restart DSH Desktop and run the [post-rollback checks](#after-rollback).

### Route B: restore the manifests, then reinstall from the Plugins page

1. Copy `package.json` and `pnpm-lock.yaml` from the backup back into `%DSH_HOME%\profiles\desktop`. Leave `node_modules` alone for now.
2. Open DSH Desktop's **Plugins** page and let it reinstall/repair from the restored lockfile (or reinstall from the package).
3. Restart DSH Desktop and check every item.

### Route C: remove and reinstall in the Plugins page

1. After fully quitting DSH, open DSH Desktop's **Plugins** page.
2. Remove the `2.5.0-rc.1` install of `@xiaofang1998/dsh-streamer-mode`.
3. Install the previous version: the tgz built from commit `1970826` for `2.2.1-rc.1`, or the GitHub Release tgz for `2.2.0`.
4. Do not enable `@local/dsh-streamer-mode` and the public package together. If you previously used the local build, remove the public package first, then re-enable the local one.
5. Restart DSH Desktop and check every item.

> **Do not copy `dsh plugin --profile desktop ...` from generic docs.** On this machine the `dsh` on PATH is the npm-installed 0.2.2-rc.5; `dsh plugin --profile desktop ls` exits 1 with `profile "desktop" is managed exclusively by the Electron application`. The desktop profile is managed by the Electron CLI carrier inside the desktop installation (`ELECTRON_RUN_AS_NODE=1` + `dsh-desktop-host/lib/cli.js` in app.asar). This round ran that carrier only against a synthetic `DSH_HOME`; do not treat it as a verified procedure for the real profile. Use the Plugins page for the desktop app.

## After rollback

- [ ] The Plugins page shows only the restored version (`2.2.1-rc.1` or `2.2.0`); no 2.5 controls (font scale, ratio, delay, spotlight, pen, custom scenes, pre-flight check, timer).
- [ ] **主播模式** appears at the bottom-right and the panel opens; there is only one **打开观众窗口** entry.
- [ ] Opening the audience window creates exactly one `DSH · 观众窗口`; no duplicate window.
- [ ] Previous hidden preferences and manual checks are still there; hidden regions, sensitive-field masking and switch protection work with the old behaviour.
- [ ] **定格**, **遮屏** and **恢复** work.
- [ ] The old `Ctrl + Shift + B` behaviour is back (only while the DSH main window is focused); no global hotkey after exit.
- [ ] After **结束** or closing the audience window, `Viewer.exe` exits and the console returns to idle.

## Preferences and leftovers

| Local-storage key | 2.2.1 and earlier | 2.5.0-rc.1 | After rollback |
| --- | --- | --- | --- |
| `dsh.streamer-mode.preferences.v1` | reads `preset` / `overrides` | same key; `preset` may also be `scene:<name>` | Old version keeps manual `overrides`; an unrecognised `scene:` preset starts as `original`, manual overrides still apply |
| `dsh.streamer-mode.view.v1` | not read | font scale, ratio, pen, spotlight, cover text/colour, delay | Stays in the browser; the old version ignores it and 2.5 reads it again after re-upgrading |
| `dsh.streamer-mode.scenes.v1` | not read | custom-scene snapshots | Same as above |
| Mask words, temporary hidden words | not persisted | not persisted | Gone after a page refresh |

To reset fully: click **恢复默认** in the 2.5 console; or, only if you really want to erase settings, remove the keys from the DSH page DevTools console, e.g. `localStorage.removeItem('dsh.streamer-mode.view.v1')`. Do not edit the DSH profile's `cordis.patch.yml` or `package.json` unless you know what you are doing.

## If DSH will not start

- Fully quit DSH; restore `profiles\desktop` from the private backup following route A/B, then restart.
- If you originally installed a linked local build (`@local/dsh-streamer-mode`), keep exactly one streamer bundle after rollback: remove the public package first, then restore the local link. Never leave both enabled.
- The global hotkey is not written to the registry. Closing the audience window or exiting its process releases it; after a DSH crash, end any leftover DSH/`Viewer.exe` processes.

## How far this round was verified

The 2026-12-14 isolation drill (`20261214-drill-01`) passed **24/24 checks**, within these boundaries:

- It used a **synthetic** `DSH_HOME` and desktop profile, installing local tgz files offline through the desktop's own Electron CLI carrier.
- The baseline was the `2.2.1-rc.1` tgz built from commit `1970826`; the second package was the existing `2.2.0` tgz — **not 2.5.0-rc.1**.
- Rollback A (whole-directory snapshot) and rollback B (restore `package.json` + `pnpm-lock.yaml`, then `plugin install --offline`) both returned to a byte-identical baseline (version, bundles, 15 file sha256 values, lock hash).
- The live profile's hashes and directory metadata digest were unchanged across the drill (7973 entries); no user configuration was modified.
- **No** real DSH window was started, no UI was loaded, no audience window was opened, and OBS/meeting software was not tested. Installing and rolling back 2.5.0-rc.1 on the real profile has not been rehearsed.

See also: [Compatibility](compatibility.en.md) · [Verification scope](verification.md) · [Changelog](../CHANGELOG.md)
