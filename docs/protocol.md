# 2.5.0-rc.1 协议与状态机

这份文档写给维护者，记录 2.5.0-rc.1 的双窗口数据流、帧字段、宿主接口和状态机。协议不是公开 API，客户端、宿主和 `Viewer.exe` 随同一个包一起发布，可以一起修改。

## 三层结构

```
DSH 主窗口 (client.js)
   │  POST /streamer-mode/viewer  (same-origin, X-Streamer: 2, JSON)
   ▼
DSH 宿主 (index.js)
   │  stdin: base64(JSON 帧) 或 front 行
   │  stdout: {"type": "ready" | "shown" | "failed" | "locked" | "hotkey", ...}
   ▼
Viewer.exe (WinForms + WebView2) ── 加载 viewer.html / 原生遮屏面板 / 全局热键
```

- 主窗口只负责采集和发帧；观众窗口只读（iframe `inert`、`pointer-events:none`、无脚本、无外链）。
- `Viewer.exe` 在本地 WebView2 里渲染 `viewer.html`，把遮屏和窗口比例做在原生层，并在观众窗口存在期间注册系统热键。
- 观众窗不置顶，默认放在副屏。

## HTTP 路由

`POST /streamer-mode/viewer`，只接受同源请求。必须带 `Content-Type: application/json` 与 `X-Streamer: 2`。宿主会先检查 `connection.requestRejection`，路由声明 `auth: 'required'`。请求体上限 12,000,000 字符（超过返回 413）。

请求体：

```json
{ "action": "show", "id": "<客户端会话 uuid>", "revision": 42, "frame": { } }
```

`id` 必须是非空字符串，`revision` 必须是安全整数。`status` 与 `front` 不推进 revision，`open`、`show`、`pause`、`close` 推进。服务端对 `show` 与 `pause` 只接受大于 `session.revision` 的 revision；更小的 revision 返回 200 和当前状态，不应用帧。

### 动作

| action | frame | 行为 | 成功响应 |
| --- | --- | --- | --- |
| `open` | 无 | 启动 `Viewer.exe`，等 `ready`，记录 `hotkey` | `200 {paused, hotkey}`；已有窗口 409；启动失败 500 |
| `show` | 见下 | 显示一帧（或轻量指针帧） | `200 {paused, hotkey}` |
| `pause` | `{presentation}` | 立即遮屏；用 `presentation.coverText` / `coverColor` 做封面 | `200 {paused, hotkey}` |
| `status` | 无 | 读当前状态，供 2 秒心跳使用 | `200 {paused, hotkey}` |
| `front` | 无 | 把观众窗口调前并激活 | `200 {paused, hotkey}` |
| `close` | 无 | 关闭观众窗口与子进程 | `200 {paused:false, hotkey}` |

其他错误：403 鉴权/方法/头不对，400 请求体或字段不合法，410 会话 id 不匹配或已经关闭，413 请求体过大，500 子进程或 WebView2 失败。

**`paused` 的语义**：客户端只在成功响应的 `paused === true` 时进入「已遮屏」。`pause` 请求发出后若响应 `paused !== true`，客户端回到请求前的状态，不能显示已遮屏。观众端热键触发的遮屏由宿主在收到 `{"type":"hotkey"}` 后把 `paused` 记为 `true`，下一次 `status` 心跳（2 秒）返回；客户端只在这一刻进入暂停态。

**`hotkey` 的语义**：`Viewer.exe` `ready` 时报告是否成功注册 `Ctrl + Shift + B`。`hotkey:false` 时客户端显示「系统热键未注册，页面内 Ctrl+Shift+B 仍可用」，并在窗口内 `keydown` 自己处理遮屏（`hotkey:true` 时不再重复发送 pause，等宿主状态）。

**迟到回执**：客户端用 `session.resumeEpoch` 标记每一次手动恢复。恢复前发出、恢复后才返回的 `paused:true` 回执会被丢弃（连同 `paused:true` 的 `show` 响应）；`resumeEpoch` 变化后，晚到的 `paused:true` 不会把刚恢复的画面重新按回「已遮屏」，也不会重新置回 `resume` 参数。在首帧 resume 响应返回前（`resumeAwaiting`），`status` 的 `paused:true` 也暂时不生效。

## 帧字段

普通帧（完整捕获）至少包含 `markup`（字符串）、`w`、`h`（有限数值）；也可以是 `{cover: "文字"}`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `markup` | string | 处理后的 DOM HTML。空串表示轻量帧（只带 `scrollOnly` 或 `pointer`） |
| `w`, `h` | number | 源视口 CSS 像素，用于 iframe 尺寸和指针映射 |
| `htmlAttrs`, `bodyAttrs` | `[name, value][]` | 根元素的属性（主题等） |
| `css` | string | 样式表文本；首次和样式变化时发送，观众端写入 iframe 的 `<style>` |
| `scrollOnly` | `[slot, left, top, tail][]` | 增量滚动；不带 `markup` 时应用。`tail` 非 0 时贴底 |
| `pointer` | `[x, y]` 或 `null` | 源视口 CSS 像素指针位置；`null` / `[]` 清空 |
| `presentation` | object | 见下；每帧携带全量六字段 |
| `resume` | `true` | 只出现在手动恢复后的第一帧（仅一次）；该帧立即发送且绕过延迟 |
| `cover` | string | 遮屏文字；自动遮屏时为固定提示（如「等待返回 DSH 会话」「内容含私钥，已自动遮屏」） |

