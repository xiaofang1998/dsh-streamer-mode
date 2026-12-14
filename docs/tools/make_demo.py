#!/usr/bin/env python3
"""Build docs/demo.gif from the real client.js / viewer.html UI.

The page is a synthetic DSH-like fixture (docs/tools/demo_fixture.html), loaded
in headless Chromium through Playwright.  The real plugin client and the real
viewer page are used unchanged; a small in-process mock plays the DSH host.
Nothing here touches a real session, the DSH installation, the network or the
user's profile.

Usage (from the repository root):
    python docs/tools/make_demo.py
    CHROME_PATH=/path/to/chrome.exe python docs/tools/make_demo.py

Outputs: docs/demo.gif, docs/demo-poster.png
Requirements: Python 3.12+, playwright, Pillow (see tests/requirements.txt).
"""
from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
TOOLS = DOCS / "tools"
FIXTURE = TOOLS / "demo_fixture.html"
CLIENT = ROOT / "client.js"
VIEWER = ROOT / "viewer.html"
OUT_GIF = DOCS / "demo.gif"
OUT_POSTER = DOCS / "demo-poster.png"
FRAMES_DIR = TOOLS / "_demo_frames"

W, H = 1280, 760
INK = "#1c2433"
MUTED = "#5d6a7d"
ACCENT = "#3463df"
BG = "#eef2f8"
CARD = "#ffffff"
BORDER = "#d5dceb"

MAIN_RECT = (24, 68, 760, 489)       # x, y, w, h (1120x720 case scaled)
VIEWER_X, VIEWER_Y, VIEWER_W = 800, 68, 456
VIEWER_HEAD = 28
VIEWER_H = 257


def _font_paths():
    windir = os.environ.get("WINDIR", os.environ.get("SystemRoot", "C:/Windows"))
    base = Path(windir) / "Fonts"
    regular = base / "msyh.ttc"
    bold = base / "msyhbd.ttc"
    if not regular.exists():
        regular = base / "simhei.ttf"
    if not bold.exists():
        bold = regular
    return regular, bold


FONT_REGULAR, FONT_BOLD = _font_paths()


def font(size: int, bold: bool = False):
    return ImageFont.truetype(str(FONT_BOLD if bold else FONT_REGULAR), size)


def text_w(draw, text, f):
    return draw.textlength(text, font=f)


def wrap(draw, text, f, max_width):
    """Character-wise wrap that also prefers breaking at spaces."""
    lines = []
    for paragraph in text.split("\n"):
        cur = ""
        for ch in paragraph:
            if text_w(draw, cur + ch, f) <= max_width:
                cur += ch
            else:
                if cur:
                    cut = cur.rfind(" ")
                    if cut > len(cur) * 0.55:
                        lines.append(cur[:cut])
                        cur = cur[cut + 1:] + ch
                    else:
                        lines.append(cur)
                        cur = ch
                else:
                    cur = ch
        lines.append(cur)
    return lines


def find_chrome():
    env = os.environ.get("CHROME_PATH")
    if env and Path(env).exists():
        return env
    candidates = []
    if sys.platform == "win32":
        for base in (os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)"),
                     os.environ.get("LOCALAPPDATA"), os.environ.get("APPDATA")):
            if base:
                candidates += [Path(base) / "Google/Chrome/Application/chrome.exe",
                               Path(base) / "Chromium/Application/chrome.exe"]
        local = Path(os.environ.get("LOCALAPPDATA", ""))
        candidates += sorted((local / "ms-playwright").glob("chromium-*/chrome-win64/chrome.exe"), reverse=True)
    for c in candidates:
        if c.exists():
            return str(c)
    return None


