"""Desktop compatibility cases for the current DSH markers, embedded and multi-session behaviour, legacy markers, privacy, scroll, freeze and presets.

Synthetic fixtures only.  No real sessions, no real viewer window, no network.
"""
from __future__ import annotations

import json
import re

from playwright.sync_api import expect

from fixtures import current_html, legacy_html
from support import BrowserCase, content_show


class CurrentDesktopCompat(BrowserCase):
    # ---- helpers -----------------------------------------------------
    def boot(self, html=None, viewport=(1040, 690), responder=None):
        page, bridge, dispose = self.start_plugin(html or current_html(), viewport=viewport, responder=responder)
        self.addCleanup(dispose)
        self.addCleanup(self.assert_no_page_errors)
        return page, bridge

    def test_drag_dock_and_restore(self):
        page, _ = self.boot()
        button = page.locator("#open")
        box = button.bounding_box()
        page.mouse.move(box["x"] + 12, box["y"] + 12)
        page.mouse.down()
        page.mouse.move(72, 62, steps=8)
        page.mouse.up()
        expect(page.locator("#panel")).to_be_hidden()
        self.assertAlmostEqual(button.bounding_box()["x"], 60, delta=1)
        button.click()
        panel = page.locator("#panel").bounding_box()
        self.assertGreater(panel["y"], 50)
        self.assertLessEqual(panel["y"] + panel["height"], 690)
        page.evaluate("window.__dispose()")
        self.mount(page)
        self.assertAlmostEqual(button.bounding_box()["y"], 50, delta=1)

    def open_panel(self, page):
        if not page.locator("#panel").is_visible():
            page.click("#open")

    def close_panel(self, page):
        if page.locator("#panel").is_visible():
            page.click("#close")

    def start_and_show(self, page, bridge):
        self.open_panel(page)
        mark = bridge.mark()
        page.click("#start")
        request = bridge.wait_for("show", after=mark, where=content_show)
        expect(page.locator("#label")).to_have_text("同步中")
        return request["frame"]

    def resume(self, page, bridge):
        """Resume from paused/frozen through the panel's #start button."""
        self.open_panel(page)
        mark = bridge.mark()
        page.click("#start")
        request = bridge.wait_for("show", after=mark, where=content_show)
        return request

    def toggle(self, page, bridge, selector, checked, present=(), absent=()):
        mark = bridge.mark()
        (page.check if checked else page.uncheck)(selector)
        request = bridge.wait_for("show", after=mark, where=content_show)
        markup = request["frame"].get("markup", "")
        for text in present:
            self.assertIn(text, markup, f"{text!r} should be visible after toggling {selector}")
        for text in absent:
            self.assertNotIn(text, markup, f"{text!r} should stay hidden after toggling {selector}")
        return markup

    def show_texts(self, bridge):
        return [frame.get("markup", "") for frame in bridge.frames("show")]

    # ---- primary capture / privacy / request shape -------------------
    def test_primary_capture_privacy_and_request_shape(self):
        page, bridge = self.boot(current_html())
        mark = bridge.mark()
        page.click("#open")
        page.click("#start")
        request = bridge.wait_for("show", after=mark, where=content_show)

        self.assertEqual(page.locator("#label").inner_text(), "同步中")
        show = request["frame"]
        markup = show["markup"]
        self.assertEqual((show["w"], show["h"]), (1040, 690))
        self.assertIn(["lang", "zh-CN"], show["htmlAttrs"])
        self.assertIn(["data-theme", "light"], show["htmlAttrs"])
        self.assertIsInstance(show["bodyAttrs"], list)
        self.assertTrue(show.get("css"), "first show carries the page CSS")

        # public conversation content stays
        for text in ["PUBLIC_REPLY", "首页现在按需加载图片", "<em>保留格式</em>", "执行日志已折叠", "〔已隐藏〕", "<circle"]:
            self.assertIn(text, markup, "missing public content: " + text)
        self.assertIn("PRIVATE_QUESTION", markup, "user messages are visible by default")
        self.assertIn("<pre", markup, "code blocks are visible by default")

        # hidden by default: sidebar, title, right rail, draft, reasoning, logs, attachments, secrets
        for text in ["PRIVATE_WORKSPACE", "PRIVATE_TITLE", "PRIVATE_TAB", "PRIVATE_RIGHT",
                     "PRIVATE_DRAFT", "PRIVATE_REASON", "PRIVATE_STEP", "PRIVATE_LOG",
                     "PRIVATE_FILE", "PRIVATE_EMBEDDED", "PRIVATE_OVERLAY", "PRIVATE_PORTAL",
                     "demo@example.com", "13800138000", "PRIVATE_TOKEN"]:
            self.assertNotIn(text, markup, "private material leaked: " + text)
        self.assertNotIn("Demo\\Studio", markup, "paths must be masked")
        self.assertNotIn("data-conversation-session", markup)
        self.assertNotIn("data-shell-overlay", markup)
        self.assertNotIn('role="dialog"', markup)
        self.assertNotIn("<script", markup)

        # request envelope: POST + JSON + X-Streamer 2, same id, increasing revisions
        for i, request in enumerate(bridge.requests):
            self.assertEqual(bridge.methods[i], "POST")
            headers = {k.lower(): v for k, v in bridge.headers[i].items()}
            self.assertEqual(headers.get("x-streamer"), "2")
            self.assertEqual(headers.get("content-type"), "application/json")
        ids = {r.get("id") for r in bridge.requests}
        self.assertEqual(len(ids), 1)
        revs = [r["revision"] for r in bridge.requests if r.get("action") != "status"]
        self.assertEqual(revs, sorted(revs))
        self.assertEqual(len(revs), len(set(revs)), "revisions must be unique")
        self.assertEqual(bridge.requests[0]["action"], "open")
        self.assertEqual(bridge.requests[1]["action"], "show")
        self.assertNotIn("frame", bridge.requests[0])

    def test_dispose_removes_control_host(self):
        page, bridge = self.boot()
        self.assertEqual(page.locator("[data-streamer-control]").count(), 1)
        page.evaluate("window.__dispose()")
        self.assertEqual(page.locator("[data-streamer-control]").count(), 0)

    def test_browser_preview_requires_opt_in_and_discards_late_pixels(self):
        page, bridge = self.boot()
        page.evaluate("""() => {
          const guest = document.createElement("webview")
          guest.dataset.sidebarBrowserFrame = "webview"
          guest.style.cssText = "display:block;width:180px;height:100px"
          guest.setAttribute("partition", "PRIVATE_GUEST")
          guest.capturePage = () => new Promise(resolve => {
            window.releaseImage = () => resolve(document.createElement("canvas"))
          })
          document.querySelector("[data-rightbar-col]").append(guest)
        }""")
        self.start_and_show(page, bridge)
        self.open_panel(page)
        expect(page.locator("#shareBrowser")).to_be_disabled()
        self.toggle(page, bridge, "#right", False, absent=["<webview", "PRIVATE_GUEST"])
        self.assertFalse(page.evaluate("!!window.releaseImage"))
        page.check("#shareBrowser")
        page.wait_for_function("!!window.releaseImage")
        self.toggle(page, bridge, "#right", True)
        page.evaluate("window.releaseImage()")
        expect(page.locator("#shareBrowser")).not_to_be_checked()
        self.toggle(page, bridge, "#right", False)
        self.assertFalse(any("data-dsh-browser-preview" in m for m in self.show_texts(bridge)))

    def test_browser_iframe_text_is_inert_masked_and_updated(self):
        page, bridge = self.boot()
        page.evaluate("""() => {
          const frame = document.createElement("iframe")
          frame.dataset.sidebarBrowserFrame = "iframe"
          document.querySelector("[data-rightbar-col]").append(frame)
          frame.contentDocument.body.innerHTML = "<b>WEB_FIRST demo@example.com</b><script>PRIVATE_SCRIPT</script>"
        }""")
        self.start_and_show(page, bridge)
        self.open_panel(page)
        self.toggle(page, bridge, "#right", False, absent=["WEB_FIRST"])
        page.check("#shareBrowser")
        request = bridge.wait_for("show", where=lambda r: "WEB_FIRST" in r["frame"].get("markup", ""))
        for text in ("<iframe", "PRIVATE_SCRIPT", "demo@example.com"):
            self.assertNotIn(text, request["frame"]["markup"])
        page.evaluate('document.querySelector("iframe").contentDocument.body.textContent = "WEB_SECOND"')
        bridge.wait_for("show", where=lambda r: "WEB_SECOND" in r["frame"].get("markup", ""))
        self.toggle(page, bridge, "#shareBrowser", False, absent=["WEB_SECOND"])

    # ---- option toggles and custom words -----------------------------
    def test_hidden_option_toggles_and_custom_words(self):
        page, bridge = self.boot()
        self.start_and_show(page, bridge)
        self.open_panel(page)

        self.toggle(page, bridge, "#sidebar", False, present=["PRIVATE_WORKSPACE"])
        self.toggle(page, bridge, "#title", False, present=["PRIVATE_TITLE", "PRIVATE_TAB"])
        self.toggle(page, bridge, "#right", False, present=["PRIVATE_RIGHT"])
        self.toggle(page, bridge, "#right", True, absent=["PRIVATE_RIGHT", "PRIVATE_EMBEDDED"])
        self.toggle(page, bridge, "#draft", False, present=["PRIVATE_DRAFT"])
        self.toggle(page, bridge, "#question", True, absent=["PRIVATE_QUESTION"])
        self.toggle(page, bridge, "#reason", False, present=["PRIVATE_REASON"])
        self.toggle(page, bridge, "#logs", False, present=["PRIVATE_LOG"])
        self.toggle(page, bridge, "#code", True, absent=["<pre"])
        self.toggle(page, bridge, "#media", False, present=["PRIVATE_FILE"])
        self.toggle(page, bridge, "#secrets", False, present=["demo@example.com"])

        # custom words pause the live show, never reach localStorage, and mask the next resume
        mark = bridge.mark()
        page.fill("#words", "PUBLIC_REPLY")
        bridge.wait_for("pause", after=mark)
        expect(page.locator("#label")).to_have_text("已遮屏")
        self.assertEqual(page.get_attribute("#words", "type"), "password")
        page.click("#reveal")
        self.assertEqual(page.get_attribute("#words", "type"), "text")
        page.click("#reveal")
        self.assertNotIn("PUBLIC_REPLY", page.evaluate("JSON.stringify(localStorage)"))

        request = self.resume(page, bridge)
        markup = request["frame"]["markup"]
        self.assertNotIn("PUBLIC_REPLY", markup)
        self.assertIn("••••", markup)
        self.assertIn("首页现在按需加载图片", markup, "only the custom word was masked, not the rest")

    # ---- embedded + multi-session + guard ----------------------------
    def test_embedded_and_multisession_guard(self):
        page, bridge = self.boot()
        page.evaluate("""() => {
            const seat = document.querySelector('[data-slot-children="main"]');
            seat.insertAdjacentHTML('beforebegin', '<div hidden data-conversation-content data-conversation-session="HIDDEN"></div>');
        }""")
        page.click("#open")
        page.check("#guard")
        self.start_and_show(page, bridge)

        # embedded conversation changes must not trip the session guard
        page.evaluate("document.querySelector('[data-conversation-variant=\"embedded\"] p').textContent='EMBED_CHANGED'")
        page.wait_for_timeout(350)
        expect(page.locator("#label")).to_have_text("同步中")

        # a main session switch masks before the new content is ever sent
        mark = bridge.mark()
        page.evaluate("""() => {
            const main = document.querySelector('main[data-conversation-content]');
            main.dataset.conversationSession = 'C';
            main.querySelector('h3').textContent = 'SWITCHED_SESSION_SECRET';
        }""")
        expect(page.locator("#label")).to_have_text("已遮屏")
        page.wait_for_timeout(250)
        for text in self.show_texts(bridge)[mark // 1000000:]:
            self.assertNotIn("SWITCHED_SESSION_SECRET", text)
        for frame in bridge.frames("show"):
            self.assertNotIn("SWITCHED_SESSION_SECRET", frame.get("markup", ""), "switch leaked a frame")

        request = self.resume(page, bridge)
        self.assertIn("SWITCHED_SESSION_SECRET", request["frame"]["markup"])
        expect(page.locator("#label")).to_have_text("同步中")

        # a second visible main conversation makes the current session ambiguous -> mask
        page.evaluate("""() => {
            const main = document.querySelector('main[data-conversation-content]');
            main.insertAdjacentHTML('afterend', '<main data-conversation-content data-conversation-session="X"><article data-chat-flow><div data-chat-flow-kind="assistant-step"><p>SECOND_SESSION_SECRET</p></div></article></main>');
        }""")
        expect(page.locator("#label")).to_have_text("已遮屏")
        page.wait_for_timeout(250)
        self.assertFalse(any("SECOND_SESSION_SECRET" in f.get("markup", "") for f in bridge.frames("show")))
        self.open_panel(page)
        expect(page.locator("#guardNote")).to_contain_text("多个会话")
        page.evaluate("document.querySelectorAll('main[data-conversation-content]')[1].remove()")
        self.resume(page, bridge)
        expect(page.locator("#label")).to_have_text("同步中")

        # losing the session marker masks, and after an unprotected resume the UI says so
        page.evaluate("document.querySelector('main[data-conversation-content]').removeAttribute('data-conversation-session')")
        expect(page.locator("#label")).to_have_text("已遮屏")
        self.resume(page, bridge)
        self.open_panel(page)
        note = page.locator("#guardNote").inner_text()
        self.assertIn("无法", note)
        self.assertNotIn("已绑定当前会话", note)

        # restoring a marker re-binds; the next switch masks again
        page.evaluate("document.querySelector('main[data-conversation-content]').dataset.conversationSession='D'")
        page.wait_for_timeout(300)
        expect(page.locator("#label")).to_have_text("同步中")
        page.evaluate("document.querySelector('main[data-conversation-content]').dataset.conversationSession='E'")
        expect(page.locator("#label")).to_have_text("已遮屏")

        # guard can be switched off: a switch then follows new content without a cover
        self.open_panel(page)
        page.uncheck("#guard")
        page.evaluate("""() => {
            const main = document.querySelector('main[data-conversation-content]');
            main.dataset.conversationSession = 'F';
            main.querySelector('h3').textContent = 'GUARD_OFF_SECRET';
        }""")
        mark = bridge.mark()
        page.click("#start")
        request = bridge.wait_for("show", after=mark, where=lambda r: "GUARD_OFF_SECRET" in (r.get("frame") or {}).get("markup", ""))
        self.assertIn("GUARD_OFF_SECRET", request["frame"]["markup"])
        expect(page.locator("#label")).to_have_text("同步中")

    # ---- legacy DSH marker shape -------------------------------------
    def test_legacy_desktop_fixture(self):
        page, bridge = self.boot(legacy_html())
        page.click("#open")
        mark = bridge.mark()
        page.click("#start")
        request = bridge.wait_for("show", after=mark, where=content_show)
        expect(page.locator("#label")).to_have_text("同步中")
        markup = request["frame"]["markup"]

        for text in ["LEGACY_REPLY", "LEGACY_REPLY_2", "LEGACY_TAIL", "LEGACY_QUESTION", "〔已隐藏〕"]:
            self.assertIn(text, markup)
        for text in ["LEGACY_WORKSPACE", "LEGACY_TITLE", "LEGACY_THINK", "LEGACY_LOG", "LEGACY_DRAFT",
                     "demo@example.com", "Demo\\Studio"]:
            self.assertNotIn(text, markup)

        # content changes keep syncing on legacy pages
        mark = bridge.mark()
        page.evaluate("document.querySelector('#scroller h3').textContent='LEGACY_CHANGED'")
        bridge.wait_for("show", after=mark, where=lambda r: "LEGACY_CHANGED" in (r.get("frame") or {}).get("markup", ""))

        # toggles work on the legacy markup too
        self.open_panel(page)
        self.toggle(page, bridge, "#code", True, absent=["<pre"])
        self.toggle(page, bridge, "#secrets", False, present=["demo@example.com"])

        # guard without a session marker must not promise protection
        page.check("#guard")
        self.open_panel(page)
        expect(page.locator("#guardNote")).to_contain_text("未识别")
        note = page.locator("#guardNote").inner_text()
        self.assertIn("无法", note)
        self.assertNotIn("已绑定当前会话", note)

        # missing markers do not block a guarded show
        expect(page.locator("#label")).to_have_text("同步中")

    # ---- scroll ------------------------------------------------------
    def test_scroll_incremental_and_mirror_attribute(self):
        page, bridge = self.boot()
        first = self.start_and_show(page, bridge)["markup"]
        tag = re.search(r'<div[^>]*id="mainScroll"[^>]*>', first)
        self.assertIsNotNone(tag, "the captured scroll container is in the first frame")
        slot_match = re.search(r'data-dsh-scroll-slot="(\d+)"', tag.group(0))
        self.assertIsNotNone(slot_match, "the scroll container received a scroll slot")
        slot = int(slot_match.group(1))

        mark = bridge.mark()
        page.evaluate("document.getElementById('mainScroll').scrollTop = 240")
        request = bridge.wait_for("show", after=mark, where=lambda r: bool((r.get("frame") or {}).get("scrollOnly")))
        frame = request["frame"]
        self.assertEqual(frame.get("markup"), "")
        self.assertEqual(frame["scrollOnly"], [[slot, 0, 240, 0]])
        self.assertEqual((frame["w"], frame["h"]), (1040, 690))

        mark = bridge.mark()
        page.evaluate("document.getElementById('mainScroll').scrollTop = document.getElementById('mainScroll').scrollHeight")
        request = bridge.wait_for("show", after=mark, where=lambda r: bool((r.get("frame") or {}).get("scrollOnly")))
        update = request["frame"]["scrollOnly"][0]
        self.assertEqual(update[0], slot)
        self.assertEqual(update[3], 1, "tail flag marks bottom")

        top = page.evaluate("document.getElementById('mainScroll').scrollTop")
        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='SCROLL_CHANGED'")
        request = bridge.wait_for("show", after=mark, where=lambda r: "SCROLL_CHANGED" in (r.get("frame") or {}).get("markup", ""))
        markup = request["frame"]["markup"]
        self.assertIn("SCROLL_CHANGED", markup)
        self.assertIn(f'data-dsh-mirror-scroll="0,{top},1"', markup)

    # ---- freeze ------------------------------------------------------
    def test_freeze_stops_sync_and_resume_restores(self):
        def local_hotkey(request):
            # hotkey=false so the page-level Ctrl+Shift+B path is the one under test
            return 200, {"paused": request.get("action") == "pause", "hotkey": False}

        page, bridge = self.boot(responder=local_hotkey)
        self.start_and_show(page, bridge)

        page.click("#freeze")
        expect(page.locator("#label")).to_have_text("已定格")
        self.assertFalse(page.locator("#freeze").is_visible())
        self.assertTrue(page.locator("#quick").is_visible())

        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='FROZEN_SECRET'")
        page.evaluate("document.getElementById('mainScroll').scrollTop = 300")
        page.wait_for_timeout(450)
        self.assertEqual([r for r in bridge.requests[mark:] if r.get("action") == "show" and content_show(r)], [],
                         "freeze must stop automatic show frames")
        self.assertNotIn("FROZEN_SECRET", "".join(self.show_texts(bridge)))

        request = self.resume(page, bridge)
        self.assertIn("FROZEN_SECRET", request["frame"]["markup"])
        expect(page.locator("#label")).to_have_text("同步中")

        # changing a hide option while frozen pauses instead of sending a frame
        page.click("#freeze")
        expect(page.locator("#label")).to_have_text("已定格")
        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='FROZEN_CHANGED_AGAIN'")
        self.open_panel(page)
        page.check("#code")
        bridge.wait_for("pause", after=mark)
        expect(page.locator("#label")).to_have_text("已遮屏")
        self.assertEqual([r for r in bridge.requests[mark:] if r.get("action") == "show"], [])

        request = self.resume(page, bridge)
        self.assertNotIn("<pre", request["frame"]["markup"])
        expect(page.locator("#label")).to_have_text("同步中")

        # Ctrl+Shift+B pauses the page-level show (and the pause is a real request)
        mark = bridge.mark()
        page.keyboard.press("Control+Shift+B")
        bridge.wait_for("pause", after=mark)
        expect(page.locator("#label")).to_have_text("已遮屏")
        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='PAUSED_SECRET'")
        page.wait_for_timeout(400)
        self.assertEqual([r for r in bridge.requests[mark:] if r.get("action") == "show"], [])
        self.assertNotIn("PAUSED_SECRET", "".join(self.show_texts(bridge)))

        self.resume(page, bridge)
        expect(page.locator("#label")).to_have_text("同步中")

        # #quick pauses while frozen too
        page.click("#freeze")
        expect(page.locator("#label")).to_have_text("已定格")
        mark = bridge.mark()
        page.click("#quick")
        bridge.wait_for("pause", after=mark)
        expect(page.locator("#label")).to_have_text("已遮屏")

        # end closes the session
        self.open_panel(page)
        mark = bridge.mark()
        page.click("#end")
        bridge.wait_for("close", after=mark)
        expect(page.locator("#label")).to_have_text("主播模式")

    # ---- privacy covers ----------------------------------------------
    def test_private_key_and_global_panel_force_cover(self):
        page, bridge = self.boot()
        self.start_and_show(page, bridge)

        mark = bridge.mark()
        page.evaluate("""() => {
            const h = document.querySelector('main[data-conversation-content] h3');
            h.textContent = '-----BEGIN RSA PRIVATE KEY----- MIIE_PRIVATE_KEY_BODY';
        }""")
        request = bridge.wait_for("show", after=mark, where=lambda r: bool((r.get("frame") or {}).get("cover")))
        self.assertIn("私钥", request["frame"]["cover"])
        self.assertNotIn("markup", request["frame"])
        self.assertFalse(any("PRIVATE_KEY_BODY" in f.get("markup", "") for f in bridge.frames("show")))

        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='公开内容回来了'")
        request = bridge.wait_for("show", after=mark, where=lambda r: "公开内容回来了" in (r.get("frame") or {}).get("markup", ""))
        self.assertNotIn("cover", request["frame"])

        mark = bridge.mark()
        page.evaluate("document.querySelector('.center-col').setAttribute('data-global-panel','1')")
        request = bridge.wait_for("show", after=mark, where=lambda r: bool((r.get("frame") or {}).get("cover")))
        self.assertNotIn("markup", request["frame"])

        mark = bridge.mark()
        page.evaluate("document.querySelector('.center-col').removeAttribute('data-global-panel')")
        request = bridge.wait_for("show", after=mark, where=lambda r: "公开内容回来了" in (r.get("frame") or {}).get("markup", ""))
        self.assertNotIn("cover", request["frame"])

    # ---- presets / preferences ---------------------------------------
    def _reload(self, page, html):
        context = page.context
        fresh = context.new_page()
        fresh.set_default_timeout(4000)
        fresh.route("http://localhost/", lambda route: route.fulfill(body=html, content_type="text/html"))
        fresh.goto("http://localhost/")
        self.mount(fresh)
        fresh.click("#open")
        return fresh

    def test_presets_overrides_and_persistence(self):
        page, bridge = self.boot()
        self.open_panel(page)
        page.check("#question")
        page.uncheck("#sidebar")
        page.check("#guard")
        page.fill("#words", "PRIVATE_NAME")
        page.click("#presetLive")

        self.assertTrue(page.is_checked("#question"))
        self.assertFalse(page.is_checked("#sidebar"))
        self.assertTrue(page.is_checked("#guard"))
        self.assertEqual(page.get_attribute("#presetLive", "aria-pressed"), "true")
        storage = page.evaluate("JSON.stringify(localStorage)")
        self.assertNotIn("PRIVATE_NAME", storage)
        self.assertIn("dsh.streamer-mode.preferences", storage)

        p2 = self._reload(page, current_html())
        self.assertTrue(p2.is_checked("#question"))
        self.assertFalse(p2.is_checked("#sidebar"))
        self.assertTrue(p2.is_checked("#guard"))
        self.assertEqual(p2.input_value("#words"), "")

        p2.click("#presetReport")
        self.assertTrue(p2.is_checked("#question"))
        self.assertTrue(p2.is_checked("#code"))
        self.assertTrue(p2.is_checked("#guard"))
        p3 = self._reload(p2, current_html())
        self.assertTrue(p3.is_checked("#question"))
        self.assertTrue(p3.is_checked("#code"))
        self.assertTrue(p3.is_checked("#guard"))

        p3.click("#reset")
        self.assertFalse(p3.is_checked("#question"))
        self.assertTrue(p3.is_checked("#sidebar"))
        self.assertFalse(p3.is_checked("#guard"))
        self.assertFalse(p3.is_checked("#code"))
        p4 = self._reload(p3, current_html())
        self.assertFalse(p4.is_checked("#question"))
        self.assertTrue(p4.is_checked("#sidebar"))
        self.assertFalse(p4.is_checked("#guard"))
        self.assertFalse(p4.is_checked("#code"))

    def test_preset_switch_while_live_and_paused(self):
        page, bridge = self.boot()
        first = self.start_and_show(page, bridge)["markup"]
        self.assertIn("<pre", first)
        self.assertIn("PRIVATE_QUESTION", first)

        self.open_panel(page)
        mark = bridge.mark()
        page.click("#presetReport")
        request = bridge.wait_for("show", after=mark, where=content_show)
        report = request["frame"]["markup"]
        self.assertNotIn("<pre", report)
        self.assertNotIn("PRIVATE_QUESTION", report)
        self.assertIn("PUBLIC_REPLY", report)

        mark = bridge.mark()
        page.click("#presetLive")
        request = bridge.wait_for("show", after=mark, where=content_show)
        self.assertIn("<pre", request["frame"]["markup"])
        self.assertIn("PRIVATE_QUESTION", request["frame"]["markup"])

        # switching a preset while paused must not silently resume
        mark = bridge.mark()
        page.click("#quick")
        bridge.wait_for("pause", after=mark)
        expect(page.locator("#label")).to_have_text("已遮屏")
        self.open_panel(page)
        mark = bridge.mark()
        page.click("#presetReport")
        page.wait_for_timeout(400)
        expect(page.locator("#label")).to_have_text("已遮屏")
        self.assertEqual([r for r in bridge.requests[mark:] if r.get("action") == "show"], [])

        request = self.resume(page, bridge)
        self.assertNotIn("<pre", request["frame"]["markup"])


if __name__ == "__main__":
    import unittest

    unittest.main(verbosity=2)
