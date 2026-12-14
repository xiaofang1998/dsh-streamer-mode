# 合成数据演示（2.5.0-rc.1）

![DSH 主播模式 2.5.0-rc.1 合成数据演示](demo.gif)

`docs/demo.gif` 是一份 13 幕、约 26 秒、1280×760 的合成数据演示。它展示 2.5.0-rc.1 的开播检查、观众窗口、定格、聚光灯/画笔、字号/比例、临时隐藏、延迟、遮屏、恢复、全局热键和保存失败保护。

录制时使用的是 **2.5.0-rc.1 候选实现** 的 `client.js` / `viewer.html`（与 [验证范围](verification.md) 的测试是同一工作树），不是拿旧稳定版代替新功能。若之后 UI 再改，GIF 可能与当前版本略有出入，重跑脚本即可。

## 哪些是真的，哪些是合成

| 部分 | 来源 |
| --- | --- |
| 控制台（主播模式面板、dock、状态、计时、告警） | 仓库里的真实 [client.js](../client.js)，未改一行 |
| 观众窗口画面（字号、比例、遮罩、聚光灯、画笔） | 仓库里的真实 [viewer.html](../viewer.html)，未改一行 |
| 主窗口的会话页面 | `docs/tools/demo_fixture.html` 里的**合成 DSH 页面**。工作区名、会话、消息、代码、邮箱 `demo@example.com`、路径 `C:\Demo\Shelf\shots` 都是编造的 |
| 宿主 | `docs/tools/make_demo.py` 里的本地 mock：回应 `/streamer-mode/viewer` 的 open / show / pause / status，按真实契约返回 `{paused, hotkey}` |
| 窗口外壳 | 合成标题条 + 截图拼版，**不是** Windows 窗口录屏；没有捕获真实 DSH Desktop、OBS 或会议窗口 |
| 全局热键 | 模拟热键路径：把遮罩打开、把宿主置为 paused，再在主窗口按一次 `Ctrl+Shift+B` 触发 status 补查。**没有真的向系统注册全局热键**；遮罩是 viewer.html 的遮罩画面，不是 WinForms 原生遮罩面板 |
| “此刻”标签 | 编导加的注释，不是 UI 的一部分 |

画面顶部的 `SYNTHETIC` 标签和页脚都明确标了合成数据。演示中没有读取或出现任何真实会话、用户路径或历史记录。

## 分镜

| 幕 | 画面 | 展示的行为 |
| ---: | --- | --- |
| 01 | 预设与自定义场景 | 选「直播编程」并把隐藏项、切换保护、观众画面、延迟保存为「周会演示」 |
| 02 | 开播检查 | 唯一主会话、隐藏 8 类区域、命中 2 处敏感内容，结论「可以开播」 |
| 03 | 打开观众窗口 | 只读观众窗；侧栏、标题、草稿、思考、工具日志和敏感字段已过滤；计时开始 |
| 04 | 定格 | 主窗口滚动/输入，观众仍保留上一帧 |
| 05 | 指针聚光灯 + 观众画笔 | 指针位置映射为柔光圆孔；观众端画箭头；本地、不上传 |
| 06 | 观众字号 150% · 4:3 | 观众端文字放大、舞台按比例留边；同时设置遮屏文字/底色 |
| 07 | 临时隐藏 + 命中计数 | 选中文字后遮成 ••••；不写磁盘；命中累计 |
| 08 | 延迟 2 秒 | 内容更新入队「1/8」，观众还没看到新句子 |
| 09 | 自定义遮屏 · 立即生效 | 点遮屏立即清空待发队列并盖遮罩；遮罩文字和背景色生效 |
| 10 | 手动恢复 | 首帧 `resume:true`，立即发送、绕过延迟、清空画笔 |
| 11 | 全局 Ctrl + Shift + B | 系统级热键语义：本地先遮屏并锁定，控制台跟进，显式恢复才解除 |
| 12 | 保存失败保护 | 写 localStorage 失败时红色告警 + 重试保存；修改仍生效，刷新会回到上次保存的设置 |
| 13 | 结束 | 结束后回到空闲、计时隐藏；观众窗口关闭 |

第 09 幕的「遮屏立即生效」是**手动遮屏**（`pause` 请求）。`capture()` 的自动遮屏也已改为立即清空队列并直接 `show`（不延迟；由新增测试覆盖，见 [验证范围](verification.md)）。

## 复录

需要 Python 3.12+、`playwright`、Pillow（`tests/requirements.txt` 有 Playwright 的固定版本）。脚本默认在当前目录找 Playwright 的 Chromium；找不到时用 `CHROME_PATH` 指向 Chrome/Chromium。

```powershell
# 在仓库根目录
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
python docs/tools/make_demo.py
```

- 产物：`docs/demo.gif`（1280×760，13 帧）与 `docs/demo-poster.png`（第 5 幕）。
- 中间截图默认写到 `docs/tools/_demo_frames/`，成功后删除；加 `--keep-frames` 可保留并逐帧检查。
- 脚本只操作合成页面和本地 `http://localhost/`、`http://viewer.local/` 路由，不联网、不启动 DSH、不改用户配置。
- 截图用的 `client.js` / `viewer.html` 就是仓库当前文件。若之后改了 UI，重跑即可；分镜在 `make_demo.py` 的 `Demo.run` 里。
- 按第 11 幕的说明，此 GIF 里的全局热键是仿真路径；真实 `RegisterHotKey` 的按键与冲突必须按 [兼容性](compatibility.md#升级后的手动验收) 在桌面上人工验收。

## 相关

[README](../README.md) · [兼容性](compatibility.md) · [验证范围](verification.md)
