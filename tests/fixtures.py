"""Synthetic DSH Desktop pages used by the browser compatibility tests.

Everything here is invented test data.  Two shapes are covered:
  * current_html(): DSH Desktop 0.3.x markers (data-conversation-session,
    data-conversation-content, embedded conversations in the right column).
  * legacy_html(): the 0.2.x shape (no conversation-session markers, #app root).
"""
from __future__ import annotations


CURRENT_TEMPLATE = r"""<!doctype html>
<html lang="zh-CN" data-theme="light">
<head><meta charset="utf-8"><title>streamer-mode desktop fixture</title>
<style>
  html, body, #root { height: 100%; margin: 0 }
  body { font: 15px/1.6 'Microsoft YaHei UI', sans-serif; color: #222; background: #fff }
  .app-frame { display: grid; grid-template-columns: 220px minmax(330px, 1fr) minmax(0px, 250px); height: 100vh }
  .center-col { min-width: 0; display: flex; flex-direction: column }
  [data-conversation-content] { display: flex; flex-direction: column; flex: 1; min-height: 0 }
  [data-conversation-scroll] { flex: 1; overflow: auto; height: 320px }
  [data-chat-flow] { max-width: 730px; margin: auto; padding: 20px }
  [data-message-bubble] { margin-left: auto; width: fit-content; background: #f3f4f7; padding: 10px; border-radius: 16px }
  [data-composer-card] { padding: 18px; border: 1px solid #dee2e6; border-radius: 12px; margin: 10px }
  header { font-weight: bold; padding: 12px }
  svg { width: 22px; height: 22px }
  [data-variant='think'] { color: #667 }
  [data-chat-flow-kind='tool-call'] { color: #555; font-size: 13px }
</style></head>
<body>
<svg data-dsh-icon-sprite style="position:absolute;width:0;height:0" aria-hidden="true"><symbol id="icon-pin" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#1166ee"></circle></symbol></svg>
<div id="root"><div data-slot="root" style="display:contents">
  <div class="app-frame" style="display:grid;grid-template-columns:220px minmax(330px, 1fr) minmax(0px, 250px)">
    <div class="sidebar-col"><div data-slot="sidebar"><div data-sidebar-scrollport>PRIVATE_WORKSPACE 工作区列表</div></div></div>
    <div class="center-col"><div data-slot="main" style="display:contents"><div data-slot-children="main" style="display:contents">
      <main data-conversation-content data-conversation-session="__MAIN__">
        <header data-window-drag>
          <div data-conversation-header-leading>PRIVATE_TITLE 首页加载优化</div>
          <div data-conversation-tabs role="tablist"><button role="tab">PRIVATE_TAB file.tsx</button></div>
        </header>
        <div data-conversation-scroll id="mainScroll">
          <article data-chat-flow>
            <div data-chat-flow-kind="user"><div data-message-bubble>PRIVATE_QUESTION 请检查首页加载速度</div></div>
            <div data-variant="think">PRIVATE_REASON 先分析资源加载</div>
            <div data-step-process>PRIVATE_STEP 执行步骤</div>
            <div data-chat-flow-kind="tool-call" data-tool="shell">PRIVATE_LOG 读取 src/home.tsx</div>
            <div data-chat-flow-kind="assistant-step">
              <h3>首页现在按需加载图片</h3>
              <p>PUBLIC_REPLY 首屏保留原来的布局，<em>保留格式</em>。</p>
              <pre data-code-block><span>const</span> cover = { loading: <span>'lazy'</span> }</pre>
              <p>联系 demo@example.com</p>
              <p>C:\Users\Demo\Studio</p>
              <p>13800138000</p>
              <p>API_KEY=sk-PRIVATE_TOKEN_1234567890</p>
              <div data-message-attachments>PRIVATE_FILE</div>
              <p><svg><use href="#icon-pin"></use></svg> 图标保留</p>
            </div>
            <div class="scroll-spacer" style="height:900px">SCROLL_FILLER</div>
          </article>
        </div>
        <div data-composer-seat data-conversation-region="composer">
          <div data-composer-card><div data-composer-input contenteditable="true" role="textbox">PRIVATE_DRAFT 输入中的草稿</div></div>
        </div>
      </main>
      <div data-conversation-content data-conversation-variant="embedded" data-conversation-session="__EMBED__">
        <div data-chat-flow><div data-chat-flow-kind="assistant-step"><p>PRIVATE_EMBEDDED 嵌入会话回复</p></div></div>
      </div>
    </div></div></div>
    <div class="rightbar-col" data-rightbar-col><div data-slot="rightbar">PRIVATE_RIGHT 终端</div></div>
    <div data-shell-bottom></div>
    <div data-shell-overlay>PRIVATE_OVERLAY</div>
  </div>
</div></div>
<div role="dialog">PRIVATE_PORTAL 弹窗</div>
</body></html>
"""


