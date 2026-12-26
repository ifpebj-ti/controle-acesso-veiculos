"""List the worktrees that can go away and, with --apply, remove only those."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import subprocess
import time

GENERATED = {"bin", "obj", "node_modules", "dist", "coverage", "TestResults",
             "__pycache__", ".pytest_cache", ".terraform"}
REPARSE_POINT = 0x400
RECENT_SECONDS = 24 * 60 * 60


def git(folder, *arguments):
    return subprocess.run(["git", "-C", str(folder), *arguments], check=True,
                          capture_output=True, text=True, encoding="utf-8").stdout


def parse_worktrees(porcelain):
    """Return [(path, locked)] without the main worktree, which Git lists first."""
    entries = []
    for block in porcelain.strip().split("\n\n"):
        lines = block.splitlines()
        path = lines[0].removeprefix("worktree ")
        entries.append((path, any(line.split(" ")[0] == "locked" for line in lines)))
    return entries[1:]


def reasons(status, unpushed, locked, recent=False):
    """Explain why a worktree must stay. An empty list means it can be removed."""
    found = ["bloqueada"] if locked else []
    lines = status.splitlines()
    if any(not line.startswith("!!") for line in lines):
        found.append("alteração local")
    kept = [line[3:] for line in lines if line.startswith("!!")
            and line[3:].strip('"').rstrip("/").split("/")[-1] not in GENERATED]
    if kept:
        found.append("arquivo ignorado: " + ", ".join(kept[:3]))
    if unpushed:
        found.append(f"{unpushed} commit(s) sem push")
    if recent:
        found.append("criada há menos de 24 horas")
    return found


def inspect(entry):
    path, locked = entry
    if not Path(path).is_dir():
        return path, ["pasta ausente, use git worktree prune"]
    status = git(path, "status", "--porcelain", "--ignored")
    unpushed = int(git(path, "rev-list", "--count", "HEAD", "--not", "--remotes"))
    # Git writes this file once, when it creates the worktree.
    recent = time.time() - Path(path, ".git").stat().st_mtime < RECENT_SECONDS
    return path, reasons(status, unpushed, locked, recent)


def unlink_junctions(path):
    """Drop linked node_modules first, so removal never follows them elsewhere."""
    for folder in (Path(path, "src/frontend/node_modules"), Path(path, "node_modules")):
        if folder.is_symlink():
            folder.unlink()
        elif folder.exists() and getattr(os.lstat(folder), "st_file_attributes", 0) & REPARSE_POINT:
            os.rmdir(folder)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Remove the listed worktrees.")
    arguments = parser.parse_args()
    current = Path(git(".", "rev-parse", "--show-toplevel").strip()).resolve()
    entries = parse_worktrees(git(".", "worktree", "list", "--porcelain"))
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(inspect, entries))
    for path, why in results:
        if Path(path).resolve() == current:
            why = [*why, "worktree atual"]
        if why:
            print(f"manter   {path}: {'; '.join(why)}")
            continue
        print(f"remover  {path}", flush=True)
        if arguments.apply:
            unlink_junctions(path)
            # --force only covers generated ignored files: the rest was checked above.
            git(".", "-c", "core.longpaths=true", "worktree", "remove", "--force", path)


if __name__ == "__main__":
    main()
