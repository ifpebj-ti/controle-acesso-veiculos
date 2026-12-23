#!/usr/bin/env python3
"""Close the first-run window of the read-only Dockhand panel (Issue #501).

Dockhand starts with authentication disabled. This script runs on the VM right
after ``docker compose up`` and, through the loopback listener only:

1. creates the first individual administrator from a password read on stdin;
2. enables local authentication with a one-hour session;
3. signs in and registers the Docker environment behind the socket proxy;
4. confirms that an anonymous request is rejected.

It never prints, logs or passes the password as an argument. It refuses to run
when authentication is already enabled, so it cannot reset an operated panel.
"""

from __future__ import annotations

import argparse
import http.cookiejar
import json
import re
import sys
import urllib.error
import urllib.request
from urllib.parse import urlsplit

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}
USERNAME_PATTERN = re.compile(r"^[a-z][a-z0-9._-]{2,31}$")
ENVIRONMENT = {
    "name": "cav-hml",
    "connectionType": "direct",
    "host": "docker-socket-proxy",
    "port": 2375,
    "protocol": "http",
}
SESSION_TIMEOUT_SECONDS = 3600
MIN_PASSWORD_LENGTH = 16


class BootstrapError(RuntimeError):
    """A sanitized failure that is safe to print."""


def validate_base_url(base_url: str) -> str:
    parts = urlsplit(base_url)
    if parts.scheme != "http" or parts.hostname not in LOOPBACK_HOSTS:
        raise BootstrapError("A URL do painel precisa ser http em loopback.")
    if parts.path not in ("", "/") or parts.query or parts.fragment:
        raise BootstrapError("Informe somente esquema, host e porta do painel.")
    return f"{parts.scheme}://{parts.netloc}"


def validate_username(username: str) -> str:
    if not USERNAME_PATTERN.fullmatch(username):
        raise BootstrapError("Nome de usuário inválido para a identidade individual.")
    return username


def validate_password(password: str) -> str:
    if len(password) < MIN_PASSWORD_LENGTH or password.strip() != password:
        raise BootstrapError(
            f"A senha precisa ter ao menos {MIN_PASSWORD_LENGTH} caracteres, sem espaços nas pontas."
        )
    return password


class PanelClient:
    def __init__(self, base_url: str, timeout: float = 10.0) -> None:
        self.base_url = base_url
        self.timeout = timeout
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )

    def call(self, method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
        data = None if body is None else json.dumps(body).encode("utf-8")
        request = urllib.request.Request(
            self.base_url + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json", "Origin": self.base_url},
        )
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                return response.status, _decode(response.read())
        except urllib.error.HTTPError as error:
            return error.code, _decode(error.read())
        except urllib.error.URLError as error:
            raise BootstrapError("Painel indisponível no loopback.") from error


def _decode(raw: bytes) -> dict:
    try:
        value = json.loads(raw.decode("utf-8") or "{}")
    except (UnicodeDecodeError, json.JSONDecodeError):
        return {}
    return value if isinstance(value, (dict, list)) else {}


def bootstrap(client: PanelClient, username: str, password: str) -> list[str]:
    steps: list[str] = []

    status, session = client.call("GET", "/api/auth/session")
    if status != 200 or not isinstance(session, dict):
        raise BootstrapError("Não foi possível ler o estado de autenticação.")
    if session.get("authEnabled"):
        raise BootstrapError("A autenticação já está ativa; o bootstrap não altera painel em operação.")

    status, _ = client.call(
        "POST",
        "/api/users",
        {"username": username, "password": password, "displayName": username},
    )
    if status not in (200, 201):
        raise BootstrapError(f"Criação do administrador recusada (HTTP {status}).")
    steps.append("administrador individual criado")

    status, settings = client.call(
        "PUT",
        "/api/auth/settings",
        {"authEnabled": True, "sessionTimeout": SESSION_TIMEOUT_SECONDS},
    )
    if status != 200 or not settings.get("authEnabled"):
        raise BootstrapError(f"Ativação da autenticação recusada (HTTP {status}).")
    steps.append("autenticação local ativada com sessão de 1 h")

    status, _ = client.call("POST", "/api/auth/login", {"username": username, "password": password})
    if status != 200:
        raise BootstrapError(f"Login do administrador recusado (HTTP {status}).")

    status, _ = client.call("POST", "/api/environments", ENVIRONMENT)
    if status not in (200, 201):
        raise BootstrapError(f"Registro do ambiente recusado (HTTP {status}).")
    steps.append("ambiente cav-hml registrado via socket proxy")

    anonymous = PanelClient(client.base_url, client.timeout)
    status, _ = anonymous.call("GET", "/api/environments")
    if status != 401:
        raise BootstrapError(f"Acesso anônimo não foi rejeitado (HTTP {status}).")
    steps.append("acesso anônimo rejeitado com HTTP 401")
    return steps


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base-url", default="http://127.0.0.1:3900")
    parser.add_argument("--username", required=True)
    args = parser.parse_args(argv)

    try:
        base_url = validate_base_url(args.base_url)
        username = validate_username(args.username)
        password = validate_password(sys.stdin.readline().rstrip("\r\n"))
        for step in bootstrap(PanelClient(base_url), username, password):
            print(f"ok: {step}")
    except BootstrapError as error:
        print(f"erro: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