### `presentation`

```ts
type Presentation = {
  fontScale: 1 | 1.25 | 1.5 | 2
  ratio: 'auto' | '16:9' | '9:16' | '4:3'
  pen: boolean
  spotlight: boolean
  coverText: string       // 宿主 trim 后 ≤ 200 字；默认「画面已暂停」
  coverColor: '#rrggbb'   // 默认 '#161920'
}
```

- 宿主 `normalizePresentation` 会把非法值替换为默认值：字号集合外的值回 1，非法比例回 `auto`，布尔只认 `true`，`coverColor` 必须是 6 位十六进制，`coverText` 空串回默认。
- 观众端按字段合并（sticky）：缺省字段保持上次的值，不会整包重置。
- `fontScale` 只把观众 iframe 内文本的 `font-size` 和数值 `line-height` 同比放大；1× 时还原。不动遮屏文字。
- `ratio` 在观众端把画面等比放进居中舞台（多出部分为深色留边）；原生 `Viewer.exe` 同时把窗口客户区调成该比例。`auto` 恢复开始切换比例前的窗口位置与大小。
- `pen` 只作用于观众窗口本地：底部工具条「画笔 / 箭头 / 清除」，黄线自由画或箭头，画布只接受舞台内的指针。笔画不上传、不共享、不落盘。
- `spotlight` 在 live 且有 `pointer` 时整屏压暗并开一个以指针为圆心的柔光圆孔；看不到指针就不显示。
- 任何 cover、切会话、手动恢复（`resume:true`）都会清空观众端笔画；关闭 `pen` 或遮屏后恢复也会清。

### 延迟保护（客户端队列）

- 选项为 0 / 2 / 5 秒，默认 0；只延迟 `show`。
- `delaySec > 0` 时，捕获的帧进入有界队列（上限 8 帧、约 6,000,000 字符串字符；`pending.length === 0` 时允许第一帧超过字符数上限），按 `due = now + delay` 发送；滚动不再走 `scrollOnly`，而是完整捕获。
- **队列防饿死**：8 帧满时，新帧不再丢最旧，而是进入唯一的“待入队”槽（只保留最新 1 帧，`host.dataset.delayDeferred = 'true'`）。有槽位/字符余量时按 due 插入，`#delayState` 可能显示「延迟队列 8/8 · 待入队 1 · 延迟 5 秒」。待入队帧仍受 `MAX_DELAY_CHARS` 限制。
- **立刻清空队列的动作**：手动 pause、宿主回报 `paused:true`、freeze、guard 切会话、屏蔽词修改、隐藏项/guard 变化、临时隐藏增删、场景切换。设置/隐藏项/预设/场景/guard/临时隐藏/会话切换等改动清空后会用 `forceNext` 重新捕获；**新帧仍按 `due = now + delay` 入队**，不再立即重发。
- **只有手动恢复的第一帧**立即发送并绕过延迟（帧带 `resume:true`，只一次，由 `resumeEpoch` 标记这一轮恢复）。
- **任何遮屏都不经过延迟队列**：手动遮屏走 `pause` 请求；`capture()` 返回的 `cover` 会 `clearDelayState()` 并立即 `show`。cover 的 `kind` 是 `'cover'`，`pointermove` 的 `queuePointerFrame` 不会覆写它，deferred 分支也不会挤掉它。延迟只作用于普通 `show` 内容更新。
- 调试信息：`host.dataset.delayQueue` 为当前队列帧数（0..8），`host.dataset.delayDeferred` 表示是否有待入队帧；`#delayState` 显示「延迟队列 n/8 ·（待入队 1）· 延迟 N 秒」。

### 指针采样

`pointermove` 后约 80 ms 发一帧轻量 `show`：`{markup:'', w, h, scrollOnly:[], pointer:[x,y], presentation}`；完整捕获帧也带当前指针。没有指针移动不会额外发帧。

## 宿主 ↔ Viewer.exe（stdio）

- 宿主向 `Viewer.exe` stdin 写一行：base64(UTF-8 JSON 帧) 或字面量 `front`。
- `Viewer.exe` stdout 每行一个 JSON 对象，`type` 为：

| type | 含义 | 宿主动作 |
| --- | --- | --- |
| `ready` | WebView2 加载完成，`hotkey` 为布尔 | 记下 `hotkey`，完成 `open` 的等待 |
| `shown` | 帧已写入页面 | 完成本次等待，返回 `{paused,hotkey}` |
| `failed` | 帧解析或渲染失败 | 返回 500 |
| `locked` | 观众端被全局热键锁住 | `paused=true`，返回带 `paused:true` 的状态 |
| `hotkey` | 用户按了全局热键，原生遮屏已经立即盖上 | `paused=true`；不消耗等待中的回调 |

