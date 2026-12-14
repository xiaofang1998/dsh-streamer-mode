# DSH Streamer Mode · 主播模式

A read-only audience window for DeepSeek Harness on Windows. Mirror a coding session, freeze a slide or mask sensitive text while you keep working.

**测试分支 v2.2.1-rc.1** 适配 DSH Desktop 0.3.0-rc.2，保留 0.2.2-rc.5 兼容声明。需要 Windows x64 和 Microsoft Edge WebView2 Runtime。未验证其他版本。

新版嵌入会话跟随右侧面板的隐藏设置，不参与主会话切换判断。用 Python 安装 Playwright 和 Chromium 后运行 `python tests/desktop.py`，也可以用 `CHROME_PATH` 指定浏览器。

## 安装

在桌面版插件管理页选择 GitHub 安装，使用仓库地址 https://github.com/xiaofang1998/dsh-streamer-mode 。也可从 [Releases](https://github.com/xiaofang1998/dsh-streamer-mode/releases) 下载预构建 tgz。旧版 @local/dsh-streamer-mode 和公开版请勿同时启用。安装后重启 DSH。

## 直播与汇报

1. 点击右下角的 **主播模式**。直接打开沿用原设置。也可以先选 **直播编程** 或 **工作汇报**，再按需调整勾选。勾选表示隐藏。
2. 点击 **打开观众窗口**。在 OBS 或会议软件里只选 **DSH · 观众窗口**。回到主窗口正常操作。
3. 讲到一页结论时点 **定格**。观众保留上一幅画面。你可以滚动、输入或准备下一页。确认本机画面后再恢复同步。
4. 要立即清空观众画面，点 **遮屏** 或在 DSH 主窗口按 Ctrl + Shift + B。重复按不会恢复。确认当前会话后，点 **已遮屏** 再恢复同步。
5. 点控制台的 **结束**，或直接关闭观众窗口。

## 选哪种场景

| 场景 | 提问和代码块 | 切换会话 |
| --- | --- | --- |
| 恢复默认 | 显示 | 继续跟随 |
| 直播编程 | 显示 | 自动遮屏 |
| 工作汇报 | 隐藏 | 自动遮屏 |

手动勾选或取消的项目优先于预设，切换预设只调整未手动修改的项目。隐藏选项和自动遮屏开关保存在本机。只有点击 **恢复默认** 才清除这些手动选择。屏蔽词只在本次使用，修改时会遮屏。

定格适合讲解已经公开的内容。定格不会撤回观众已经看到的画面。需要隐藏当前画面时，请用遮屏。

切换保护依赖 DSH 的会话标识。面板提示未识别会话时，先用遮屏再切换。定格时修改隐藏选项也会遮屏。

## 查找窗口

观众窗口不会置顶。双屏时优先在副屏打开。点 **同步中**，再点 **定位窗口** 即可调到前面。

## 共享范围

只读窗口显示会话界面副本。隐藏选项不改原会话。默认隐藏左右栏、标题、草稿、图片和附件、思考和工具日志，并替换常见敏感字段。自己已发出的提问和代码默认可见。屏蔽词可用逗号分隔，不保存到磁盘。

外部预览、原生菜单、视频、画布、弹层不复制。终端若使用画布渲染，也不会显示。隐藏区域后文字会重新排版。规则不识别图片内的文字，也可能漏掉未输出完整的值。共享前先检查观众窗口。浏览器本地存储不可写时，刷新可能丢失最新勾选。

## 开发与分发

插件将经过过滤的界面副本交给 DSH 宿主，宿主通过标准输入启动并更新本地 Viewer.exe。仓库包含 C# 源码、Windows x64 预编译程序和 Microsoft.Web.WebView2 1.0.2903.40 依赖。用 Windows PowerShell 在仓库根目录运行 ./build.ps1 重新编译，npm test 检查脚本，npm pack 生成安装包。

代码采用 [MIT](LICENSE)。WebView2 组件遵循 [Microsoft 许可](WebView2.LICENSE.txt)。