# --------------------------------------------------------------------------
# mock DSH host for /streamer-mode/viewer
# --------------------------------------------------------------------------
class Host:
    def __init__(self):
        self.records = []          # [{action, frame, revision, accepted}]
        self.paused = False
        self.hotkey = True
        self.now = lambda: time.monotonic()

    def handler(self, route):
        try:
            body = json.loads(route.request.post_data or "{}")
        except Exception:
            body = {}
        action = body.get("action")
        rec = {"action": action, "frame": body.get("frame"), "revision": body.get("revision"),
               "accepted": True, "t": self.now()}
        accepted = True
        if action == "open":
            self.paused = False
        elif action == "pause":
            self.paused = True
        elif action == "show":
            fr = body.get("frame") or {}
            if self.paused and fr.get("resume") is not True:
                accepted = False
            elif fr.get("resume") is True:
                self.paused = False
        elif action == "close":
            self.paused = False
        rec["accepted"] = accepted
        self.records.append(rec)
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps({"paused": self.paused, "hotkey": self.hotkey}))

    def shows(self, after=0, accepted_only=True):
        out = []
        for r in self.records[after:]:
            if r["action"] == "show" and (r["accepted"] or not accepted_only):
                out.append(r)
        return out

    def last_show(self):
        s = self.shows()
        if not s:
            raise AssertionError("no accepted show yet")
        return s[-1]["frame"]


