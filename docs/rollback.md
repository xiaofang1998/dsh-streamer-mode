# 回滚

什么时候回滚、怎么回到 `2.2.1-rc.1`（提交 `1970826`）或 `2.2.0`，回滚后确认什么，以及本轮验证到哪一步。

## 什么时候回滚

- 主窗口右下角没有 **主播模式** 入口，或入口出现但面板打不开。
- 观众窗口打不开、打开两个、黑屏、报错，或停止同步后仍显示新内容。
- 切换主会话没有自动遮屏，或遮屏后还能看到旧画面。
- 全局 `Ctrl + Shift + B` 把系统卡住、无法释放或经常被占用。
- DSH 主窗口异常卡顿、崩溃，且怀疑与本插件有关。

不要在直播中直接替换文件。先点 **遮屏** 或 **结束**，再按下面的步骤操作。

## 升级前的准备

1. 记下当前的插件版本和来源（插件管理页里能看到 `2.5.0-rc.1`）。
2. 做一份**私有备份**：复制 `%DSH_HOME%\profiles\desktop` 到不会提交的地方（例如本机的加密盘或备份目录）。备份里有你的个人配置，不要放进仓库、聊天或工单。
3. 留好要回退到的安装包。本轮上一基线是提交 `1970826` 的 `2.2.1-rc.1`；也可以回到 Release 的 `2.2.0`。没有现成包时，在固定提交上 `npm pack`（先别在正在使用的 checkout 上切分支）：

   ```powershell
   git worktree add ..\streamer-mode-1970826 1970826
   Push-Location ..\streamer-mode-1970826
   npm pack
   Pop-Location
   ```

4. 观众窗口和控制台不用留。隐藏偏好、字号、比例等存在 DSH 页面的浏览器本地存储里，不在插件目录；替换插件不会删除它们。

## 回滚路线

前提都一样：点 **结束** → **完全退出 DSH Desktop**（含托盘，任务管理器里没有 `DeepSeek Harness` 与 `Viewer.exe`）→ 回滚 → 重启。

### 路线 A：整目录快照（最稳，推荐）

