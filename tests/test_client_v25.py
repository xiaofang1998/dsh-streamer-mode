"""Client-side 2.5.0 contract tests: presentation, pointer, pause/resume, delay queue, scenes, hits, preflight, timer, temporary hide, storage failure.

All tests use the synthetic desktop fixture and a mock /streamer-mode/viewer
endpoint.  No real desktop session or viewer window is touched.
"""
from __future__ import annotations

import json
import re
import time

from playwright.sync_api import expect

from fixtures import current_html, legacy_html
from support import Bridge, BrowserCase, HOLD, content_show, wait_until

DEFAULT_PRESENTATION = {
    "fontScale": 1,
    "ratio": "auto",
    "pen": False,
    "spotlight": False,
    "coverText": "画面已暂停",
    "coverColor": "#161920",
}


class Client25(BrowserCase):
    # ---- helpers -----------------------------------------------------
    def boot(self, html=None, responder=None, init_scripts=()):
        page, bridge, dispose = self.start_plugin(
            html or current_html(), responder=responder, init_scripts=init_scripts
        )
        self.addCleanup(dispose)
        self.addCleanup(self.assert_no_page_errors)
        return page, bridge

    def open_panel(self, page):
        if not page.locator("#panel").is_visible():
            page.click("#open")

    def close_panel(self, page):
        if page.locator("#panel").is_visible():
            page.click("#close")

    def open_group(self, page, group):
        locator = page.locator("#" + group)
        if locator.count() == 0:
            raise AssertionError("missing group " + group)
        if locator.evaluate("el => el.tagName === 'DETAILS' ? el.open : true"):
            return
        locator.locator("summary").first.click()
        page.wait_for_timeout(30)

    def start(self, page, bridge, expect_show=True, timeout_ms=5000):
        self.open_panel(page)
        mark = bridge.mark()
        page.click("#start")
        if not expect_show:
            return None
        return bridge.wait_for("show", after=mark, where=content_show, timeout_ms=timeout_ms)["frame"]

    def resume(self, page, bridge, timeout_ms=5000):
        self.open_panel(page)
        mark = bridge.mark()
        page.click("#start")
        return bridge.wait_for("show", after=mark, where=content_show, timeout_ms=timeout_ms)["frame"]

    def set_view(self, page, **values):
        self.open_panel(page)
        self.open_group(page, "groupViewer")
        for name, value in values.items():
            if name in ("spotlight", "pen"):
                (page.check if value else page.uncheck)("#" + name)
            elif name == "coverColor":
                page.locator("#coverColor").evaluate(
                    "(el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})) }",
                    value,
                )
            elif name == "coverText":
                page.fill("#coverText", value)
            else:
                page.select_option("#" + name, str(value))

    def queue_size(self, page):
        value = page.locator("[data-streamer-control]").get_attribute("data-delay-queue")
        return int(value or "0")

    def wait_presentation(self, bridge, after, expected, timeout_ms=6000):
        def matches(request):
            if not content_show(request):
                return False
            pres = (request.get("frame") or {}).get("presentation") or {}
            return all(pres.get(k) == v for k, v in expected.items())

        return bridge.wait_for("show", after=after, where=matches, timeout_ms=timeout_ms)["frame"]

    def reload(self, page, html=None):
        context = page.context
        fresh = context.new_page()
        fresh.set_default_timeout(4000)
        fresh.route("http://localhost/", lambda route: route.fulfill(body=html or current_html(), content_type="text/html"))
        fresh.goto("http://localhost/")
        self.mount(fresh)
        return fresh

    # ---- presentation ------------------------------------------------
    def test_first_show_has_full_presentation_and_session_key(self):
        page, bridge = self.boot()
        self.open_panel(page)
        mark = bridge.mark()
        page.click("#start")
        request = bridge.wait_for("show", after=mark, where=content_show)
        frame = request["frame"]
        self.assertEqual(frame.get("presentation"), DEFAULT_PRESENTATION)
        self.assertNotEqual(frame.get("resume"), True, "the first frame of a start is not a manual resume")
        self.assertIsInstance(frame.get("sessionKey"), str)
        self.assertEqual(frame.get("sessionKey"), "1")
        self.assertIn("data-streamer-control", page.locator("[data-streamer-control]").evaluate("el => el.outerHTML"))

    def test_presentation_controls_reach_show_and_pause(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        self.open_panel(page)
        self.open_group(page, "groupViewer")
        mark = bridge.mark()
        self.set_view(page, fontScale=1.5, ratio="9:16", spotlight=True, pen=True,
                      coverText="稍等，马上回来", coverColor="#112233")
        target = {
            "fontScale": 1.5, "ratio": "9:16", "pen": True, "spotlight": True,
            "coverText": "稍等，马上回来", "coverColor": "#112233",
        }
        frame = self.wait_presentation(bridge, mark, target)
        self.assertEqual(frame["presentation"], target)

        mark = bridge.mark()
        page.click("#quick")
        request = bridge.wait_for("pause", after=mark)
        pause_frame = request["frame"]
        self.assertEqual(set(pause_frame.keys()), {"presentation"}, "pause carries presentation only")
        self.assertEqual(pause_frame["presentation"], target)
        expect(page.locator("#label")).to_have_text("已遮屏")

        mark = bridge.mark()
        page.click("#start")
        first = bridge.wait_for("show", after=mark, where=content_show)["frame"]
        self.assertIs(first.get("resume"), True, "manual resume first frame carries resume:true")
        self.assertEqual(first["presentation"], target)
        expect(page.locator("#label")).to_have_text("同步中")

        # only the first resumed frame has resume:true
        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='AFTER_RESUME'")
        again = bridge.wait_for("show", after=mark, where=lambda r: content_show(r) and "AFTER_RESUME" in (r.get("frame") or {}).get("markup", ""))["frame"]
        self.assertIsNot(again.get("resume"), True)

    def test_pointer_light_frame_and_full_show_pointer(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        mark = bridge.mark()
        page.mouse.move(300, 250)
        light = bridge.wait_for("show", after=mark,
                                where=lambda r: (r.get("frame") or {}).get("markup") == "" and "pointer" in (r.get("frame") or {}) and (r.get("frame") or {}).get("pointer"),
                                timeout_ms=3000)["frame"]
        self.assertLessEqual(abs(light["pointer"][0] - 300), 2)
        self.assertLessEqual(abs(light["pointer"][1] - 250), 2)
        self.assertEqual((light["w"], light["h"]), (1040, 690))
        self.assertEqual(light["scrollOnly"], [])
        self.assertEqual(light["presentation"], DEFAULT_PRESENTATION)
        self.assertIsInstance(light.get("sessionKey"), str)

        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='POINTER_FULL'")
        full = bridge.wait_for("show", after=mark, where=lambda r: content_show(r) and "POINTER_FULL" in (r.get("frame") or {}).get("markup", ""))["frame"]
        self.assertLessEqual(abs(full["pointer"][0] - 300), 2)
        self.assertLessEqual(abs(full["pointer"][1] - 250), 2)

        mark = bridge.mark()
        page.mouse.move(500, 400)
        light2 = bridge.wait_for("show", after=mark, where=lambda r: (r.get("frame") or {}).get("markup") == "" and (r.get("frame") or {}).get("pointer"), timeout_ms=3000)["frame"]
        self.assertLessEqual(abs(light2["pointer"][0] - 500), 2)
        self.assertLessEqual(abs(light2["pointer"][1] - 400), 2)

    # ---- pause response semantics + hotkey ---------------------------
    def test_pause_requires_paused_true_in_json(self):
        state = {"ack": False}

        def responder(request):
            if request.get("action") == "pause":
                return 200, {"paused": state["ack"], "hotkey": True}
            return 200, {"paused": False, "hotkey": True}

        page, bridge = self.boot(responder=responder)
        self.start(page, bridge)
        mark = bridge.mark()
        page.click("#quick")
        bridge.wait_for("pause", after=mark)
        page.wait_for_timeout(400)
        expect(page.locator("#label")).to_have_text("同步中")
        status = page.locator("#status").text_content() or ""
        self.assertIn("遮屏未确认", status)
        self.assertIn("paused:true", status)

        # state went back to live and syncing continues
        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='STILL_LIVE'")
        bridge.wait_for("show", after=mark, where=lambda r: content_show(r) and "STILL_LIVE" in (r.get("frame") or {}).get("markup", ""))

        state["ack"] = True
        mark = bridge.mark()
        page.click("#quick")
        bridge.wait_for("pause", after=mark)
        expect(page.locator("#label")).to_have_text("已遮屏")

    def test_status_paused_true_enters_paused_and_manual_resume_clears(self):
        state = {"paused": False, "hotkey": True}

        def responder(request):
            action = request.get("action")
            frame = request.get("frame") or {}
            if action == "pause":
                state["paused"] = True
            if action == "show" and frame.get("resume") is True:
                state["paused"] = False
            return 200, {"paused": state["paused"], "hotkey": state["hotkey"]}

        page, bridge = self.boot(responder=responder)
        self.start(page, bridge)
        state["paused"] = True  # simulate the global hotkey latch on the host
        expect(page.locator("#label")).to_have_text("已遮屏", timeout=6000)

        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='GLOBAL_PAUSE_LEAK'")
        page.wait_for_timeout(600)
        self.assertEqual([r for r in bridge.requests[mark:] if r.get("action") == "show" and content_show(r)], [])

        mark = bridge.mark()
        self.open_panel(page)
        page.click("#start")
        first = bridge.wait_for("show", after=mark, where=content_show)["frame"]
        self.assertIs(first.get("resume"), True)
        expect(page.locator("#label")).to_have_text("同步中")

    def test_hotkey_hint_and_keyboard_behaviour(self):
        # hotkey=true: the page-level Ctrl+Shift+B must not send pause (the OS hotkey does it)
        page, bridge = self.boot()
        self.start(page, bridge)
        mark = bridge.mark()
        page.keyboard.press("Control+Shift+B")
        page.wait_for_timeout(600)
        self.assertEqual(len([r for r in bridge.requests[mark:] if r.get("action") == "pause"]), 0,
                         "with a registered global hotkey the page shortcut only refreshes status")
        expect(page.locator("#label")).to_have_text("同步中")

        # hotkey=false: a note appears and the page shortcut still pauses locally
        def quiet(request):
            return 200, {"paused": request.get("action") == "pause", "hotkey": False}

        page2, bridge2 = self.boot(responder=quiet)
        self.start(page2, bridge2)
        page2.wait_for_timeout(200)
        note = page2.locator("#hotkeyNote").text_content() or ""
        self.assertIn("系统热键未注册", note)
        self.assertIn("Ctrl+Shift+B", note)
        mark = bridge2.mark()
        page2.keyboard.press("Control+Shift+B")
        bridge2.wait_for("pause", after=mark)
        expect(page2.locator("#label")).to_have_text("已遮屏")

    def test_late_paused_status_after_resume_is_ignored(self):
        state = {"paused": False, "hold": False}

        def responder(request):
            action = request.get("action")
            frame = request.get("frame") or {}
            if action == "pause":
                state["paused"] = True
            if action == "show" and frame.get("resume") is True:
                state["paused"] = False
            if action == "status" and state["hold"]:
                return HOLD
            return 200, {"paused": state["paused"], "hotkey": True}

        page, bridge = self.boot(responder=responder)
        self.start(page, bridge)
        state["paused"] = True
        expect(page.locator("#label")).to_have_text("已遮屏", timeout=6000)

        # hold the next heartbeat's reply, click resume, then let the stale paused:true land late
        state["hold"] = True
        wait_until(page, lambda: len(bridge.held) >= 1, 6000, "a status heartbeat should be held")
        mark = bridge.mark()
        self.open_panel(page)
        page.click("#start")
        expect(page.locator("#label")).to_have_text("同步中")

        state["hold"] = False
        released = bridge.release_held({"paused": True, "hotkey": True})
        self.assertGreaterEqual(released, 1)

        # the stale reply from the previous epoch must not pull the state back to paused;
        # once the chain frees up the resume frame goes out and stays live
        first = bridge.wait_for("show", after=mark, where=content_show)["frame"]
        self.assertIs(first.get("resume"), True)
        expect(page.locator("#label")).to_have_text("同步中")
        page.wait_for_timeout(600)
        expect(page.locator("#label")).to_have_text("同步中")

    # ---- delay queue -------------------------------------------------
    def test_delay_defers_show_and_queue_is_bounded(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        self.set_view(page, delay=2)
        page.wait_for_timeout(250)

        mark = bridge.mark()
        t0 = time.monotonic()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='DELAYED_CONTENT'")
        page.wait_for_timeout(600)
        early = [r for r in bridge.requests[mark:] if r.get("action") == "show"
                 and "DELAYED_CONTENT" in (r.get("frame") or {}).get("markup", "")]
        self.assertEqual(early, [], "delay=2 must defer the captured frame")
        bridge.wait_for("show", after=mark, where=content_show, timeout_ms=6000)
        elapsed = time.monotonic() - t0
        self.assertGreater(elapsed, 1.2)
        self.assertLess(elapsed, 5.0)
        wait_until(page, lambda: self.queue_size(page) == 0, 2000, "delay queue drains after sending")

        # queue is bounded to 8 frames, oldest dropped, newest kept
        self.set_view(page, delay=5)
        page.wait_for_timeout(300)
        mark = bridge.mark()
        peak = 0
        for i in range(12):
            page.evaluate("(i) => { document.querySelector('main[data-conversation-content] h3').textContent = 'QUEUED_' + i }", i)
            page.wait_for_timeout(110)
            peak = max(peak, self.queue_size(page))
        self.assertLessEqual(peak, 8, "delay queue never exceeds its bound")
        self.assertEqual(peak, 8, "the queue reaches its bound of 8")
        self.assertIn("延迟队列 8/8", page.locator("#delayState").text_content() or "")
        host = page.locator("[data-streamer-control]")
        wait_until(page, lambda: host.get_attribute("data-delay-deferred") == "true", 1500,
                   "the newest frame is parked in the deferred slot while the queue is full")
        self.assertIn("待入队 1", page.locator("#delayState").text_content() or "")
        self.assertEqual(self.queue_size(page), 8)

        bridge.wait_for("show", after=mark,
                        where=lambda r: content_show(r) and "QUEUED_11" in (r.get("frame") or {}).get("markup", ""),
                        timeout_ms=9000)
        wait_until(page, lambda: self.queue_size(page) == 0, 3000, "queue drains after the delayed sends")
        wait_until(page, lambda: host.get_attribute("data-delay-deferred") == "false", 2000,
                   "the deferred slot is empty after the flush")

    def test_delay_cleared_by_pause_freeze_and_privacy_changes(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        self.set_view(page, delay=2)
        page.wait_for_timeout(250)

        # manual pause is immediate and clears the pending queue
        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='DELAY_PAUSE_SECRET'")
        page.wait_for_timeout(400)
        self.assertGreaterEqual(self.queue_size(page), 1)
        t0 = time.monotonic()
        page.click("#quick")
        bridge.wait_for("pause", after=mark)
        self.assertLess(time.monotonic() - t0, 1.5, "pause must not wait for the delay")
        self.assertEqual(self.queue_size(page), 0)
        expect(page.locator("#label")).to_have_text("已遮屏")
        page.wait_for_timeout(2300)
        self.assertFalse(any("DELAY_PAUSE_SECRET" in (r.get("frame") or {}).get("markup", "")
                             for r in bridge.requests[mark:] if r.get("action") == "show"))

        # manual resume bypasses the delay
        mark = bridge.mark()
        t0 = time.monotonic()
        self.open_panel(page)
        page.click("#start")
        first = bridge.wait_for("show", after=mark, where=content_show, timeout_ms=2000)["frame"]
        self.assertLess(time.monotonic() - t0, 1.5, "the resume frame bypasses the delay")
        self.assertIs(first.get("resume"), True)
        expect(page.locator("#label")).to_have_text("同步中")

        # freeze clears a pending delayed capture
        self.set_view(page, delay=2)
        page.wait_for_timeout(300)
        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='DELAY_FREEZE_SECRET'")
        page.wait_for_timeout(400)
        self.assertGreaterEqual(self.queue_size(page), 1)
        page.click("#freeze")
        expect(page.locator("#label")).to_have_text("已定格")
        self.assertEqual(self.queue_size(page), 0)
        page.wait_for_timeout(2300)
        self.assertFalse(any("DELAY_FREEZE_SECRET" in (r.get("frame") or {}).get("markup", "")
                             for r in bridge.requests[mark:] if r.get("action") == "show"))

        mark = bridge.mark()
        self.open_panel(page)
        page.click("#start")
        first = bridge.wait_for("show", after=mark, where=content_show, timeout_ms=2000)["frame"]
        self.assertIs(first.get("resume"), True)
        expect(page.locator("#label")).to_have_text("同步中")

        # privacy change (custom words) pauses immediately and clears the queue
        self.set_view(page, delay=2)
        page.wait_for_timeout(300)
        mark = bridge.mark()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='PRIVACY_WORD_SECRET'")
        page.wait_for_timeout(400)
        t0 = time.monotonic()
        page.fill("#words", "PRIVACY_WORD_SECRET")
        bridge.wait_for("pause", after=mark)
        self.assertLess(time.monotonic() - t0, 1.5)
        self.assertEqual(self.queue_size(page), 0)
        expect(page.locator("#label")).to_have_text("已遮屏")
        page.wait_for_timeout(2300)
        self.assertFalse(any("PRIVACY_WORD_SECRET" in (r.get("frame") or {}).get("markup", "")
                             for r in bridge.requests[mark:] if r.get("action") == "show"))

    def test_setting_change_clears_queue_but_respects_delay(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        self.set_view(page, delay=5)
        page.wait_for_timeout(300)
        mark = bridge.mark()
        t0 = time.monotonic()
        page.check("#question")
        wait_until(page, lambda: self.queue_size(page) == 1, 2000,
                   "a privacy change clears the old queue and enqueues exactly one fresh capture")
        page.wait_for_timeout(1200)
        early = [r for r in bridge.requests[mark:] if r.get("action") == "show" and content_show(r)]
        self.assertEqual(early, [], "a hide-option change must not bypass the delay")
        frame = bridge.wait_for("show", after=mark, where=content_show, timeout_ms=8000)["frame"]
        self.assertGreater(time.monotonic() - t0, 3.5, "the fresh capture still waits for the delay")
        self.assertNotIn("PRIVATE_QUESTION", frame["markup"])
        self.assertEqual(self.queue_size(page), 0)

    def test_view_setting_change_respects_delay(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        self.set_view(page, delay=5)
        page.wait_for_timeout(300)
        mark = bridge.mark()
        t0 = time.monotonic()
        page.select_option("#fontScale", "2")
        wait_until(page, lambda: self.queue_size(page) == 1, 2000,
                   "a view setting change clears the queue and enqueues one fresh capture")
        page.wait_for_timeout(1200)
        early = [r for r in bridge.requests[mark:] if r.get("action") == "show" and content_show(r)]
        self.assertEqual(early, [], "a view setting change must not bypass the delay")
        frame = bridge.wait_for("show", after=mark,
                                where=lambda r: content_show(r) and (r.get("frame") or {}).get("presentation", {}).get("fontScale") == 2,
                                timeout_ms=8000)["frame"]
        self.assertGreater(time.monotonic() - t0, 3.5)
        self.assertEqual(frame["presentation"]["fontScale"], 2)
        self.assertEqual(self.queue_size(page), 0)

    def test_delay_nonzero_scroll_uses_full_capture(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        self.set_view(page, delay=2)
        page.wait_for_timeout(250)
        mark = bridge.mark()
        page.evaluate("document.getElementById('mainScroll').scrollTop = 240")
        frame = bridge.wait_for("show", after=mark, where=content_show, timeout_ms=5000)["frame"]
        self.assertTrue(frame.get("markup"), "delay>0 scroll uses a full capture")
        self.assertFalse(frame.get("scrollOnly"), "no scrollOnly frame while a delay is active")
        self.assertIn("data-dsh-mirror-scroll", frame["markup"])

    def test_auto_cover_is_immediate_with_delay_and_clears_pending(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        self.set_view(page, delay=5)
        page.wait_for_timeout(200)
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='BEFORE_COVER'")
        wait_until(page, lambda: self.queue_size(page) >= 1, 2000, "a delayed frame is pending")
        mark = bridge.mark()
        t0 = time.monotonic()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='-----BEGIN PRIVATE KEY----- MIIE_PRIVATE_BODY'")
        cover = bridge.wait_for("show", after=mark, timeout_ms=1500,
                                where=lambda r: bool((r.get("frame") or {}).get("cover")))["frame"]
        self.assertLess(time.monotonic() - t0, 1.5, "auto cover must not wait for the delay")
        self.assertIn("私钥", cover["cover"])
        self.assertEqual(self.queue_size(page), 0, "the pending delayed frame is cleared by the cover")

        # a pointer move right after the cover must not produce a content frame that
        # could replace the cover; at most the lightweight pointer frame is allowed
        page.mouse.move(300, 250)
        page.wait_for_timeout(300)
        page.wait_for_timeout(5600)
        after = [r["frame"] for r in bridge.requests[mark:] if r.get("action") == "show"]
        covers = [f for f in after if f.get("cover")]
        content = [f for f in after if f.get("markup")]
        self.assertGreaterEqual(len(covers), 1)
        self.assertEqual(content, [], "no content frame may replace the cover")
        for frame in after:
            if frame.get("cover"):
                continue
            self.assertEqual(frame.get("markup"), "")
            self.assertTrue(frame.get("pointer"), "non-cover frames must be pointer-only")
        self.assertFalse(any("PRIVATE BODY" in (f.get("markup") or "") for f in after))

    def test_auto_cover_clears_full_delay_queue_and_deferred_slot(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        self.set_view(page, delay=5)
        page.wait_for_timeout(300)
        for i in range(10):
            page.evaluate("(i) => { document.querySelector('main[data-conversation-content] h3').textContent = 'BEFORE_COVER_' + i }", i)
            page.wait_for_timeout(110)
        host = page.locator("[data-streamer-control]")
        wait_until(page, lambda: host.get_attribute("data-delay-deferred") == "true", 2000,
                   "the delay queue is full with a deferred frame")
        self.assertEqual(self.queue_size(page), 8)

        mark = bridge.mark()
        t0 = time.monotonic()
        page.evaluate("document.querySelector('main[data-conversation-content] h3').textContent='-----BEGIN PRIVATE KEY----- MIIE_PRIVATE_BODY'")
        bridge.wait_for("show", after=mark, timeout_ms=1500,
                        where=lambda r: bool((r.get("frame") or {}).get("cover")))
        self.assertLess(time.monotonic() - t0, 1.5)
        self.assertEqual(self.queue_size(page), 0)
        self.assertEqual(host.get_attribute("data-delay-deferred"), "false")

        page.wait_for_timeout(5600)
        content = [r for r in bridge.requests[mark:] if r.get("action") == "show"
                   and (r.get("frame") or {}).get("markup")]
        self.assertEqual(content, [], "queued and deferred pre-cover frames must never be sent")

    # ---- guard + sessionKey ------------------------------------------
    def test_guard_switch_is_immediate_with_delay_and_session_key_changes(self):
        page, bridge = self.boot()
        page.click("#open")
        page.check("#guard")
        self.start(page, bridge)
        self.set_view(page, delay=5)
        page.wait_for_timeout(300)
        before = bridge.last_frame("show").get("sessionKey")
        self.assertIsInstance(before, str)

        mark = bridge.mark()
        t0 = time.monotonic()
        page.evaluate("""() => {
            const main = document.querySelector('main[data-conversation-content]');
            main.dataset.conversationSession = 'C';
            main.querySelector('h3').textContent = 'DELAY_GUARD_SECRET';
        }""")
        expect(page.locator("#label")).to_have_text("已遮屏", timeout=2000)
        self.assertLess(time.monotonic() - t0, 1.5)
        self.assertEqual(self.queue_size(page), 0)
        page.wait_for_timeout(1200)
        self.assertFalse(any("DELAY_GUARD_SECRET" in (r.get("frame") or {}).get("markup", "")
                             for r in bridge.requests[mark:] if r.get("action") == "show"))

        # resume: urgent, resume flag, and a new sessionKey (not the real session id)
        mark = bridge.mark()
        self.open_panel(page)
        page.click("#start")
        first = bridge.wait_for("show", after=mark, where=content_show, timeout_ms=2000)["frame"]
        self.assertIs(first.get("resume"), True)
        self.assertIn("DELAY_GUARD_SECRET", first["markup"])
        self.assertNotEqual(first.get("sessionKey"), before)
        self.assertNotIn("C", first.get("sessionKey"))

    # ---- hits, preflight, timer --------------------------------------
    def test_hits_counter_and_preflight(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        text = page.locator("#hits").text_content() or ""
        match = re.search(r"当前命中\s*(\d+)\s*处\s*·\s*累计\s*(\d+)\s*处", text)
        self.assertIsNotNone(match, "hits text format: " + text)
        n, total = int(match.group(1)), int(match.group(2))
        self.assertGreater(n, 0)
        self.assertGreaterEqual(total, n)
        self.assertEqual(page.locator("[data-streamer-control]").get_attribute("data-hits"), str(n))

        mark = bridge.mark()
        page.evaluate("""() => {
            const p = document.createElement('p');
            p.textContent = '新增联系 demo2@example.com';
            document.querySelector('main[data-conversation-content] article').append(p);
        }""")
        bridge.wait_for("show", after=mark, where=content_show)
        text2 = page.locator("#hits").text_content() or ""
        match2 = re.search(r"当前命中\s*(\d+)\s*处\s*·\s*累计\s*(\d+)\s*处", text2)
        n2, total2 = int(match2.group(1)), int(match2.group(2))
        self.assertGreater(n2, n)
        self.assertGreater(total2, total)

        self.open_panel(page)
        self.open_group(page, "groupAssist")
        page.click("#preflight")
        result = page.locator("#preflightResult").text_content() or ""
        self.assertIn("结论：可以开播。", result)
        self.assertEqual(page.locator("[data-streamer-control]").get_attribute("data-preflight"), "ok")

    def test_preflight_warns_without_a_session_marker(self):
        page, bridge = self.boot(legacy_html())
        page.click("#open")
        page.check("#guard")
        self.open_group(page, "groupAssist")
        page.click("#preflight")
        result = page.locator("#preflightResult").text_content() or ""
        self.assertIn("结论：有", result)
        self.assertIn("项需要确认", result)
        self.assertIn("暂不建议开播", result)
        self.assertEqual(page.locator("[data-streamer-control]").get_attribute("data-preflight"), "warn")

    def test_timer_runs_during_session(self):
        page, bridge = self.boot()
        self.assertFalse(page.locator("#timer").is_visible())
        self.start(page, bridge)
        self.assertTrue(page.locator("#timer").is_visible())
        self.assertEqual(page.get_attribute("#timer", "role"), "timer")
        initial = page.locator("#timer").inner_text()
        self.assertRegex(initial, r"^\d\d:\d\d$")
        wait_until(page, lambda: page.locator("#timer").inner_text() != initial, 3000, "timer should advance")
        self.assertRegex(page.locator("#timer").inner_text(), r"^\d\d:\d\d$")

        # the timer keeps running while paused
        page.click("#quick")
        expect(page.locator("#label")).to_have_text("已遮屏")
        paused_at = page.locator("#timer").inner_text()
        wait_until(page, lambda: page.locator("#timer").inner_text() != paused_at, 3000, "timer keeps counting while paused")

        self.open_panel(page)
        page.click("#end")
        wait_until(page, lambda: page.locator("#timer").is_hidden(), 3000, "timer hides after end")
        self.assertEqual(page.locator("#timer").text_content(), "00:00")

    # ---- persistence -------------------------------------------------
    def test_view_settings_persist_in_their_own_key(self):
        page, bridge = self.boot()
        self.open_panel(page)
        self.open_group(page, "groupViewer")
        self.set_view(page, fontScale=1.5, ratio="9:16", spotlight=True, pen=True,
                      coverText="自定义遮屏", coverColor="#112233", delay=2)
        page.wait_for_timeout(200)
        stored = json.loads(page.evaluate("localStorage.getItem('dsh.streamer-mode.view.v1')") or "null")
        self.assertEqual(stored, {
            "fontScale": 1.5, "ratio": "9:16", "pen": True, "spotlight": True,
            "coverText": "自定义遮屏", "coverColor": "#112233", "delay": 2,
        })

        fresh = self.reload(page)
        fresh.click("#open")
        self.open_group(fresh, "groupViewer")
        self.assertEqual(fresh.input_value("#fontScale"), "1.5")
        self.assertEqual(fresh.input_value("#ratio"), "9:16")
        self.assertTrue(fresh.is_checked("#spotlight"))
        self.assertTrue(fresh.is_checked("#pen"))
        self.assertEqual(fresh.input_value("#coverText"), "自定义遮屏")
        self.assertEqual(fresh.input_value("#coverColor"), "#112233")
        self.assertEqual(fresh.input_value("#delay"), "2")

        # starting sends the persisted presentation (delay=2 makes the first show wait)
        fresh.select_option("#delay", "0")
        bridge2 = Bridge(fresh)
        mark = bridge2.mark()
        fresh.click("#start")
        frame = bridge2.wait_for("show", after=mark, where=content_show, timeout_ms=5000)["frame"]
        self.assertEqual(frame["presentation"], {
            "fontScale": 1.5, "ratio": "9:16", "pen": True, "spotlight": True,
            "coverText": "自定义遮屏", "coverColor": "#112233",
        })

    def test_custom_scene_save_apply_persist_delete(self):
        page, bridge = self.boot()
        page.click("#open")
        page.check("#question")
        page.uncheck("#sidebar")
        self.open_group(page, "groupViewer")
        self.set_view(page, fontScale=1.5, ratio="16:9", spotlight=True, coverText="场景遮屏", coverColor="#223344")
        self.open_group(page, "groupPreset")
        page.fill("#sceneName", "汇报 A")
        page.click("#saveScene")
        page.wait_for_timeout(150)

        scenes = json.loads(page.evaluate("localStorage.getItem('dsh.streamer-mode.scenes.v1')") or "null")
        self.assertIsInstance(scenes, list)
        saved = next((s for s in scenes if s.get("name") == "汇报 A"), None)
        self.assertIsNotNone(saved)
        self.assertEqual(saved["flags"]["question"], True)
        self.assertEqual(saved["flags"]["sidebar"], False)
        self.assertEqual(saved["guard"], False)
        self.assertEqual(saved["presentation"]["fontScale"], 1.5)
        self.assertEqual(saved["presentation"]["ratio"], "16:9")
        self.assertEqual(saved["presentation"]["spotlight"], True)
        self.assertEqual(saved["presentation"]["coverText"], "场景遮屏")
        self.assertEqual(saved["presentation"]["coverColor"], "#223344")
        self.assertIn("delay", saved)

        # mutate the live controls away, then pick the scene -> whole snapshot returns
        page.uncheck("#question")
        page.check("#sidebar")
        page.select_option("#fontScale", "1")
        page.select_option("#scenes", label="汇报 A")
        page.wait_for_timeout(200)
        self.assertTrue(page.is_checked("#question"))
        self.assertFalse(page.is_checked("#sidebar"))
        self.assertEqual(page.input_value("#fontScale"), "1.5")
        self.assertEqual(page.input_value("#ratio"), "16:9")

        fresh = self.reload(page)
        fresh.click("#open")
        options = fresh.locator("#scenes option").all_text_contents()
        self.assertIn("汇报 A", options)
        fresh.select_option("#scenes", label="汇报 A")
        fresh.wait_for_timeout(200)
        self.assertTrue(fresh.is_checked("#question"))
        self.assertEqual(fresh.input_value("#fontScale"), "1.5")

        fresh.click("#deleteScene")
        fresh.wait_for_timeout(150)
        scenes = json.loads(fresh.evaluate("localStorage.getItem('dsh.streamer-mode.scenes.v1')") or "[]")
        self.assertNotIn("汇报 A", [s.get("name") for s in scenes])

    def test_scene_switch_respects_delay_after_clearing_queue(self):
        page, bridge = self.boot()
        page.click("#open")
        page.check("#question")
        self.set_view(page, fontScale=1.5, delay=5)
        page.fill("#sceneName", "延迟场景")
        page.click("#saveScene")
        page.wait_for_timeout(150)
        # move away from the snapshot and make the initial frame immediate
        page.uncheck("#question")
        self.set_view(page, fontScale=1, delay=0)
        page.wait_for_timeout(150)
        first = self.start(page, bridge)
        self.assertEqual(first["presentation"]["fontScale"], 1)
        self.assertIn("PRIVATE_QUESTION", first["markup"])

        self.open_panel(page)
        mark = bridge.mark()
        t0 = time.monotonic()
        page.select_option("#scenes", label="延迟场景")
        wait_until(page, lambda: self.queue_size(page) == 1, 2000,
                   "a scene switch clears the queue and enqueues one fresh capture")
        page.wait_for_timeout(1200)
        early = [r for r in bridge.requests[mark:] if r.get("action") == "show" and content_show(r)]
        self.assertEqual(early, [], "a scene switch must not bypass the delay")
        frame = bridge.wait_for("show", after=mark,
                                where=lambda r: content_show(r) and (r.get("frame") or {}).get("presentation", {}).get("fontScale") == 1.5,
                                timeout_ms=8000)["frame"]
        self.assertGreater(time.monotonic() - t0, 3.5)
        self.assertNotIn("PRIVATE_QUESTION", frame["markup"])
        self.assertEqual(self.queue_size(page), 0)

    def test_temp_hide_selection_and_clear(self):
        page, bridge = self.boot()
        self.start(page, bridge)
        mark = bridge.mark()
        page.evaluate("""() => {
            const p = document.querySelector('main[data-conversation-content] article p');
            p.textContent = 'TEMP_SELECTED_WORD 出现在这里';
        }""")
        bridge.wait_for("show", after=mark, where=lambda r: content_show(r) and "TEMP_SELECTED_WORD" in (r.get("frame") or {}).get("markup", ""))

        self.open_panel(page)
        page.evaluate("""() => {
            const p = document.querySelector('main[data-conversation-content] article p');
            const node = p.firstChild;
            const range = document.createRange();
            range.setStart(node, 0);
            range.setEnd(node, 'TEMP_SELECTED_WORD'.length);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        }""")
        mark = bridge.mark()
        page.locator("#hideSelection").dispatch_event("click")
        page.wait_for_timeout(200)
        temp = page.locator("#tempWords").text_content() or ""
        self.assertIn("TEMP_SELECTED_WORD", temp)
        self.assertGreater(page.locator("#tempWords .chip").count(), 0)
        frame = bridge.wait_for("show", after=mark, where=content_show)["frame"]
        self.assertNotIn("TEMP_SELECTED_WORD", frame["markup"])
        self.assertIn("••••", frame["markup"])
        self.assertNotIn("TEMP_SELECTED_WORD", page.evaluate("JSON.stringify(localStorage)"))

        mark = bridge.mark()
        page.click("#clearTemp")
        frame = bridge.wait_for("show", after=mark, where=lambda r: content_show(r) and "TEMP_SELECTED_WORD" in (r.get("frame") or {}).get("markup", ""))["frame"]
        self.assertIn("TEMP_SELECTED_WORD", frame["markup"])

    def test_manual_override_highlight_and_preset_state(self):
        page, bridge = self.boot()
        page.click("#open")
        page.click("#presetLive")
        page.check("#question")
        self.assertEqual(page.get_attribute("#presetLive", "aria-pressed"), "true")
        state = page.locator("#presetState").text_content() or ""
        self.assertIn("当前：", state)
        self.assertIn("已手动调整", state)

        fresh = self.reload(page)
        fresh.click("#open")
        self.assertEqual(fresh.get_attribute("#presetLive", "aria-pressed"), "true")
        state = fresh.locator("#presetState").text_content() or ""
        self.assertIn("已手动调整", state)

        fresh.click("#reset")
        fresh.wait_for_timeout(100)
        self.assertNotIn("已手动调整", fresh.locator("#presetState").text_content() or "")
        self.assertNotEqual(fresh.get_attribute("#presetLive", "aria-pressed"), "true")

    def test_storage_write_failure_warns_and_retry_recovers(self):
        init = """
        (() => {
          const original = Storage.prototype.setItem;
          window.__failStorage = true;
          window.__restoreStorage = () => { window.__failStorage = false; };
          Storage.prototype.setItem = function(key, value) {
            if (window.__failStorage) throw new DOMException('quota', 'QuotaExceededError');
            return original.call(this, key, value);
          };
        })()
        """
        page, bridge = self.boot(init_scripts=[init])
        page.click("#open")
        page.check("#question")
        page.wait_for_timeout(200)
        self.assertTrue(page.locator("#storageWarning").is_visible())
        message = page.locator("#storageMessage").text_content() or ""
        self.assertIn("设置未保存：本机存储不可用", message)
        self.assertIn("本次修改仍生效，刷新后会回到上次保存的设置", message)
        self.assertEqual(page.locator("[data-streamer-control]").get_attribute("data-storage-error"), "true")
        self.assertTrue(page.is_checked("#question"), "the in-memory change still applies")

        page.evaluate("window.__restoreStorage()")
        page.click("#retrySave")
        page.wait_for_timeout(200)
        self.assertFalse(page.locator("#storageWarning").is_visible())
        self.assertEqual(page.locator("[data-streamer-control]").get_attribute("data-storage-error"), "")
        fresh = self.reload(page)
        fresh.click("#open")
        self.assertTrue(fresh.is_checked("#question"))

    def test_storage_read_failure_uses_defaults_with_message(self):
        init = """
        (() => {
          const original = Storage.prototype.getItem;
          Storage.prototype.getItem = function(key) {
            if (String(key).startsWith('dsh.streamer-mode.')) throw new DOMException('blocked', 'SecurityError');
            return original.call(this, key);
          };
        })()
        """
        page, bridge = self.boot(init_scripts=[init])
        page.click("#open")
        message = (page.locator("#storageMessage").text_content() or "") + (page.locator("#storageWarning").text_content() or "")
        self.assertIn("无法读取本机设置，已使用默认值", message)
        self.assertTrue(page.is_checked("#sidebar"))
        self.assertEqual(page.locator("[data-streamer-control]").get_attribute("data-storage-error"), "true")


if __name__ == "__main__":
    import unittest

    unittest.main(verbosity=2)