class Demo:
    def __init__(self, tmpdir: Path):
        self.dir = tmpdir
        self.host = Host()
        self.chapters = []
        self.delivered = 0

    # ---- setup ---------------------------------------------------------
    def open(self, playwright):
        chrome = find_chrome()
        kwargs = {"headless": True}
        if chrome:
            kwargs["executable_path"] = chrome
        self.browser = playwright.chromium.launch(**kwargs)
        self.ctx = self.browser.new_context(viewport={"width": 1120, "height": 720},
                                           locale="zh-CN", device_scale_factor=1)
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(5000)
        self.page.route("**/streamer-mode/viewer", self.host.handler)
        self.page.route("http://localhost/", lambda r: r.fulfill(
            body=FIXTURE.read_text(encoding="utf-8"), content_type="text/html"))
        self.page.goto("http://localhost/")
        self.page.evaluate("localStorage.clear()")
        self.page.evaluate("""() => {
            window.__ModuleLoader__ = { load(module) {
                module.factory().apply({ effect(fn) { window.__dispose = fn(); return window.__dispose } })
            } }
        }""")
        self.page.add_script_tag(path=str(CLIENT))
        self.page.wait_for_timeout(200)

        self.viewer = self.ctx.new_page()
        self.viewer.set_default_timeout(5000)
        self.viewer.add_init_script("""(() => {
            window.__posted = [];
            window.chrome = window.chrome || {};
            window.chrome.webview = {
                addEventListener(type, fn) { if (type === 'message') window.__on = fn },
                postMessage(msg) { window.__posted.push(msg) },
            };
            window.__send = (data) => {
                window.__on({data});
                return window.__posted[window.__posted.length - 1];
            };
        })()""")
        self.viewer.route("http://viewer.local/", lambda r: r.fulfill(
            body=VIEWER.read_text(encoding="utf-8"), content_type="text/html"))
        self.viewer.goto("http://viewer.local/")
        self.viewer.wait_for_timeout(150)

    # ---- helpers -------------------------------------------------------
    def pump(self, ms=120):
        self.page.wait_for_timeout(ms)

    def wait_for(self, pred, timeout=5.0, what="condition"):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if pred():
                return
            self.page.wait_for_timeout(40)
        raise AssertionError("timeout waiting for " + what)

    def deliver_new(self):
        """Forward every accepted frame since the last call to the viewer page."""
        recs = self.host.records
        for r in recs[self.delivered:]:
            if not r.get("accepted"):
                continue
            if r["action"] == "show":
                self.viewer.evaluate("(d) => window.__send(d)", r["frame"])
            elif r["action"] == "pause":
                fr = r.get("frame") or {}
                self.viewer.evaluate("(d) => window.__send(d)", fr)
        self.delivered = len(recs)

    def shot_main(self, name):
        p = self.dir / (name + "_main.png")
        self.page.screenshot(path=str(p))
        return p

    def shot_viewer(self, name):
        p = self.dir / (name + "_viewer.png")
        self.viewer.screenshot(path=str(p))
        return p

    def chapter(self, title, detail, chips, main=None, viewer=None, duration=1700):
        self.chapters.append(dict(title=title, detail=detail, chips=chips,
                                  main=str(main) if main else None,
                                  viewer=str(viewer) if viewer else None,
                                  duration=duration))

    def open_panel(self):
        if not self.page.locator("#panel").is_visible():
            self.page.click("#open")
            self.pump(120)

    def panel_top(self):
        self.page.locator("#panel").evaluate("el => { el.scrollTop = 0 }")
        self.pump(40)

    def open_group(self, ident):
        loc = self.page.locator("#" + ident)
        if loc.evaluate("el => !el.open"):
            loc.locator("summary").first.click()
            self.pump(80)

    def scroll_to(self, sel):
        self.page.locator(sel).scroll_into_view_if_needed()
        self.pump(60)

    # ---- scenario ------------------------------------------------------
    def run(self):
        p = self.page
        h = self.host

        # --- 01: preset + custom scene -------------------------------
        p.click("#open")
        self.pump(180)
        p.click("#presetLive")
        self.pump(120)
        p.fill("#sceneName", "周会演示")
        p.click("#saveScene")
        self.pump(200)
        self.panel_top()
        main = self.shot_main("01_scene")
        viewer = self.shot_viewer("01_scene")
        self.chapter(
            "预设与自定义场景",
            "先选「直播编程」，再把当前隐藏项、切换保护、观众画面和延迟保存为「周会演示」。"
            "手动勾选优先于预设；场景可整套切回，屏蔽词不保存。",
            ["场景：周会演示", "隐藏 8 类区域", "切换自动遮屏"],
            main, viewer, 1900)

        # --- 02: preflight -------------------------------------------
        self.open_group("groupAssist")
        p.click("#preflight")
        self.pump(200)
        self.scroll_to("#preflightResult")
        main = self.shot_main("02_preflight")
        viewer = self.shot_viewer("02_preflight")
        pf = p.locator("#preflightResult").inner_text()
        warn = "暂不建议开播" in pf
        self.chapter(
            "开播检查",
            "开播前点一次检查：唯一识别当前会话、已隐藏 8 类区域、自动遮挡 2 处敏感内容。"
            + ("结论：有需要确认的项目，暂不建议开播。" if warn else "结论：可以开播。"),
            ["唯一主会话", "命中 2 处", "可以开播" if not warn else "需确认"],
            main, viewer, 1900)

        # --- 03: open audience window --------------------------------
        p.click("#start")
        self.wait_for(lambda: p.locator("#label").inner_text() == "同步中", what="label 同步中")
        self.wait_for(lambda: len(h.shows()) >= 1, what="first show")
        self.deliver_new()
        p.wait_for_timeout(1100)
        main = self.shot_main("03_live")
        viewer = self.shot_viewer("03_live")
        timer = p.locator("#timer").inner_text()
        self.chapter(
            "打开观众窗口",
            "只开一个只读窗口；OBS 或会议软件里只选「DSH · 观众窗口」。"
            "侧栏、标题、草稿、思考、工具日志和敏感字段都已过滤；计时开始。",
            ["同步中", "计时中", "只读观众窗口"],
            main, viewer, 1900)

        # --- 04: freeze ----------------------------------------------
        p.click("#freeze")
        self.wait_for(lambda: p.locator("#label").inner_text() == "已定格", what="label 已定格")
        p.evaluate("""() => {
            const h3 = document.querySelectorAll('main[data-conversation-content] h3')[1];
            if (h3) h3.textContent = '长列表改成虚拟滚动 · 待确认';
            document.getElementById('mainScroll').scrollTop = 260;
        }""")
        p.wait_for_timeout(450)
        self.deliver_new()
        main = self.shot_main("04_freeze")
        viewer = self.shot_viewer("04_freeze")
        self.chapter(
            "定格",
            "讲到结论时点「定格」：主窗口继续滚动、输入，观众保留上一幅画面。"
            "确认本机画面后再点「恢复当前画面」。",
            ["已定格", "观众保留上一帧", "主窗可继续操作"],
            main, viewer, 1900)
        # resume and re-capture the top of the page
        self.open_panel()
        p.click("#start")
        self.wait_for(lambda: p.locator("#label").inner_text() == "同步中", what="resume live")
        p.wait_for_timeout(150)
        p.evaluate("document.getElementById('mainScroll').scrollTop = 0")
        p.wait_for_timeout(500)
        self.deliver_new()

        # --- 05: spotlight + pen --------------------------------------
        self.open_panel()
        self.open_group("groupViewer")
        p.check("#spotlight")
        self.pump(150)
        p.check("#pen")
        self.pump(200)
        # point at a paragraph in the middle of the conversation
        box = p.locator("main[data-conversation-content] .assistant-step p").first.bounding_box()
        ax, ay = box["x"] + box["width"] * 0.62, box["y"] + box["height"] * 0.5
        p.mouse.move(ax, ay)
        p.wait_for_timeout(350)
        self.deliver_new()
        # draw an arrow in the viewer
        self.viewer.click("#penArrow")
        self.viewer.mouse.move(360, 245)
        self.viewer.mouse.down()
        self.viewer.mouse.move(480, 310, steps=8)
        self.viewer.mouse.up()
        p.wait_for_timeout(150)
        self.scroll_to("#groupViewer")
        main = self.shot_main("05_spotlight")
        viewer = self.shot_viewer("05_spotlight")
        self.chapter(
            "指针聚光灯 + 观众画笔",
            "指针位置随帧发送，观众窗以指针为圆心留柔光；观众端本地画笔可自由画、箭头、清除，"
            "不上传、不共享、不落盘；遮屏或恢复会清空笔画。",
            ["指针聚光灯 开", "观众画笔 开", "笔画仅在本地"],
            main, viewer, 2000)
        p.uncheck("#spotlight")
        p.uncheck("#pen")
        self.pump(250)
        self.deliver_new()

        # --- 06: font scale + 16:9 ------------------------------------
        p.select_option("#fontScale", "1.5")
        p.select_option("#ratio", "4:3")
        p.fill("#coverText", "稍等，马上回来")
        p.locator("#coverColor").evaluate(
            """(el) => { el.value = '#1d3a33';
                 el.dispatchEvent(new Event('input', {bubbles:true}));
                 el.dispatchEvent(new Event('change', {bubbles:true})); }""")
        self.pump(500)
        self.deliver_new()
        self.viewer.wait_for_timeout(200)
        self.scroll_to("#fontScale")
        main = self.shot_main("06_view")
        viewer = self.shot_viewer("06_view")
        self.chapter(
            "观众字号 150% · 4:3",
            "只放大观众 iframe 的文字与行高，不动主窗口；4:3 时舞台居中留边，原生窗口也按比例调整。"
            "遮屏文字与底色已设为「稍等，马上回来」/ #1d3a33。",
            ["字号 150%", "比例 4:3", "遮屏色 #1d3a33"],
            main, viewer, 2000)

        # --- 07: temporary hide + hits --------------------------------
        p.evaluate("document.getElementById('mainScroll').scrollTop = 0")
        self.pump(250)
        self.deliver_new()
        self.scroll_to("#groupHide")
        p.evaluate("""() => {
            const li = [...document.querySelectorAll('main[data-conversation-content] li')]
                .find(x => x.textContent.includes('补齐 width'));
            if (!li) throw new Error('demo text not found');
            const r = document.createRange(); r.selectNodeContents(li);
            const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        }""")
        p.locator("#hideSelection").click()
        self.pump(450)
        self.deliver_new()
        self.wait_for(lambda: "••••" in (h.last_show().get("markup") or ""), what="masked temp text")
        self.scroll_to("#tempWords")
        main = self.shot_main("07_temp")
        viewer = self.shot_viewer("07_temp")
        hits = p.locator("#hits").inner_text()
        self.chapter(
            "临时隐藏选中文字 · 命中计数",
            "在会话里选中一句话，点「隐藏选中的文字」：下一帧变成 ••••，只在本页有效、不写磁盘。"
            f"界面同步显示「{hits}」。",
            ["临时隐藏 1 段", hits.split("·")[0].strip(), "不写磁盘"],
            main, viewer, 2100)
        p.click("#clearTemp")
        self.pump(350)
        self.deliver_new()

        # --- 08: delay 2s --------------------------------------------
        p.select_option("#delay", "2")
        self.pump(150)
        mark = len(h.records)
        p.evaluate("""() => {
            const h3 = document.querySelectorAll('main[data-conversation-content] h3')[1];
            h3.textContent = '长列表已改成虚拟滚动 · 2.4k 行';
        }""")
        self.wait_for(lambda: p.evaluate(
            "document.querySelector('[data-streamer-control]').dataset.delayQueue") == "1", what="delay queue 1")
        self.scroll_to("#delayState")
        main = self.shot_main("08_delay")
        viewer = self.shot_viewer("08_delay")
        self.chapter(
            "延迟 2 秒 · 队列有界",
            "内容更新先入队（1/8），到期才发；队列满 8 帧后新帧进入唯一的「待入队 1」槽，"
            "按到期时间插入，不被旧帧饿死。延迟只影响内容刷新。",
            ["延迟 2 秒", "延迟队列 1/8", "最多 8 帧 + 待入队 1"],
            main, viewer, 2100)

        # --- 09: custom cover, immediate despite delay ---------------
        t0 = time.monotonic()
        p.click("#quick")
        t_click = time.monotonic()
        self.wait_for(lambda: p.locator("#label").inner_text() == "已遮屏", timeout=2.0, what="已遮屏")
        elapsed = time.monotonic() - t0
        pause_rec = next((r for r in h.records[mark:] if r["action"] == "pause"), None)
        print("pause timing: click %.3fs, host received %.3fs, label %.3fs" % (
            t_click - t0, (pause_rec["t"] - t0) if pause_rec else -1, elapsed))
        self.wait_for(lambda: any(r["action"] == "pause" for r in h.records[mark:]), what="pause request")
        self.deliver_new()
        self.viewer.wait_for_timeout(150)
        self.panel_top()
        main = self.shot_main("09_cover")
        viewer = self.shot_viewer("09_cover")
        self.chapter(
            "自定义遮屏 · 立即生效",
            "遮屏文字「稍等，马上回来」+ 背景 #1d3a33。点「遮屏」立即清空 1 帧待发队列并盖上遮罩，"
            "不等 2 秒延迟（手动遮屏走独立 pause 请求，不经过延迟队列）。",
            ["已遮屏", "清空延迟队列", "手动遮屏未延迟"],
            main, viewer, 2100)

        # --- 10: manual resume ---------------------------------------
        p.click("#start")
        self.wait_for(lambda: p.locator("#label").inner_text() == "同步中", what="resume 同步中")
        self.pump(200)
        self.deliver_new()
        self.wait_for(lambda: any((r["frame"] or {}).get("resume") is True for r in h.shows() if r["action"] == "show"),
                      what="resume first frame")
        main = self.shot_main("10_resume")
        viewer = self.shot_viewer("10_resume")
        self.chapter(
            "手动恢复",
            "确认当前会话后点「恢复同步」：第一帧带 resume:true，立即发送并绕过延迟，同时清空观众端笔画。"
            "收到 resume:true 之前宿主会忽略普通 show 帧。",
            ["手动恢复", "首帧 resume:true", "绕过延迟"],
            main, viewer, 1900)

        # --- 11: global hotkey ---------------------------------------
        pres = h.last_show().get("presentation") or {}
        self.viewer.evaluate("(d) => window.__send(d)", {
            "cover": pres.get("coverText", "画面已暂停"),
            "coverColor": pres.get("coverColor", "#161920"),
            "presentation": pres, "paused": True,
        })
        h.paused = True
        p.keyboard.press("Control+Shift+B")
        self.wait_for(lambda: p.locator("#label").inner_text() == "已遮屏", timeout=3.5, what="hotkey 已遮屏")
        self.open_panel()
        self.panel_top()
        main = self.shot_main("11_hotkey")
        viewer = self.shot_viewer("11_hotkey")
        hk = p.locator("#hotkeyNote").inner_text()
        self.chapter(
            "全局 Ctrl + Shift + B",
            "观众窗口打开期间注册系统级热键：先在观众窗本地盖上原生遮屏并锁定，再通知宿主与控制台进入已遮屏。"
            "再按不会恢复，只有显式恢复才解锁。",
            ["系统级热键", "已遮屏并锁定", "重启/关闭后释放"],
            main, viewer, 2000)

        # resume again before the last chapter
        p.click("#start")
        self.wait_for(lambda: p.locator("#label").inner_text() == "同步中", what="second resume")
        self.pump(200)
        self.deliver_new()

        # --- 12: storage failure guard -------------------------------
        self.open_panel()
        p.evaluate("""() => {
            window.__origSetItem = Storage.prototype.setItem;
            Storage.prototype.setItem = function () {
                throw new DOMException('QuotaExceededError', 'QuotaExceededError');
            };
        }""")
        self.open_group("groupHide")
        p.check("#question")
        self.pump(250)
        self.panel_top()
        warn_text = p.locator("#storageMessage").inner_text()
        main = self.shot_main("12_storage")
        viewer = self.shot_viewer("12_storage")
        self.chapter(
            "保存失败保护",
            "本机存储写失败时显示告警：修改仍然生效，但刷新后会回到上次保存的设置。点「重试保存」成功后告警消失；"
            "读取失败则用默认值并提示。",
            ["storageWarning 可见", "重试保存", "不再静默回退"],
            main, viewer, 2100)
        p.evaluate("() => { Storage.prototype.setItem = window.__origSetItem; }")
        p.click("#retrySave")
        self.pump(200)

        # --- 13: end -------------------------------------------------
        self.panel_top()
        p.click("#end")
        self.wait_for(lambda: p.locator("#label").inner_text() == "主播模式", what="idle after end")
        self.pump(300)
        main = self.shot_main("13_end")
        self.chapter(
            "结束",
            "点「结束」或直接关闭观众窗口：子进程退出、全局热键释放、计时停止。"
            "完整使用指南、兼容表、回滚和验证范围都在仓库文档里。",
            ["结束", "计时停止", "进程退出"],
            main, None, 1700)

        self.close()

    def close(self):
        try:
            self.browser.close()
        except Exception:
            pass


