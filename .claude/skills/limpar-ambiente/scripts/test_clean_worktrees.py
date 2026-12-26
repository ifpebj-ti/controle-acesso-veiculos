import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

from clean_worktrees import parse_worktrees, reasons

SCRIPT = Path(__file__).with_name("clean_worktrees.py")


class ReasonsTest(unittest.TestCase):
    def test_generated_files_do_not_keep_a_worktree(self):
        self.assertEqual(reasons("!! src/frontend/node_modules/\n!! a/bin/\n", 0, False), [])

    def test_local_work_keeps_a_worktree(self):
        self.assertEqual(reasons(" M a.cs\n", 0, False), ["alteração local"])
        self.assertEqual(reasons("?? new.cs\n", 0, False), ["alteração local"])
        self.assertEqual(reasons("", 2, False), ["2 commit(s) sem push"])
        self.assertEqual(reasons("", 0, True), ["bloqueada"])
        self.assertEqual(reasons("", 0, False, True), ["criada há menos de 24 horas"])
        self.assertIn(".env", reasons("!! infrastructure/docker/.env\n", 0, False)[0])

    def test_main_worktree_is_never_listed(self):
        text = "worktree /main\nHEAD a\n\nworktree /b\nHEAD a\nlocked by me\n"
        self.assertEqual(parse_worktrees(text), [("/b", True)])


class RemovalTest(unittest.TestCase):
    def test_removes_only_the_published_worktree(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            repo = root / "repo"

            def git(where, *arguments):
                subprocess.run(["git", "-C", str(where), "-c", "user.name=t", "-c",
                                "user.email=t@example.invalid", *arguments],
                               check=True, capture_output=True)

            subprocess.run(["git", "init", "-q", "--bare", str(root / "remote")], check=True)
            subprocess.run(["git", "init", "-q", str(repo)], check=True)
            (repo / ".gitignore").write_text("node_modules\n")
            git(repo, "add", ".gitignore")
            git(repo, "commit", "-qm", "base")
            git(repo, "remote", "add", "origin", str(root / "remote"))
            git(repo, "push", "-q", "origin", "HEAD:main")
            git(repo, "fetch", "-q", "origin")
            for name in ("done", "dirty", "ahead", "fresh"):
                git(repo, "worktree", "add", "-q", "-b", name, str(root / name))
                if name != "fresh":
                    two_days_ago = time.time() - 2 * 24 * 60 * 60
                    os.utime(root / name / ".git", (two_days_ago, two_days_ago))
            (root / "dirty" / "note.txt").write_text("keep")
            git(root / "ahead", "commit", "-q", "--allow-empty", "-m", "local")
            shared = root / "shared"
            shared.mkdir()
            (shared / "package.txt").write_text("keep")
            link = root / "done" / "node_modules"
            if os.name == "nt":
                subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(shared)],
                               check=True, capture_output=True)
            else:
                link.symlink_to(shared, target_is_directory=True)

            for arguments, expected in (([], True), (["--apply"], False)):
                subprocess.run([sys.executable, str(SCRIPT), *arguments], cwd=repo, check=True,
                               capture_output=True, env={**os.environ, "PYTHONIOENCODING": "utf-8"})
                self.assertEqual((root / "done").exists(), expected)
            self.assertTrue((root / "dirty" / "note.txt").exists())
            self.assertTrue((root / "ahead").exists())
            self.assertTrue((root / "fresh").exists())
            self.assertTrue((shared / "package.txt").exists())


if __name__ == "__main__":
    unittest.main()
