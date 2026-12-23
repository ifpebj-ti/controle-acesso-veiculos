import hashlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import download_protected_backup as recovery


@unittest.skipUnless(os.name == "posix", "POSIX filesystem controls are required")
class ProtectedDownloadTests(unittest.TestCase):
    prefix = "postgresql/2026/12/12/0123456789abcdef0123456789abcdef"
    filename = "controle-acesso-fixture.dump"
    archive = b"PGDMP fictional archive"

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.parent = Path(temp.name)
        self.destination = self.parent / "restore"
        self.manifest = {
            "formatVersion": 1, "algorithm": "SHA-256", "backupFile": self.filename,
            "createdAtUtc": "2026-12-12T16:00:00Z", "sizeBytes": len(self.archive),
            "sha256": hashlib.sha256(self.archive).hexdigest(),
        }
        self.commands = []

    def fake_command(self, args, message, timeout):
        self.commands.append(args)
        if args[0] == "oci":
            self.assertEqual(args[args.index("--auth") + 1], "security_token")
            self.assertEqual(args[args.index("--profile") + 1], "recovery-operator")
            path = Path(args[-1])
            self.assertEqual(args[args.index("--name") + 1], self.prefix + "/" + path.name)
            if path.name.endswith(".json"):
                path.write_text(json.dumps(self.manifest), encoding="utf-8")
            else:
                path.write_bytes(self.archive)

    def download(self):
        recovery.download("private-bucket", "recovery-operator", self.prefix,
                          self.filename, self.destination)

    def test_download_verifies_archive_and_protects_files(self):
        with patch.object(recovery, "checked_command", self.fake_command):
            self.download()
        self.assertEqual(len(self.commands), 3)
        self.assertEqual(self.commands[-1][:2], ["pg_restore", "--list"])
        self.assertEqual(self.destination.stat().st_mode & 0o777, 0o700)
        self.assertEqual((self.destination / self.filename).stat().st_mode & 0o777, 0o600)

    def test_wrong_hash_or_size_leaves_no_copy(self):
        for field, value in [("sha256", "a" * 64), ("sizeBytes", 1)]:
            with self.subTest(field=field):
                original = self.manifest[field]
                self.manifest[field] = value
                with patch.object(recovery, "checked_command", self.fake_command):
                    with self.assertRaises(recovery.RecoveryError):
                        self.download()
                self.assertFalse(self.destination.exists())
                self.manifest[field] = original

    def test_wrong_manifest_name_rejects_before_download(self):
        self.manifest["backupFile"] = "other.dump"
        with patch.object(recovery, "checked_command", self.fake_command):
            with self.assertRaises(recovery.RecoveryError):
                self.download()
        self.assertEqual(len(self.commands), 1)
        self.assertFalse(self.destination.exists())

    def test_partial_download_and_archive_failure_remove_staging(self):
        for failure in ("oci", "pg_restore"):
            def interrupted(args, message, timeout):
                self.fake_command(args, message, timeout)
                if (failure == "oci" and args[-1].endswith(".dump")
                        and args[0] == failure) or args[0] == failure == "pg_restore":
                    raise recovery.RecoveryError(message)
            with self.subTest(failure=failure):
                with patch.object(recovery, "checked_command", interrupted):
                    with self.assertRaises(recovery.RecoveryError):
                        self.download()
                self.assertFalse(self.destination.exists())

    def test_existing_directory_and_unsafe_selections_are_rejected(self):
        self.destination.mkdir()
        with patch.object(recovery, "checked_command") as command:
            with self.assertRaises(FileExistsError):
                self.download()
            command.assert_not_called()
        for value in ("../file.dump", "/etc/file.dump", ".dump"):
            with self.assertRaises(recovery.RecoveryError):
                recovery.validate_selection(self.prefix, value)