# --------------------------------------------------------------------------
# composition
# --------------------------------------------------------------------------
def rounded_paste(canvas, path, box, radius=12, border=None):
    x, y, w, h = box
    im = Image.open(path).convert("RGB").resize((w, h), Image.LANCZOS)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=255)
    canvas.paste(im, (x, y), mask)
    if border:
        ImageDraw.Draw(canvas).rounded_rectangle([x, y, x + w - 1, y + h - 1], radius=radius,
                                                outline=border, width=1)
    return im


def compose(chapter, index, total):
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)

    # ---- top bar ------------------------------------------------------
    d.rectangle([0, 0, W, 58], fill="#172330")
    d.rectangle([0, 58, W, 61], fill=ACCENT)
    d.text((24, 10), "DSH 主播模式 · 2.5.0-rc.1", font=font(21, True), fill="#f3f7fd")
    d.text((24, 37), "合成数据演示  ·  真实 client.js / viewer.html  ·  Playwright",
           font=font(12), fill="#93a9c2")
    right = f"{index:02d} / {total:02d}"
    rf = font(21, True)
    d.text((W - 24 - text_w(d, right, rf), 14), right, font=rf, fill="#b9cdf5")
    tag = "SYNTHETIC"
    tf = font(11, True)
    tw = text_w(d, tag, tf)
    d.rounded_rectangle([W - 24 - tw - 16, 38, W - 24, 55], radius=8, outline="#54709a", width=1)
    d.text((W - 24 - tw - 8, 40), tag, font=tf, fill="#9db4d5")

    # ---- main window screenshot --------------------------------------
    mx, my, mw, mh = MAIN_RECT
    if chapter.get("main"):
        rounded_paste(im, chapter["main"], MAIN_RECT, radius=12, border=BORDER)

    # ---- viewer window screenshot ------------------------------------
    vx, vy, vw, vh = VIEWER_X, VIEWER_Y, VIEWER_W, VIEWER_H
    d.rounded_rectangle([vx, vy, vx + vw, vy + VIEWER_HEAD + vh], radius=12, fill="#212c3b")
    d.text((vx + 14, vy + 5), "DSH · 观众窗口", font=font(13, True), fill="#f0f5fc")
    d.text((vx + vw - 14 - text_w(d, "只读", font(11)), vy + 7), "只读", font=font(11), fill="#93a9c2")
    if chapter.get("viewer"):
        rounded_paste(im, chapter["viewer"], (vx, vy + VIEWER_HEAD, vw, vh), radius=10)
    else:
        d.rounded_rectangle([vx + 2, vy + VIEWER_HEAD + 2, vx + vw - 2, vy + VIEWER_HEAD + vh - 2],
                            radius=10, fill="#121a24")
        msg = "观众窗口已关闭"
        mf = font(16)
        d.text((vx + (vw - text_w(d, msg, mf)) / 2, vy + VIEWER_HEAD + vh / 2 - 12), msg, font=mf, fill="#7f92aa")

    # ---- chips ---------------------------------------------------------
    cx0, cy0 = VIEWER_X, vy + VIEWER_HEAD + vh + 14
    d.text((cx0 + 2, cy0), "此刻", font=font(12, True), fill="#7a8799")
    cy = cy0 + 22
    x = cx0
    cf = font(13, True)
    for chip in chapter.get("chips", []):
        cw = int(text_w(d, chip, cf)) + 24
        if x + cw > W - 24:
            x = cx0
            cy += 34
        d.rounded_rectangle([x, cy, x + cw, cy + 29], radius=14, fill="#e6edfc",
                            outline="#c9d8f5", width=1)
        d.text((x + 12, cy + 6), chip, font=cf, fill="#274b9f")
        x += cw + 7

    # ---- caption -------------------------------------------------------
    cap_y = 592
    d.text((26, cap_y - 8), f"{index:02d}", font=font(50, True), fill="#a8bbe0")
    tx = 112
    d.text((tx, cap_y), chapter["title"], font=font(30, True), fill=INK)
    body = font(15)
    lines = wrap(d, chapter["detail"], body, W - tx - 24)
    yy = cap_y + 45
    for ln in lines[:3]:
        d.text((tx, yy), ln, font=body, fill=MUTED)
        yy += 24
    d.text((24, H - 24), "DSH Streamer Mode · docs/demo.md · 合成数据，不含真实会话",
           font=font(11), fill="#8a97aa")
    return im


