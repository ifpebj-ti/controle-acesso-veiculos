"""Run the local checks that match the files changed against a base reference."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

BACKEND = "src/backend"
SOLUTION = f"{BACKEND}/ControleAcessoVeiculos.slnx"
INTEGRATION = f"{BACKEND}/ControleAcessoVeiculos.IntegrationTests"
# Each shard starts its own disposable PostgreSQL. The last one is the complement.
SHARDS = {
    "accounts": ("Authentication", "GoogleOidc", "Homologation", "Credential",
                 "UserAccount", "RateLimiting", "AuthenticatedPassword"),
    "operation": ("AccessEntryCandidate", "CampusDriver", "Event", "VehicleAccess",
                  "Institutional", "OperationalSummary", "AccessCorrection"),
}


def shard_filters():
    filters = {name: "|".join(f"FullyQualifiedName~{term}" for term in terms)
               for name, terms in SHARDS.items()}
    known = [term for terms in SHARDS.values() for term in terms]
    filters["other"] = "&".join(f"FullyQualifiedName!~{term}" for term in known)
    return filters


def areas(paths):
    found = set()
    for path in paths:
        if path.startswith("src/frontend/"):
            found.add("frontend")
        if path.startswith(f"{BACKEND}/") or path in ("global.json", ".editorconfig"):
            found.add("backend")
        if path.startswith("infrastructure/ci/"):
            found.add("ci")
        if path.startswith(".claude/"):
            found.add("claude")
    return found


def plan(selected):
    """Return (sequential setup, parallel tasks). A task is a list of commands."""
    npm = shutil.which("npm") or "npm"
    setup, tasks = {}, {}
    if "frontend" in selected:
        web = "src/frontend"
        tasks["frontend lint"] = [(web, [npm, "run", "lint"])]
        tasks["frontend build"] = [(web, [npm, "run", "build"])]
        tasks["frontend tests"] = [
            (web, [npm, "run", "test:coverage"]),
            (".", [sys.executable, "infrastructure/ci/assert_frontend_critical_coverage.py",
                   f"{web}/coverage/coverage-summary.json"]),
        ]
    if "backend" in selected:
        setup["backend build"] = [(".", ["dotnet", "build", SOLUTION, "-c", "Release"])]
        tasks["backend format"] = [
            (".", ["dotnet", "format", SOLUTION, "--verify-no-changes", "--no-restore"])]
        for project in ("Domain", "Application"):
            tasks[f"backend {project.lower()}"] = [(".", [
                "dotnet", "test", f"{BACKEND}/ControleAcessoVeiculos.{project}.Tests",
                "--no-build", "-c", "Release"])]
        for name, expression in shard_filters().items():
            tasks[f"backend integration {name}"] = [(".", [
                "dotnet", "test", INTEGRATION, "--no-build", "-c", "Release",
                "--filter", expression])]
    if "ci" in selected:
        tasks["ci helpers"] = [(".", [sys.executable, "-m", "unittest", "discover",
                                      "-s", "infrastructure/ci/tests"])]
    if "claude" in selected:
        tasks["claude scripts"] = [(".", [sys.executable, "-m", "unittest", "discover",
                                          "-s", ".claude/skills/validar-mudanca/scripts"])]
    return setup, tasks


def phases(tasks):
    """Keep the stacks apart: CPU contention makes the UI tests exceed their timeout."""
    backend = [name for name in tasks if name.startswith("backend")]
    others = [name for name in tasks if name not in backend]
    return [phase for phase in (others, backend) if phase]


def git(root, *arguments):
    return subprocess.run(["git", "-C", str(root), *arguments], check=True,
                          capture_output=True, text=True, encoding="utf-8").stdout


def run(root, logs, name, commands):
    started = time.monotonic()
    log = logs / f"{name.replace(' ', '-')}.log"
    code = 0
    with log.open("wb") as stream:
        for folder, command in commands:
            try:
                code = subprocess.run(command, cwd=root / folder, stdout=stream,
                                      stderr=subprocess.STDOUT).returncode
            except FileNotFoundError as error:
                stream.write(str(error).encode())
                code = 127
            if code:
                break
    status = "ok" if code == 0 else "FAILED"
    print(f"{status:7}{name} ({time.monotonic() - started:.0f}s)", flush=True)
    return code == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="origin/main")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--list", action="store_true", help="show the plan only")
    options = parser.parse_args()
    root = Path(git(Path.cwd(), "rev-parse", "--show-toplevel").strip())
    changed = set(git(root, "diff", "--name-only", f"{options.base}...HEAD").split("\n"))
    changed |= set(git(root, "diff", "--name-only", "HEAD").split("\n"))
    changed |= set(git(root, "ls-files", "--others", "--exclude-standard").split("\n"))
    selected = {"frontend", "backend", "ci", "claude"} if options.all else areas(changed)
    setup, tasks = plan(selected)
    tasks["diff whitespace"] = [(".", ["git", "diff", "--check", options.base])]
    if options.list:
        print("\n".join([*setup, *tasks]))
        return 0
    logs = Path(tempfile.mkdtemp(prefix="cav-validate-"))
    print(f"Logs: {logs}")
    if not all([run(root, logs, *item) for item in setup.items()]):
        return 1
    results = []
    for phase in phases(tasks):
        with ThreadPoolExecutor(max_workers=8) as pool:
            results += pool.map(lambda name: run(root, logs, name, tasks[name]), phase)
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
