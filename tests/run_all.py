#!/usr/bin/env python3
"""Run the complete streamer-mode test suite.

Phases:
  1. node --check client.js index.js
  2. Pillow-free Python unittest browser suite (synthetic DSH pages)
  3. Node host protocol tests against index.js with a fake Viewer child
  4. the original tests/desktop.py smoke case

Everything runs locally and offline: no real DSH session, no real viewer window,
no network and no write access outside the repository.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent

if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass


def node_binary() -> str:
    return os.environ.get("NODE_BIN") or shutil.which("node") or "node"


def child_env() -> dict:
    env = dict(os.environ)
    env.setdefault("PYTHONIOENCODING", "utf-8")
    if not env.get("CHROME_PATH"):
        try:
            from support import find_chrome
            found = find_chrome()
            if found:
                env["CHROME_PATH"] = found
        except Exception:
            pass
    return env


def run_step(title: str, cmd: list[str], cwd: Path = ROOT) -> tuple[bool, str]:
    print(f"\n== {title} ==", flush=True)
    print("$ " + " ".join(cmd), flush=True)
    started = time.monotonic()
    try:
        proc = subprocess.run(cmd, cwd=str(cwd), env=child_env(), capture_output=True)
        out = (proc.stdout or b"").decode("utf-8", errors="replace")
        err = (proc.stderr or b"").decode("utf-8", errors="replace")
    except OSError as exc:
        print(f"could not start: {exc}")
        return False, ""
    elapsed = time.monotonic() - started
    if out:
        print(out.rstrip())
    if err:
        print(err.rstrip(), file=sys.stderr)
    ok = proc.returncode == 0
    print(f"[{'PASS' if ok else 'FAIL'}] {title} ({elapsed:.1f}s, exit {proc.returncode})", flush=True)
    return ok, out + err


def flatten(suite):
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            yield from flatten(item)
        else:
            yield item


def load_suite(pattern: str | None) -> unittest.TestSuite:
    loader = unittest.TestLoader()
    discovered = loader.discover(str(HERE), pattern="test_*.py", top_level_dir=str(HERE))
    if not pattern:
        return discovered
    filtered = unittest.TestSuite()
    for test in flatten(discovered):
        if pattern.lower() in test.id().lower():
            filtered.addTest(test)
    return filtered


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="streamer-mode test suite")
    parser.add_argument("--list", action="store_true", help="list collected Python tests and exit")
    parser.add_argument("-k", dest="pattern", default=None, help="only run Python tests whose id contains this text")
    parser.add_argument("--skip-host", action="store_true", help="skip the Node host protocol phase")
    parser.add_argument("--skip-smoke", action="store_true", help="skip tests/desktop.py")
    parser.add_argument("--skip-syntax", action="store_true", help="skip node --check")
    args = parser.parse_args(argv)

    if args.list:
        for test in flatten(load_suite(args.pattern)):
            print(test.id())
        return 0

    print("streamer-mode test suite")
    print(f"root:   {ROOT}")
    print(f"python: {sys.version.split()[0]}  ({sys.executable})")
    print(f"node:   {node_binary()}")
    print(f"chrome: {child_env().get('CHROME_PATH', '(Playwright default Chromium)')}")

    results: list[tuple[str, bool]] = []

    if not args.skip_syntax:
        ok, _ = run_step("syntax: node --check", [node_binary(), "--check", str(ROOT / "client.js")])
        results.append(("node --check client.js", ok))
        ok, _ = run_step("syntax: node --check index.js", [node_binary(), "--check", str(ROOT / "index.js")])
        results.append(("node --check index.js", ok))

    suite = load_suite(args.pattern)
    count = suite.countTestCases()
    print(f"\n== Python browser suite ({count} tests) ==", flush=True)
    started = time.monotonic()
    runner = unittest.TextTestRunner(verbosity=2, stream=sys.stdout)
    outcome = runner.run(suite)
    ok = outcome.wasSuccessful() and outcome.testsRun > 0
    print(f"[{'PASS' if ok else 'FAIL'}] Python browser suite ({outcome.testsRun} run, "
          f"{len(outcome.failures)} failures, {len(outcome.errors)} errors, {time.monotonic() - started:.1f}s)", flush=True)
    results.append((f"Python browser suite ({outcome.testsRun} tests)", ok))

    if not args.skip_host:
        ok, _ = run_step("host protocol: node --test", [node_binary(), "--test", str(HERE / "test_host_protocol.mjs")])
        results.append(("Node host protocol", ok))

    if not args.skip_smoke:
        ok, _ = run_step("legacy smoke: tests/desktop.py", [sys.executable, str(HERE / "desktop.py")])
        results.append(("tests/desktop.py smoke", ok))

    print("\n== summary ==")
    for name, ok in results:
        print(f"[{'PASS' if ok else 'FAIL'}] {name}")
    failed = [name for name, ok in results if not ok]
    if failed:
        print(f"FAILED: {len(failed)} phase(s): {', '.join(failed)}")
        return 1
    print(f"ALL PASS ({len(results)} phases)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