def save_gif(images, path, durations):
    # Use one adaptive palette per frame, but avoid dithering noise.
    pal = []
    for im in images:
        pal.append(im.convert("P", palette=Image.Palette.ADAPTIVE, colors=128))
    pal[0].save(path, save_all=True, append_images=pal[1:], duration=durations,
                loop=0, optimize=True, disposal=2)


def main():
    global FRAMES_DIR
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    from playwright.sync_api import sync_playwright
    demo = Demo(FRAMES_DIR)
    t0 = time.time()
    with sync_playwright() as pw:
        demo.open(pw)
        demo.run()
    print(f"captured {len(demo.chapters)} chapters in {time.time()-t0:.1f}s")
    total = len(demo.chapters)
    images = [compose(ch, i + 1, total) for i, ch in enumerate(demo.chapters)]
    for i, img in enumerate(images):
        img.save(FRAMES_DIR / f"frame_{i+1:02d}.png")
    durations = [ch.get("duration", 1800) for ch in demo.chapters]
    save_gif(images, OUT_GIF, durations)
    # poster: chapter 5 (spotlight) if present else first
    poster = images[4] if len(images) >= 5 else images[0]
    poster.save(OUT_POSTER)
    print("wrote", OUT_GIF, OUT_GIF.stat().st_size, "bytes;", OUT_POSTER)
    if "--keep-frames" not in sys.argv:
        shutil.rmtree(FRAMES_DIR, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