- 原生遮屏（全局热键）：`RegisterHotKey(hwnd, id, MOD_CONTROL|MOD_SHIFT|MOD_NOREPEAT, 'B')`。回调里立刻 `locked=true`、显示原生遮屏面板、发 `hotkey`。**在收到 `resume:true` 之前**，后续帧一律回 `locked`，画面保持遮住。
- 手动恢复：客户端恢复后的第一帧带 `resume:true`；`Viewer.exe` 清 `locked`、隐藏原生遮屏、再渲染该帧。
- 观众窗口关闭或进程退出时 `UnregisterHotKey`；`hotkey` 不落盘。
- 超时：单次等待 12 秒；30 秒无活动（任何请求或 `hotkey`）宿主自动关闭观众窗。

## 控制台状态机（client.js）

`session.state` ∈ `opening | live | pausing | paused | frozen`。

| 事件 | 结果 |
| --- | --- |
| 点击 **打开观众窗口** | `opening` → `open` 成功 → `live` → 立即发第一帧（非手动恢复，不带 `resume`） |
| **遮屏** / 窗口内 Ctrl+Shift+B（hotkey 未注册时） | 立即清延迟队列 → `pausing` → `POST pause` → 仅当响应 `paused===true` 才变 `paused`；否则回到原状态 |
| 宿主心跳 `paused:true`（如全局热键） | 进入 `paused`；画面已由 viewer 盖上 |
| **定格** | 清队列 → `frozen`（不要求宿主 pause；画面保持最后一帧）；之后任何隐藏选项/隐私变化会转遮屏 |
| **恢复**（从 `paused`/`frozen`） | `live`；第一帧 `resume:true`，立即发送、绕过延迟；清笔画 |
| 切主会话（guard 开） | 立即遮屏；恢复后重新绑定当前会话 |
| 修改屏蔽词 / 隐藏项 / guard / 临时隐藏 / 场景 | 清延迟队列 → `forceNext` 重新捕获 → 新帧按 `due = now + delay` 入队（有延迟时不会立即重发） |
| **结束** / 关闭观众窗 / 页面卸载 | 关闭子进程；`close` 用 keepalive |

心跳：每 2 秒 `status`。`status`、`front` 不递增 revision。

## 隐私模型（不变的前提）

- 采集从 `#root` 复制 DOM，在白名单式清理之后序列化：删除脚本、样式表链接、嵌入框架、媒体、弹层、菜单、密码/隐藏输入等 `forbidden` 选择器；属性过滤去掉事件、链接、表单、值等；只保留 `#id` 内的 SVG 图标。
- 10 个隐藏开关（左侧栏、标题、右栏、草稿、我发出的消息、思考、日志、代码块、图片和附件、常见密钥/邮箱/手机/路径）加上外部 `--` 自定义屏蔽词。`maskText` 按文本节点分组替换，保留标签和样式；私有密钥整页失败时自动遮屏。
- `words`（额外屏蔽词）和 `tempWords`（选中文字临时隐藏）只存在内存里，不写入 localStorage；`hits` 计数只在当前页面会话内累计。
- 延迟队列不清隐私是 bug：任何隐私相关变化必须先清空待发帧，再重新捕获；新帧按延迟到期发送（不能先把旧帧留给观众）。手动遮屏、定格、切会话走的 `pause` 路径立即生效；`capture()` 返回的自动遮屏会清空队列并直接 `show`（不排队，`kind='cover'`）。
- 遮屏之后，所有在途内容帧都已经无效；`Viewer.exe` 的 `locked` 与宿主 `paused` 双重保证恢复前不会显示。

## 本地存储

| 键 | 内容 |
| --- | --- |
| `dsh.streamer-mode.preferences.v1` | `{ preset: 'original' \| 'live' \| 'report' \| 'scene:<name>', overrides: {10 个 flag + guard: boolean} }`。手动改动优先于预设；场景应用会清空 overrides 并用快照整份套用 |
| `dsh.streamer-mode.view.v1` | `{ fontScale, ratio, pen, spotlight, coverText, coverColor, delay }` |
| `dsh.streamer-mode.scenes.v1` | `[{ name, flags: {10 个 id: boolean}, guard, presentation: {六字段}, delay }]` |

保存失败：`storageWarning`（`role=alert`）可见，文本以「设置未保存：本机存储不可用」开头并说明「本次修改仍生效，刷新后会回到上次保存的设置」；`retrySave` 可重试，保存成功后隐藏。读取失败提示「无法读取本机设置，已使用默认值」。`host.dataset.storageError` 为 `true` / 空。

## 相关文件

- [client.js](../client.js) — 主窗口控制台、采集、过滤、延迟、状态机
- [index.js](../index.js) — 宿主路由、presentation 归一化、子进程协议
- [Viewer.cs](../Viewer.cs) — 原生窗口、比例、全局热键、原生遮屏
- [viewer.html](../viewer.html) — 观众端渲染、字号、聚光灯、画笔、遮罩
- [兼容性](compatibility.md) · [验证范围](verification.md)
