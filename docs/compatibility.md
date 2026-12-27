# 兼容性

本文说明 DSH 主播模式 2.5.0-rc.1 面向哪些环境、依赖什么宿主契约、哪些已经验证、哪些还没有。声明范围不等于验证结果，表格最后一列给出证据或边界。

## 版本表

| 插件版本 | DSH Desktop | 状态 | 证据 / 边界 |
| --- | --- | --- | --- |
| **2.5.0-rc.1**（`test` 分支） | 目标 **0.3.0-rc.2**；`package.json` 的 `engines.dsh` 为 `^0.2.2-rc.5 \|\| ^0.3.0-rc.2 \|\| ^0.4.0-rc.1` | 候选版。合成页面与隔离宿主的自动化已跑；真实 DSH Desktop、OBS、会议软件未验收。0.4.0-rc.1 只在隔离沙箱 CLI 中核对过加载与入口 | [验证范围](verification.md) |
| 2.2.1-rc.1（提交 `1970826`） | 0.3.0-rc.2；保留 0.2.2-rc.5 声明 | 上一基线，本轮用作回归对照 | `git show 1970826`；旧 README |
| 2.2.0 | 0.2.2-rc.5 | 上一正式发布；本轮未复测 | 2.2.0 发行包的 README |
| 2.1.1 及更早 | 0.2.2-rc.5 及更早 | 历史版本，不在本轮范围 | — |

> `engines.dsh` 是安装器的兼容声明范围，不是逐项实测清单。本轮实际目标是 DSH Desktop 0.3.0-rc.2；0.2.2-rc.5 只保留声明和旧 DOM 形状的兼容用例，没有在这个版本的真实桌面上重跑。

### 本轮环境快照（2026-12-14 只读采集）

| 项目 | 实测 | 对验收的意义 |
| --- | --- | --- |
| 系统 | Windows 10 家庭中文版 22H2（10.0.19045），x64 | 满足 Windows x64 |
| DSH Desktop | 0.3.0-rc.2，build `7196f87a…` | 目标版本在机 |
| Electron / Node / WebView2 | 44.11.5 / 24.22.3 / 158.0.4370.61 | WebView2 依赖满足 |
| 显示 | 单屏 1707×960 逻辑像素（2560×1440，150% 缩放），无第二屏 | 副屏摆放与双屏项不可验 |
| OBS | 未安装 | OBS 窗口采集验收被阻塞 |
| 腾讯会议 | 3.46.11.413 已安装，未启动、未入会 | 未验证接收端 |
| 采集时生效的 streamer 插件 | 另一份 `@local/dsh-streamer-mode` 2.2.0，不是本仓库候选版 | 本轮没有替换或重启正在运行的桌面版 |
| PATH 上的 `dsh` | npm 安装的 0.2.2-rc.5，拒绝管理 desktop profile | 不要用它回滚桌面版，见 [回滚](rollback.md) |
| CUA 输入能力 | `systemInput=false`（只有窗口级键盘） | 全局 `Ctrl+Shift+B` 只能人工验证 |

## 运行环境

| 项目 | 要求 | 说明 |
| --- | --- | --- |
| 操作系统 | Windows x64 | `package.json` 声明 `os: ["win32"]`、`cpu: ["x64"]`；不支持 macOS、Linux、TUI 或远程宿主 |
| DSH | DSH Desktop，声明范围 `^0.2.2-rc.5 \|\| ^0.3.0-rc.2` | 本轮目标是 0.3.0-rc.2 |
| WebView2 | Microsoft Edge WebView2 Runtime | 观众窗口是本地 WebView2 窗口，不访问外网 |
| 屏幕 | 普通窗口，不置顶 | 双屏时优先副屏；用控制台的 **定位窗口** 呼出 |
| 浏览器（仅开发测试） | Playwright + Chromium，或 `CHROME_PATH` 指向本机 Chrome | 只跑 `tests/` 时需要；使用插件不需要 |

## 依赖的宿主契约

