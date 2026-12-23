"""Offline checks for the read-only container management panel (Issue #501)."""

from __future__ import annotations

import importlib.util
import io
import re
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

MANAGEMENT_DIR = Path(__file__).resolve().parents[2] / "management"
COMPOSE = MANAGEMENT_DIR / "docker-compose.management.yml"
PROXY_TEMPLATE = MANAGEMENT_DIR / "socket-proxy.haproxy.cfg.template"
BOOTSTRAP = MANAGEMENT_DIR / "bootstrap_dockhand.py"

_spec = importlib.util.spec_from_file_location("bootstrap_dockhand", BOOTSTRAP)
bootstrap_dockhand = importlib.util.module_from_spec(_spec)
assert _spec.loader is not None
_spec.loader.exec_module(bootstrap_dockhand)


class ComposeContractTests(unittest.TestCase):
    def setUp(self) -> None:
        self.text = COMPOSE.read_text(encoding="utf-8")

    def test_images_are_pinned_by_digest(self) -> None:
        images = re.findall(r"^\s+image:\s*(\S+)", self.text, re.MULTILINE)
        self.assertEqual(len(images), 2)
        for image in images:
            self.assertRegex(image, r"@sha256:[0-9a-f]{64}$")

    def test_panel_is_published_on_loopback_only(self) -> None:
        published = re.findall(r'^\s+- "([^"]*:\d+:\d+)"', self.text, re.MULTILINE)
        self.assertEqual(published, ["127.0.0.1:3900:3000"])

    def test_docker_socket_is_mounted_only_in_the_proxy_and_read_only(self) -> None:
        mounts = re.findall(r"^\s+- (/var/run/docker\.sock:\S+)", self.text, re.MULTILINE)
        self.assertEqual(mounts, ["/var/run/docker.sock:/var/run/docker.sock:ro"])
        dockhand_block = self.text.split("\n  dockhand:\n", 1)[1]
        self.assertNotIn("docker.sock", dockhand_block)
        self.assertIn("DOCKER_HOST: tcp://docker-socket-proxy:2375", dockhand_block)

    def test_proxy_denies_writes_and_process_access(self) -> None:
        for flag in ("POST", "EXEC", "SECRETS", "BUILD", "SYSTEM", "ALLOW_RESTARTS", "ALLOW_STOP"):
            self.assertRegex(self.text, rf'\n\s+{flag}: "0"\n', flag)

    def test_proxy_network_is_internal(self) -> None:
        self.assertRegex(self.text, r"management-internal:\n\s+internal: true")

    def test_inspect_is_denied_by_default(self) -> None:
        self.assertIn('DENY_INSPECT: "${CAV_MGMT_DENY_INSPECT:-1}"', self.text)

    def test_template_is_mounted_read_only(self) -> None:
        self.assertIn(
            "./socket-proxy.haproxy.cfg.template:/usr/local/etc/haproxy/haproxy.cfg.template:ro",
            self.text,
        )


class ProxyTemplateTests(unittest.TestCase):
    def setUp(self) -> None:
        self.lines = PROXY_TEMPLATE.read_text(encoding="utf-8").splitlines()

    def _first_index(self, predicate) -> int:
        return next(i for i, line in enumerate(self.lines) if predicate(line))

    def test_file_copy_and_process_denies_come_before_any_allow(self) -> None:
        first_allow = self._first_index(lambda line: line.strip().startswith("http-request allow"))
        required = [
            "path,url_dec -m sub /..",
            "/(archive|export|attach|exec|resize)(/|$)",
            "/images/(.+/)?get(/|$)",
            "/containers/[^/]+/json(/|$) } { env(DENY_INSPECT) -m bool }",
        ]
        for fragment in required:
            index = self._first_index(lambda line, f=fragment: f in line and "deny" in line)
            self.assertLess(index, first_allow, fragment)

    def test_non_get_methods_are_denied_unless_post_is_enabled(self) -> None:
        self.assertTrue(
            any("http-request deny unless METH_GET || { env(POST) -m bool }" in line for line in self.lines)
        )

    def test_default_is_deny(self) -> None:
        rules = [line.strip() for line in self.lines if line.strip().startswith("http-request")]
        self.assertEqual(rules[-1], "http-request deny")

    def test_denied_paths_match_known_bypass_shapes(self) -> None:
        deny = re.compile(r"/(archive|export|attach|exec|resize)(/|$)", re.IGNORECASE)
        for path in (
            "/containers/abc/archive",
            "/v1.47/containers/abc/archive",
            "/CONTAINERS/abc/ARCHIVE",
            "/containers/abc/export",
            "/containers/abc/attach/ws",
            "/exec/abc/json",
        ):
            self.assertTrue(deny.search(path), path)
        for path in ("/containers/json", "/containers/abc/logs", "/containers/abc/stats"):
            self.assertIsNone(deny.search(path), path)


class BootstrapValidationTests(unittest.TestCase):
    def test_accepts_only_loopback_http(self) -> None:
        self.assertEqual(
            bootstrap_dockhand.validate_base_url("http://127.0.0.1:3900"), "http://127.0.0.1:3900"
        )
        for url in (
            "https://127.0.0.1:3900",
            "http://10.0.0.5:3900",
            "http://dat.example.org",
            "http://127.0.0.1:3900/api",
        ):
            with self.assertRaises(bootstrap_dockhand.BootstrapError, msg=url):
                bootstrap_dockhand.validate_base_url(url)

    def test_username_and_password_rules(self) -> None:
        self.assertEqual(bootstrap_dockhand.validate_username("operador.hml"), "operador.hml")
        for name in ("Root", "a", "x" * 40, "op erador", "-op"):
            with self.assertRaises(bootstrap_dockhand.BootstrapError, msg=name):
                bootstrap_dockhand.validate_username(name)
        with self.assertRaises(bootstrap_dockhand.BootstrapError):
            bootstrap_dockhand.validate_password("curta")
        with self.assertRaises(bootstrap_dockhand.BootstrapError):
            bootstrap_dockhand.validate_password(" " + "x" * 20)

    def test_refuses_to_touch_a_panel_with_auth_enabled(self) -> None:
        class FakeClient:
            base_url = "http://127.0.0.1:3900"
            timeout = 1.0
            calls: list[tuple[str, str]] = []

            def call(self, method, path, body=None):
                self.calls.append((method, path))
                return 200, {"authEnabled": True}

        client = FakeClient()
        with self.assertRaises(bootstrap_dockhand.BootstrapError):
            bootstrap_dockhand.bootstrap(client, "operador.hml", "x" * 20)
        self.assertEqual(client.calls, [("GET", "/api/auth/session")])

    def test_password_never_reaches_output(self) -> None:
        secret = "SENTINELA-FICTICIA-" + "z" * 10
        stderr, stdout = io.StringIO(), io.StringIO()
        original_stdin = sys.stdin
        sys.stdin = io.StringIO(secret + "\r\n")  # CRLF from a Windows workstation
        try:
            with redirect_stderr(stderr), redirect_stdout(stdout):
                # Port 1 on loopback refuses the connection after the password is read.
                code = bootstrap_dockhand.main(["--base-url", "http://127.0.0.1:1", "--username", "op.hml"])
        finally:
            sys.stdin = original_stdin
        self.assertEqual(code, 1)
        self.assertIn("indisponível", stderr.getvalue())
        self.assertNotIn(secret, stderr.getvalue() + stdout.getvalue())


if __name__ == "__main__":
    unittest.main()
