"""Structural CI guard: read-only workflow, no publish path, tests are not published."""
from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "ci.yml"
TESTS = Path(__file__).resolve().parent


class CiContract(unittest.TestCase):
    def workflow_text(self):
        self.assertTrue(WORKFLOW.is_file(), "missing .github/workflows/ci.yml")
        return WORKFLOW.read_text(encoding="utf-8")

    def test_workflow_permissions_are_read_only(self):
        text = self.workflow_text()
        self.assertIn("permissions:", text)
        self.assertRegex(text, r"contents:\s*read")
        self.assertNotRegex(text, r":\s*write\b", "the workflow must not request any write permission")
        self.assertNotIn("write-all", text)
        scopes = re.findall(r"^\s+([a-z-]+):\s*(read|write)\s*$", text, re.MULTILINE)
        self.assertTrue(scopes, "expected explicit permission scopes")
        self.assertTrue(all(access == "read" for _, access in scopes), scopes)

    def test_workflow_has_no_publish_or_upload_path(self):
        # comments explain the read-only intent; scan only the effective YAML lines
        text = " ".join(
            line for line in self.workflow_text().splitlines() if not line.lstrip().startswith("#")
        ).lower()
        for needle in ["npm publish", "gh release", "action-gh-release", "create-release",
                       "upload-artifact", "pull_request_target", "id-token", "registry-url"]:
            self.assertNotIn(needle, text, f"forbidden CI feature: {needle}")
        self.assertNotIn("secrets.", text, "CI must not depend on repository secrets")

    def test_workflow_runs_the_documented_entry_point(self):
        text = self.workflow_text()
        self.assertIn("python tests/run_all.py", text)
        self.assertIn("pull_request", text)
        self.assertIn("windows-latest", text)
        self.assertIn("actions/checkout", text)
        self.assertIn("persist-credentials: false", text)
        self.assertIn("playwright", text.lower())

    def test_package_is_the_2_5_rc_and_does_not_publish_tests(self):
        pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        self.assertEqual(pkg["version"], "2.5.0-rc.1")
        files = pkg.get("files", [])
        self.assertFalse(any(str(f).startswith(("tests", ".github")) for f in files), files)
        self.assertNotIn("publishConfig", pkg)
        for shipping in ["client.js", "index.js", "viewer.html", "Viewer.exe"]:
            self.assertIn(shipping, files)

    def test_suite_files_are_present(self):
        for name in [
            "run_all.py", "support.py", "fixtures.py", "desktop.py",
            "test_desktop_compat.py", "test_client_v25.py", "test_viewer_v25.py",
            "test_host_protocol.mjs", "host_harness.mjs", "fake_viewer.mjs",
            "requirements.txt", "README.md",
        ]:
            self.assertTrue((TESTS / name).is_file(), "missing " + name)


if __name__ == "__main__":
    unittest.main(verbosity=2)
