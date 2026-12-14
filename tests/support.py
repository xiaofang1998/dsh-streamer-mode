"""Shared Playwright harness for the streamer-mode desktop compatibility tests.

The tests never open a real DSH session, a real viewer window or the network:
every page is a synthetic HTML fixture and /streamer-mode/viewer is answered
by a local mock bridge.
"""
from __future__ import annotations

import json
import os
import sys
import time
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CLIENT_JS = ROOT / "client.js"
INDEX_JS = ROOT / "index.js"
VIEWER_HTML = ROOT / "viewer.html"


def find_chrome() -> str | None:
    """Return an explicit Chrome path when available, else None (Playwright bundle)."""
    env = os.environ.get("CHROME_PATH")
    if env and Path(env).exists():
        return env
    candidates: list[Path] = []
    if sys.platform == "win32":
        local = Path(os.environ.get("LOCALAPPDATA", ""))
        for base in (os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)"), str(local)):
            if base:
                candidates.append(Path(base) / "Google" / "Chrome" / "Application" / "chrome.exe")
        candidates.append(local / "Chromium" / "Application" / "chrome.exe")
    elif sys.platform == "darwin":
        candidates.append(Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"))
    else:
        candidates.extend([Path("/usr/bin/google-chrome"), Path("/usr/bin/chromium"), Path("/usr/bin/chromium-browser")])
    for candidate in candidates:
        if candidate.exists():
            return str(candidate)
    return None


def wait_until(page, predicate, timeout_ms: int = 5000, message: str = "condition not met"):
    """Poll a predicate until truthy, pumping Playwright events in between."""
    deadline = time.monotonic() + timeout_ms / 1000
    while time.monotonic() < deadline:
        value = predicate()
        if value:
            return value
        page.wait_for_timeout(40)
    raise AssertionError(message)


HOLD = object()


def content_show(request) -> bool:
    """True for a show that carries a capture or cover, not a pointer-only light frame."""
    frame = (request or {}).get("frame") or {}
    return bool(frame.get("markup")) or bool(frame.get("cover"))


class Bridge:
    """Mock /streamer-mode/viewer endpoint that records every request."""

    def __init__(self, page, responder=None):
        self.page = page
        self.requests: list[dict] = []
        self.headers: list[dict] = []
        self.methods: list[str] = []
        self.held = []
        self.responder = responder or default_responder
        page.route("**/streamer-mode/viewer", self._handle)

    def _handle(self, route):
        try:
            body = route.request.post_data_json
        except Exception:
            body = None
        if isinstance(body, dict):
            self.requests.append(body)
            self.headers.append(dict(route.request.headers))
            self.methods.append(route.request.method)
        try:
            result = self.responder(body)
        except Exception as exc:  # surface responder bugs as a 500 the client can report
            status, payload = 500, {"error": str(exc)}
        else:
            if result is HOLD:
                self.held.append(route)
                return
            status, payload = result
        route.fulfill(status=status, content_type="application/json", body=json.dumps(payload if payload is not None else {}))

    def release_held(self, payload):
        """Fulfil previously held requests with the given JSON body (late reply)."""
        held, self.held = self.held, []
        for route in held:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(payload))
        return len(held)

    def actions(self, name: str | None = None) -> list[dict]:
        if name is None:
            return list(self.requests)
        return [r for r in self.requests if r.get("action") == name]

    def frames(self, action: str = "show") -> list[dict]:
        return [r.get("frame") or {} for r in self.requests if r.get("action") == action]

    def mark(self) -> int:
        return len(self.requests)

    def wait_for(self, action: str, after: int = 0, timeout_ms: int = 5000, where=None) -> dict:
        """Wait for the next matching request; `after` is a request index from mark()."""
        def found():
            for request in self.requests[after:]:
                if request.get("action") == action and (where is None or where(request)):
                    return request
            return None
        return wait_until(self.page, found, timeout_ms, f"no {action!r} request after index {after}")

    def last_frame(self, action: str = "show") -> dict:
        frames = self.frames(action)
        if not frames:
            raise AssertionError(f"no {action} frame recorded")
        return frames[-1]


def default_responder(request):
    """2.5.0 host semantics: a successful pause latches paused=true."""
    action = (request or {}).get("action")
    return 200, {"paused": action == "pause", "hotkey": True}


class BrowserCase(unittest.TestCase):
    """unittest base class that owns one headless browser per module."""

    @classmethod
    def setUpClass(cls):
        cls._pw = sync_playwright().start()
        executable = find_chrome()
        kwargs = {"headless": True}
        if executable:
            kwargs["executable_path"] = executable
        try:
            cls._browser = cls._pw.chromium.launch(**kwargs)
        except Exception:
            cls._pw.stop()
            raise

    @classmethod
    def tearDownClass(cls):
        cls._browser.close()
        cls._pw.stop()

    def make_page(self, html: str, viewport=(1040, 690), init_scripts=()):
        """Open a fresh context on localhost with the synthetic DSH page."""
        context = self._browser.new_context(viewport={"width": viewport[0], "height": viewport[1]}, locale="zh-CN")
        self.addCleanup(context.close)
        page = context.new_page()
        page.set_default_timeout(4000)
        self.errors: list[str] = []
        page.on("pageerror", lambda error: self.errors.append(str(error)))
        for script in init_scripts:
            page.add_init_script(script)
        page.route("http://localhost/", lambda route: route.fulfill(body=html, content_type="text/html"))
        page.goto("http://localhost/")
        return page

    def mount(self, page):
        """Install the module loader stub and load client.js; returns the dispose callable."""
        page.evaluate("""() => {
            window.__ModuleLoader__ = { load(module) {
                module.factory().apply({ effect(fn) { window.__dispose = fn(); return window.__dispose } })
            } }
        }""")
        page.add_script_tag(path=str(CLIENT_JS))
        return lambda: page.evaluate("window.__dispose && window.__dispose()")

    def start_plugin(self, html: str, viewport=(1040, 690), responder=None, init_scripts=()):
        """Open fixture + bridge + mounted client. Returns (page, bridge, dispose)."""
        page = self.make_page(html, viewport, init_scripts=init_scripts)
        bridge = Bridge(page, responder)
        dispose = self.mount(page)
        return page, bridge, dispose

    def open_panel(self, page):
        page.click("#open")

    def start_session(self, page, bridge, expect_show: bool = True):
        mark = bridge.mark()
        page.click("#start")
        if expect_show:
            bridge.wait_for("show", after=mark)
        return mark

    def assert_no_page_errors(self):
        self.assertFalse(self.errors, f"page errors: {self.errors!r}")


def preview(value, limit: int = 400) -> str:
    """Short readable value for assertion messages."""
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return text if len(text) <= limit else text[:limit] + "…"