1. 用升级前的 `%DSH_HOME%\profiles\desktop` 私有备份**整个覆盖回来**。
2. 重启 DSH Desktop，按 [回滚后检查](#回滚后检查) 确认。

### 路线 B：只还原清单，再让插件管理器重装

1. 把备份里的 `package.json` 与 `pnpm-lock.yaml` 复制回 `%DSH_HOME%\profiles\desktop`。`node_modules` 可以先不动。
2. 打开 DSH Desktop 的 **插件** 管理页，让它按恢复后的 lockfile 重新安装/修复（或使用插件页的安装包重装）。
3. 重启 DSH Desktop，逐项确认。

### 路线 C：插件管理页移除再安装

1. 完全退出 DSH 后，打开 DSH Desktop 的 **插件** 管理页。
2. 移除 `@xiaofang1998/dsh-streamer-mode` 的 `2.5.0-rc.1` 安装。
3. 安装上一版本：`2.2.1-rc.1` 用提交 `1970826` 打出的 tgz 或固定提交；`2.2.0` 用 GitHub Release 的 tgz。
4. 不要同时启用 `@local/dsh-streamer-mode` 和公开包。之前如果用的是本地版，先移除公开包，再重新启用本地版。
5. 重启 DSH Desktop，逐项确认。

> **不要照抄 `dsh plugin --profile desktop ...`。** 本机 PATH 上的 `dsh` 是 npm 安装的 0.2.2-rc.5，执行 `dsh plugin --profile desktop ls` 会以 `profile "desktop" is managed exclusively by the Electron application` 退出 1。能管理 desktop profile 的是桌面安装里的 Electron CLI 载体（`ELECTRON_RUN_AS_NODE=1` + app.asar 内的 `dsh-desktop-host/lib/cli.js`）；本轮只在一个合成 `DSH_HOME` 上跑过它，不要在真实 profile 上把它当已验流程。桌面版正常请走插件管理页。

## 回滚后检查

- [ ] 插件页只显示回退后的版本（`2.2.1-rc.1` 或 `2.2.0`），没有 2.5 的控件（字号、比例、延迟、聚光灯、画笔、自定义场景、开播检查、计时）。
- [ ] 右下角 **主播模式** 正常出现，面板能打开；只有 **打开观众窗口** 一个入口。
- [ ] 打开观众窗口，只出现一个 `DSH · 观众窗口`；没有重复窗口。
- [ ] 原来的隐藏偏好和手动勾选仍在；隐藏区域、敏感字段过滤和切换保护仍按旧版行为工作。
- [ ] 点 **定格**、**遮屏** 和 **恢复**，流程正常。
- [ ] 旧的 `Ctrl + Shift + B` 行为恢复为「DSH 主窗口聚焦时」触发；退出后不再有全局热键。
- [ ] 结束或关闭观众窗口后，`Viewer.exe` 退出，控制台回到空闲。

## 偏好与残留数据

| 本地存储键 | 2.2.1 及更早 | 2.5.0-rc.1 | 回滚后 |
| --- | --- | --- | --- |
| `dsh.streamer-mode.preferences.v1` | 读取 `preset` / `overrides` | 同一键；`preset` 还可能是 `scene:<名字>` | 旧版会保留手动 `overrides`；遇到不认识的 `scene:` 预设按 `original` 起动，手动覆盖仍生效 |
| `dsh.streamer-mode.view.v1` | 不读取 | 字号、比例、画笔、聚光灯、遮屏文字/颜色、延迟 | 留在浏览器里，旧版忽略；重新升级回来还在 |
| `dsh.streamer-mode.scenes.v1` | 不读取 | 自定义场景快照 | 同上 |
| 屏蔽词、临时隐藏词 | 不落盘 | 不落盘 | 随页面刷新消失 |

如果需要彻底重置：先在 2.5 控制台点 **恢复默认**；或只在确认要清空设置时，在 DSH 页面的开发者控制台执行 `localStorage.removeItem('dsh.streamer-mode.view.v1')` 等删除对应键。不要编辑 DSH profile 的 `cordis.patch.yml` 或 `package.json`，除非你明确知道自己在做什么。

## 如果无法进入 DSH

- 先完全退出 DSH；按上面的路线 A/B 从私有备份恢复 `profiles\desktop`，再重启。
- 如果之前是本地链接安装（`@local/dsh-streamer-mode`），回滚后也要保持只有一个 streamer bundle：先移除公开包，再恢复本地链接，不要同时留两个版本。
- 全局热键不写注册表。观众窗口关闭或进程退出即释放；DSH 崩溃后结束残留的 DSH/`Viewer.exe` 进程即可。

## 本轮验证到哪一步

2026-12-14 的隔离演练（`20261214-drill-01`）**24/24 项检查通过**，边界如下：

- 在一个**全合成**的 `DSH_HOME` / desktop profile 中，用桌面版自带的 Electron CLI 载体离线安装本地 tgz。
- baseline 是提交 `1970826` 的 `2.2.1-rc.1` tgz；第二个包用的是仓库已有的 `2.2.0` tgz（**不是 2.5.0-rc.1**）。
- 回滚 A（整目录快照）和回滚 B（还原 `package.json` + `pnpm-lock.yaml` 后 `plugin install --offline`）都回到与 baseline 字节级相同的状态（版本、bundles、15 个文件 sha256、lock 哈希）。
- live profile 的哈希与目录元数据摘要在演练前后一致（7973 项）；演练没改任何用户配置。
- **没有**启动真实 DSH 窗口、没有加载 UI、没有打开观众窗、没有测 OBS 或会议。真实 profile 上的 2.5.0-rc.1 安装/回滚尚未演练。

相关：[兼容性](compatibility.md) · [验证范围](verification.md) · [更新日志](../CHANGELOG.md)
