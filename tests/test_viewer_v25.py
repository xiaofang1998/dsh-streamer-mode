"""Viewer-side cases for the 2.5.0 presentation contract.

viewer.html is driven through a fake WebView2 bridge: the page posts only
"shown"/"failed" acknowledgements, never frame data.
"""
from __future__ import annotations

import json
import unittest

from support import BrowserCase, VIEWER_HTML

INIT = """
(() => {
  const listeners = [];
  window.__posted = [];
  const webview = {
    addEventListener(type, fn) { if (type === 'message') listeners.push(fn) },
    postMessage(msg) { window.__posted.push(msg) },
  };
  Object.defineProperty(window, 'chrome', { value: { webview }, configurable: true });
  window.__send = data => { for (const fn of listeners) fn({ data }); return window.__posted.slice() };
})()
"""

BASE = {"w": 800, "h": 600, "htmlAttrs": [], "bodyAttrs": [], "css": ""}
PAGE_HTML = '<p style="font-size:20px">hello viewer</p><div id="s" data-dsh-scroll-slot="0" style="height:100px;overflow:auto"><div style="height:500px">tall</div></div>'


class Viewer25(BrowserCase):
    def open_viewer(self, viewport=(1040, 690)):
        page = self.make_page("<!doctype html><html><body></body></html>", viewport)
        page.add_init_script(INIT)
        page.route("http://viewer.local/", lambda route: route.fulfill(body=VIEWER_HTML.read_text(encoding="utf-8"), content_type="text/html"))
        # Allow slow Windows runners to start the renderer without relaxing action timeouts.
        page.set_default_navigation_timeout(30000)
        page.goto("http://viewer.local/")
        return page

    def send(self, page, data):
        posted = page.evaluate("(data) => window.__send(data)", data)
        self.assertTrue(posted, "viewer must acknowledge a message")
        self.assertEqual(posted[-1], "shown")
        return posted

    def frame(self, **extra):
        data = dict(BASE)
        data.update(markup=PAGE_HTML)
        data.update(extra)
        return data

    # -- font scale and ratio ------------------------------------------
    def test_font_scale_and_ratio_layout(self):
        page = self.open_viewer()
        self.assertEqual(page.evaluate("document.body.dataset.viewerState"), "waiting")

        self.send(page, self.frame(presentation={"fontScale": 2, "ratio": "auto"}))
        self.assertEqual(page.evaluate("document.body.dataset.fontScale"), "2")
        self.assertEqual(page.evaluate("getComputedStyle(document.getElementById('screen').contentDocument.querySelector('p')).fontSize"), "40px")

        self.send(page, self.frame(presentation={"fontScale": 1}))
        self.assertEqual(page.evaluate("getComputedStyle(document.getElementById('screen').contentDocument.querySelector('p')).fontSize"), "20px")

        self.send(page, self.frame(presentation={"fontScale": 1.25, "ratio": "16:9"}))
        self.assertEqual(page.evaluate("document.body.dataset.fontScale"), "1.25")
        box = page.evaluate("document.getElementById('stage').getBoundingClientRect().toJSON()")
        self.assertAlmostEqual(box["width"] / box["height"], 16 / 9, places=2)
        self.assertAlmostEqual(box["x"] + box["width"] / 2, 1040 / 2, places=0)

        self.send(page, self.frame(presentation={"ratio": "9:16"}))
        box = page.evaluate("document.getElementById('stage').getBoundingClientRect().toJSON()")
        self.assertAlmostEqual(box["width"] / box["height"], 9 / 16, places=2)
        self.assertAlmostEqual(box["y"], 0, places=1)

        self.send(page, self.frame(presentation={"ratio": "4:3"}))
        box = page.evaluate("document.getElementById('stage').getBoundingClientRect().toJSON()")
        self.assertAlmostEqual(box["width"] / box["height"], 4 / 3, places=2)

        self.send(page, self.frame(presentation={"ratio": "auto"}))
        box = page.evaluate("document.getElementById('stage').getBoundingClientRect().toJSON()")
        self.assertEqual((round(box["width"]), round(box["height"])), (1040, 690))

        # an out-of-range font scale never grows beyond the allowed 1..2 range
        self.send(page, self.frame(presentation={"fontScale": 3}))
        self.assertEqual(page.evaluate("document.body.dataset.fontScale"), "1.25")

    # -- pointer spotlight + scrollOnly ---------------------------------
    def test_pointer_spotlight_and_scroll_only(self):
        page = self.open_viewer()
        self.send(page, self.frame(presentation={"spotlight": True, "ratio": "16:9"}, pointer=[100, 200]))
        spot = page.evaluate("JSON.stringify({...document.getElementById('spotlight').dataset})")
        spot = json.loads(spot)
        self.assertEqual((spot["sourceX"], spot["sourceY"]), ("100", "200"))
        rect = page.evaluate("document.getElementById('screen').getBoundingClientRect().toJSON()")
        expected_x = round(rect["x"] + 100 * rect["width"] / 800)
        expected_y = round(rect["y"] + 200 * rect["height"] / 600)
        self.assertEqual(int(spot["x"]), expected_x)
        self.assertEqual(int(spot["y"]), expected_y)

        # pointer-only update (no markup) keeps the current frame and moves the spotlight
        self.send(page, {"pointer": [200, 300]})
        spot = json.loads(page.evaluate("JSON.stringify({...document.getElementById('spotlight').dataset})"))
        self.assertEqual((spot["sourceX"], spot["sourceY"]), ("200", "300"))
        self.assertFalse(page.locator("#spotlight").is_hidden())

        # scrollOnly may carry a fresh pointer in the same message
        self.send(page, {"scrollOnly": [[0, 0, 120, 0]], "pointer": [50, 60]})
        self.assertEqual(page.evaluate("document.getElementById('screen').contentDocument.getElementById('s').scrollTop"), 120)
        spot = json.loads(page.evaluate("JSON.stringify({...document.getElementById('spotlight').dataset})"))
        self.assertEqual((spot["sourceX"], spot["sourceY"]), ("50", "60"))

        self.send(page, {"presentation": {"spotlight": False}})
        self.assertTrue(page.locator("#spotlight").is_hidden())

        # cover hides the spotlight; the live frame brings it back
        self.send(page, {"cover": "画面已暂停", "paused": True, "presentation": {"coverText": "画面已暂停", "coverColor": "#161920", "spotlight": True}})
        self.assertTrue(page.locator("#spotlight").is_hidden())
        self.assertEqual(page.evaluate("document.body.dataset.viewerState"), "covered")

    # -- local pen ------------------------------------------------------
    def test_pen_drawing_is_local_and_cleared_by_cover_and_session(self):
        page = self.open_viewer()
        self.send(page, self.frame(presentation={"pen": True}))
        self.assertTrue(page.locator("#penbar").is_visible())
        self.assertFalse(page.locator("#pen").is_hidden())

        page.mouse.move(320, 300)
        page.mouse.down()
        page.mouse.move(360, 330, steps=3)
        page.mouse.up()
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.strokes"), "1")

        page.click("#penArrow")
        self.assertEqual(page.get_attribute("#penArrow", "aria-pressed"), "true")
        page.mouse.move(400, 220)
        page.mouse.down()
        page.mouse.move(480, 280, steps=3)
        page.mouse.up()
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.strokes"), "2")

        page.click("#penClear")
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.strokes"), "0")

        # cover clears the strokes, resume does not bring them back
        page.mouse.move(320, 300)
        page.mouse.down()
        page.mouse.move(360, 330, steps=2)
        page.mouse.up()
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.strokes"), "1")
        self.send(page, {"cover": "画面已暂停", "paused": True, "presentation": {"coverText": "画面已暂停", "coverColor": "#161920", "pen": True}})
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.strokes"), "0")
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.drawing"), "false")
        self.send(page, self.frame(resume=True, presentation={"pen": True}))
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.strokes"), "0")
        self.assertTrue(page.locator("#penbar").is_visible())

        # switching session clears the local drawing
        page.mouse.move(320, 300)
        page.mouse.down()
        page.mouse.move(360, 330, steps=2)
        page.mouse.up()
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.strokes"), "1")
        self.send(page, self.frame(sessionId="session-a", presentation={"pen": True}))
        self.send(page, self.frame(sessionId="session-b", presentation={"pen": True}))
        self.assertEqual(page.evaluate("document.getElementById('pen').dataset.strokes"), "0")

        # turning the pen off hides the toolbar; nothing local is ever posted back
        self.send(page, self.frame(sessionId="session-b", presentation={"pen": False}))
        self.assertTrue(page.locator("#penbar").is_hidden())
        self.assertTrue(page.locator("#pen").is_hidden())
        posted = page.evaluate("window.__posted")
        self.assertTrue(all(item == "shown" for item in posted), posted)

    # -- cover text and colour -----------------------------------------
    def test_cover_text_and_background_colour(self):
        page = self.open_viewer()
        self.assertEqual(page.locator("#cover").inner_text(), "等待 DSH 画面")

        self.send(page, self.frame(presentation={"coverText": "稍等，马上回来", "coverColor": "#112233"}))
        self.assertTrue(page.locator("#cover").is_hidden())

        self.send(page, {"cover": "稍等，马上回来", "paused": True,
                         "presentation": {"coverText": "稍等，马上回来", "coverColor": "#112233"}})
        self.assertEqual(page.locator("#cover").inner_text(), "稍等，马上回来")
        self.assertEqual(page.evaluate("getComputedStyle(document.getElementById('cover')).backgroundColor"), "rgb(17, 34, 51)")
        self.assertEqual(page.get_attribute("#cover", "data-color"), "#112233")
        self.assertEqual(page.evaluate("getComputedStyle(document.getElementById('cover')).color"), "rgb(226, 230, 239)")

        # a light cover background switches to dark text
        self.send(page, {"cover": "浅色遮屏", "coverColor": "#f5f5f5",
                         "presentation": {"coverText": "浅色遮屏", "coverColor": "#f5f5f5"}})
        self.assertEqual(page.evaluate("getComputedStyle(document.getElementById('cover')).backgroundColor"), "rgb(245, 245, 245)")
        self.assertEqual(page.evaluate("getComputedStyle(document.getElementById('cover')).color"), "rgb(22, 25, 32)")

        # presentation-only pause without a cover string uses its coverText
        self.send(page, {"paused": True, "presentation": {"coverText": "预设遮屏文字", "coverColor": "#223344"}})
        self.assertEqual(page.locator("#cover").inner_text(), "预设遮屏文字")
        self.assertEqual(page.evaluate("getComputedStyle(document.getElementById('cover')).backgroundColor"), "rgb(34, 51, 68)")

        self.send(page, self.frame(resume=True, presentation={"coverText": "预设遮屏文字", "coverColor": "#223344"}))
        self.assertTrue(page.locator("#cover").is_hidden())
        self.assertEqual(page.evaluate("document.body.dataset.viewerState"), "live")

    def test_pointer_and_scroll_only_frames_do_not_leave_cover(self):
        page = self.open_viewer()
        self.send(page, self.frame(presentation={"coverText": "已自动遮屏", "coverColor": "#112233", "spotlight": True}))
        self.send(page, {"cover": "已自动遮屏", "paused": True,
                         "presentation": {"coverText": "已自动遮屏", "coverColor": "#112233", "spotlight": True}})
        self.assertEqual(page.evaluate("document.body.dataset.viewerState"), "covered")

        # pointer-only light frame: [x, y] + scrollOnly: [] must not clear the cover
        self.send(page, {"markup": "", "w": 800, "h": 600, "scrollOnly": [], "pointer": [80, 90],
                         "presentation": {"coverText": "已自动遮屏", "coverColor": "#112233", "spotlight": True}})
        self.assertEqual(page.evaluate("document.body.dataset.viewerState"), "covered")
        self.assertFalse(page.locator("#cover").is_hidden())
        self.assertEqual(page.locator("#cover").inner_text(), "已自动遮屏")

        # a scrollOnly update while covered also keeps the cover
        self.send(page, {"scrollOnly": [[0, 0, 60, 0]], "pointer": [10, 20]})
        self.assertEqual(page.evaluate("document.body.dataset.viewerState"), "covered")

        # only a real content frame with resume clears the cover
        self.send(page, self.frame(resume=True, presentation={"coverText": "已自动遮屏", "coverColor": "#112233"}))
        self.assertEqual(page.evaluate("document.body.dataset.viewerState"), "live")
        self.assertTrue(page.locator("#cover").is_hidden())


if __name__ == "__main__":
    unittest.main(verbosity=2)