插件不修改 DSH 源码，依赖下面这些桌面版契约。DSH 升级后这些契约可能变化，升级后先做一次 [手动验收](#升级后的手动验收)。

| 契约 | 用途 | 风险 |
| --- | --- | --- |
| 同源 `POST /streamer-mode/viewer`，请求头 `X-Streamer: 2`、`Content-Type: application/json`，JSON 请求体带 `action` / `id` / `revision` / `frame` | 客户端向宿主打开、暂停、显示、查询状态、定位和关闭观众窗 | 宿主校验 `connection.requestRejection` 与旧请求；路由注册使用目标版的 `webServer.register` 选项（含 `auth: 'required'`）。**旧版 0.2.2-rc.5 是否接受该选项未验证。** |
| `window.__ModuleLoader__.load`，`package.json` 的 `dsh.client` 注入 `@deepseek-ai/dsh-client-ui-chat` | 加载主窗口控制台 | 与 DSH 客户端模块加载器一致，旧版亦用 |
| 会话 DOM 标记 `[data-conversation-content]`、`[data-conversation-session]`、`[data-conversation-variant="embedded"]`、`[data-chat-flow]`、`[data-chat-flow-kind]`、`[data-composer-*]`、`[data-slot="sidebar"]`、`[data-rightbar-col]` 等 | 判断可见主会话、隐藏区域、捕获样式和滚动位置 | 0.3.x 标记已在合成页面验证；0.2.x 形状（`#app` + `data-slot`）保留兼容用例 |
| 标准输入输出 | 宿主以 base64 JSON 行和 `front` 行驱动 `Viewer.exe`；观众窗回 `ready` / `shown` / `failed` / `locked` / `hotkey` | 只走本机管道；`hotkey` 只在热键注册成功时出现 |
| Win32 全局热键 `Ctrl + Shift + B` | 观众窗口打开期间注册（`MOD_CONTROL \| MOD_SHIFT \| MOD_NOREPEAT`） | 被其他程序占用时 `hotkey:false`，控制台会提示；主窗口内聚焦快捷键仍可用 |

### 帧与响应契约（2.5.0-rc.1）

- `frame.presentation = { fontScale: 1 | 1.25 | 1.5 | 2, ratio: 'auto' | '16:9' | '9:16' | '4:3', pen: boolean, spotlight: boolean, coverText: string, coverColor: '#rrggbb' }`
- `frame.pointer = [x, y]`：源视口像素坐标；可和 `scrollOnly: []` 同帧发送。
- `pause` 的 `frame` 为 `{ presentation }`；手动恢复的第一帧带 `frame.resume = true`。
- `status`、`show`、`pause` 成功时返回 JSON `{ paused: boolean, hotkey: boolean }`；客户端只在 `paused` 为 `true` 时进入暂停态。`hotkey:false` 表示全局快捷键没有注册。
- 延迟队列有界；手动遮屏（`pause` 请求）、自动遮屏（`capture()` 返回 cover 时清空队列并直接 `show`）、定格、切换会话、隐私相关设置变化会立刻清空队列。**任何遮屏都不经过延迟队列**。

更细的字段和状态机见 [协议](protocol.md)。

## 已验证与未验证

### 已验证（合成数据）

- 当前 0.3.x DOM 标记与旧版 DOM 形状：主会话捕获、嵌入会话排除、多会话时停止同步并遮屏。
- 隐私过滤、隐藏选项、滚动增量、定格、预设、手动隐藏偏好持久化。
- 2.5.0-rc.1 新增项的合成用例与隔离宿主用例。
- 随仓库的 `tests/` 使用合成页面和 mock `/streamer-mode/viewer` 响应，不读取任何真实会话。
- 隔离安装/回滚**机制演练** 24/24：全合成 `DSH_HOME` 中，`2.2.1-rc.1`（1970826）基线 → `2.2.0` 第二个包（**不是 2.5.0-rc.1**）→ 两种回滚都回到字节级一致；live profile 未改。这项只验证安装器层，没有加载 UI。

### 未验证（发布前仍需实机确认）

- 在真实 DSH Desktop 0.3.0-rc.2 中安装、重启、加载并打开真实观众窗口。
- 本轮没有替换正在运行的 `@local/dsh-streamer-mode` 2.2.0，也没有重启 DSH。
- OBS 窗口采集（本机未安装 OBS）；腾讯会议接收端（已装 3.46.11.413，未启动、未入会）。
- 副屏与多显示器摆放（本机单屏 1707×960，150% 缩放）、竖屏窗口。
- 全局 `Ctrl + Shift + B` 的真实按键触发（CUA `systemInput=false`，只能人工验证）、其他程序占用热键的冲突、以及热键未注册时的界面提示。
- 0.2.2-rc.5 真实桌面的运行；本轮只有旧 DOM 形状的合成用例。
- 长时间内存趋势、真实读屏软件、真实中文输入法、真实超长会话。
- 真实 profile 上的 2.5.0-rc.1 安装、升级、回滚演练（见 [回滚](rollback.md)）。

## 升级后的手动验收

每次升级 DSH Desktop 或本插件后，用一个**不含真实敏感内容**的会话按顺序做：

1. 打开主窗口右下角的 **主播模式**，确认面板出现且没有旧版本残留控件。
2. 点 **打开观众窗口**，确认只出现一个 `DSH · 观众窗口`；没有第二个旧入口或重复窗口。
3. 看一遍观众窗口：左侧栏、标题、右栏、草稿、思考、工具日志、图片等默认隐藏项仍在；常见邮箱、路径、密钥被替换。
4. 滚一下主窗口，确认观众窗口只做增量滚动，不闪回。
5. 切到另一个主会话，确认自动遮屏；切回后手动恢复。
6. 依次试 **定格 → 恢复**、**遮屏 → 恢复**。
7. 2.5.0 新增项：改字号、比例、延迟、遮屏文字/底色；开聚光灯和画笔；用 `Ctrl + Shift + B` 触发全局遮屏；试一次保存失败提示（可在 DevTools 里把 localStorage 写满或替换 setItem，仅测试时做）。
8. 点 **结束** 或关闭观众窗口，确认进程退出、控制台回到空闲。

任何一步不对，按 [回滚](rollback.md) 回上一个版本。

## 已知限制

- 规则不识别图片里的文字；未输出完整的值可能漏掉。共享前先查看观众窗口。
**同步右侧网页**：取消勾选「右侧文件和终端」，再勾选「同步右侧网页（仅本次）」。桌面版每 250 毫秒检查可见网页，画面变化时发送截图。截图中的文字不会自动脱敏。网页版只同步同源网页文字，不读取跨域网页。

- 其他外部预览、原生菜单、视频、画布、弹层和跨域 iframe 不复制；终端用 canvas 渲染时也不会显示。
- 隐藏区域后文字会重新排版；切换隐藏选项时画面可能跳一下。
- 切换保护依赖 DSH 的会话标识；面板提示「未识别会话」时，先用遮屏再切换。
- 观众窗口不置顶，也不会主动抢焦点；双屏时请把它放到副屏。
- 浏览器本地存储不可写时，2.5.0 会提示保存失败并阻止静默回退（具体行为见 [使用指南](../README.md#配置与保存失败)）。
- 延迟保护只延迟普通内容更新；手动遮屏、自动遮屏、定格、切会话和隐私变化立即处理。

相关：[回滚](rollback.md) · [验证范围](verification.md) · [更新日志](../CHANGELOG.md)