def current_html(main_session: str | None = "A", embed_session: str | None = "B") -> str:
    html = CURRENT_TEMPLATE
    if main_session is None:
        html = html.replace(' data-conversation-session="__MAIN__"', "")
    else:
        html = html.replace("__MAIN__", main_session)
    if embed_session is None:
        html = html.replace(' data-conversation-session="__EMBED__"', "")
    else:
        html = html.replace("__EMBED__", embed_session)
    return html


LEGACY_HTML = r"""<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>legacy desktop fixture</title><style>
  :root { --ink:#24252a; --muted:#74777e; --panel:#f6f7f9; --line:#e6e7eb; --bg:#fff; --blue:#416be6 }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.65 'Microsoft YaHei UI',sans-serif }
  * { box-sizing:border-box }
  #app { display:flex; height:100vh }
  aside { width:215px; flex:none; background:var(--panel); padding:22px 16px; border-right:1px solid var(--line) }
  main { display:flex; flex:1; min-width:0; flex-direction:column }
  header { padding:14px 25px; border-bottom:1px solid var(--line); font-weight:600 }
  #scroller { overflow:auto; flex:1; scrollbar-width:none }
  article, footer { max-width:790px; width:90%; margin:auto; padding:18px 10px }
  article > div { margin-bottom:16px }
  [data-message-bubble] { border-radius:15px 15px 3px 15px; background:var(--panel); max-width:85%; margin-left:auto; width:fit-content; padding:10px 15px }
  [data-tool], [data-variant] { color:var(--muted); font-size:13px }
  pre { background:var(--panel); border:1px solid var(--line); padding:18px; border-radius:10px; font:14px/1.6 Consolas,monospace }
  footer { padding:8px 0 18px }
  footer section { border:1px solid var(--line); border-radius:18px; padding:14px 18px }
  textarea { font:inherit; color:inherit; background:none; border:none; resize:none; width:100%; outline:none }
</style></head><body><div id="app">
<aside data-slot="sidebar"><b>DeepSeek Harness</b><div>新建会话</div><div>LEGACY_WORKSPACE 工作区</div><div>首页加载优化</div></aside>
<main data-slot="main"><header data-slot="conversation.header">LEGACY_TITLE 首页加载优化 <span>＋　⋯</span></header>
<div id="scroller"><article data-chat-flow>
  <div data-chat-flow-kind="input-message" data-chat-turn="1"><div data-message-bubble>LEGACY_QUESTION 帮我检查首页的加载速度</div></div>
  <div data-chat-flow-kind="assistant-step" data-chat-turn="1"><div data-variant="think">LEGACY_THINK 思考过程</div></div>
  <div data-chat-flow-kind="tool-call" data-chat-turn="1"><div data-tool="shell">LEGACY_LOG 执行 npm test</div></div>
  <div data-chat-flow-kind="assistant-step" data-chat-turn="1">
    <h3>LEGACY_REPLY 首页现在按需加载图片</h3>
    <p>首屏保留原来的布局。滚动到下一组卡片时，浏览器才会请求图片。</p>
    <pre><span>const</span> cover = { loading: <span>'lazy'</span> }</pre>
    <p>预览发给 demo@example.com。项目目录 C:\Users\Demo\Studio</p>
  </div>
  <div data-chat-flow-kind="input-message" data-chat-turn="2"><div data-message-bubble>LEGACY_QUESTION_2 再给图片补上尺寸</div></div>
  <div data-chat-flow-kind="assistant-step" data-chat-turn="2"><p>LEGACY_REPLY_2 卡片已预留 16:9 的空间。</p><p>LEGACY_TAIL 小屏回归测试。</p></div>
  <div class="scroll-spacer" style="height:700px">LEGACY_SCROLL_FILLER</div>
</article></div>
<footer data-slot="conversation.composer"><section><textarea id="editor">LEGACY_DRAFT 输入中的草稿</textarea><button>↑</button></section></footer></main></div></body></html>"""


def legacy_html() -> str:
    return LEGACY_HTML


def current_control_ids():
    return ["open", "panel", "start", "freeze", "quick", "end", "front", "label", "status", "guard", "guardNote", "words", "reveal", "reset", "presetLive", "presetReport"]
