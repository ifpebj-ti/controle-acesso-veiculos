"""Offline tests for the WAL spool uploader (Issue #312). No cloud or Docker access."""

from __future__ import annotations

import hashlib
import importlib.util
import io
import os
import struct
import sys
import tempfile
import time
import unittest
import unittest.mock
from contextlib import redirect_stderr
from pathlib import Path

SUBJECT = Path(__file__).resolve().parents[1] / "wal_archive.py"
_spec = importlib.util.spec_from_file_location("wal_archive", SUBJECT)
wal = importlib.util.module_from_spec(_spec)
assert _spec.loader is not None
sys.modules[_spec.name] = wal
_spec.loader.exec_module(wal)

SEG1 = "000000010000000000000001"
SEG2 = "000000010000000000000002"
SEG3 = "000000010000000000000003"


SEGMENT_SIZE = 16 * 1024 * 1024


def wal_bytes(name: str, magic: int = 0xD113, timeline: int | None = None, address: int | None = None,
              size: int = SEGMENT_SIZE) -> bytes:
    """Build a sparse fictitious WAL segment whose long page header matches its name."""
    tli = int(name[:8], 16) if timeline is None else timeline
    segno = int(name[8:16], 16) * (0x100000000 // SEGMENT_SIZE) + int(name[16:24], 16)
    page = segno * SEGMENT_SIZE if address is None else address
    header = struct.pack("<HHIQI4xQII", magic, 0x0002, tli, page, 0, 7, SEGMENT_SIZE, 8192)
    return header + bytes(size - len(header))


class FakeOci:
    """In-memory bucket that honours --no-overwrite and stores sha256 metadata."""

    def __init__(self, fail_put_on: set[str] | None = None, corrupt_head_on: set[str] | None = None) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.fail_put_on = fail_put_on or set()
        self.corrupt_head_on = corrupt_head_on or set()
        self.metrics: list[list[dict]] = []
        self.puts: list[str] = []

    def put(self, name: str, path: Path, sha256: str) -> None:
        self.puts.append(name)
        if name in self.fail_put_on:
            raise wal.WalArchiveError("Chamada OCI falhou (os object put, código 1).")
        if name in self.objects:
            raise wal.ObjectAlreadyExists("Objeto já existe no bucket.")
        self.objects[name] = (path.read_bytes(), sha256)

    def head(self, name: str) -> dict:
        data, sha = self.objects[name]
        if name in self.corrupt_head_on:
            sha = "0" * 64
        return {"content-length": str(len(data)), "opc-meta-sha256": sha}

    def post_metrics(self, payload: list[dict]) -> None:
        self.metrics.append(payload)


class SpoolTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.spool = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def write(self, name: str, content: bytes | None = None) -> Path:
        if content is None:
            content = wal_bytes(name) if wal.SEGMENT.fullmatch(name) else b"conteudo-ficticio"
        path = self.spool / name
        path.write_bytes(content)
        return path


class ObjectNamingTests(unittest.TestCase):
    def test_prefixes_per_timeline_and_base_backup(self) -> None:
        self.assertEqual(wal.object_name_for(SEG1), f"wal/00000001/{SEG1}")
        self.assertEqual(wal.object_name_for("00000002.history"), "wal/00000002/00000002.history")
        self.assertEqual(
            wal.object_name_for(f"{SEG1}.00000028.backup"), f"wal/00000001/{SEG1}.00000028.backup"
        )
        self.assertEqual(wal.object_name_for("base-20261214T120000Z.tar"), "basebackup/base-20261214T120000Z.tar")

    def test_rejects_unexpected_names(self) -> None:
        for name in ("../etc/passwd", "000000010000000000000001.partial", "base.tar", "segment"):
            with self.assertRaises(wal.WalArchiveError, msg=name):
                wal.object_name_for(name)


class ShipSpoolTests(SpoolTestCase):
    def test_uploads_in_order_and_deletes_only_after_verification(self) -> None:
        for name in (SEG2, SEG1, "00000002.history"):
            self.write(name, wal_bytes(name) if name != "00000002.history" else b"1\t0/3000000\tno recovery target\n")
        client = FakeOci()
        result = wal.ship_spool(self.spool, client)
        self.assertEqual(result.uploaded, 3)
        self.assertEqual(result.failures, 0)
        self.assertEqual(client.puts, [f"wal/00000001/{SEG1}", f"wal/00000001/{SEG2}", "wal/00000002/00000002.history"])
        self.assertEqual(list(self.spool.iterdir()), [])
        data, sha = client.objects[f"wal/00000001/{SEG1}"]
        self.assertEqual(sha, hashlib.sha256(wal_bytes(SEG1)).hexdigest())

    def test_partial_copies_are_left_alone(self) -> None:
        self.write(f".{SEG1}.partial")
        result = wal.ship_spool(self.spool, FakeOci())
        self.assertEqual(result.uploaded, 0)
        self.assertTrue((self.spool / f".{SEG1}.partial").exists())

    def test_failed_upload_keeps_file_and_stops_the_round(self) -> None:
        for name in (SEG1, SEG2, SEG3):
            self.write(name)
        client = FakeOci(fail_put_on={f"wal/00000001/{SEG2}"})
        result = wal.ship_spool(self.spool, client)
        self.assertEqual((result.uploaded, result.failures), (1, 1))
        self.assertFalse((self.spool / SEG1).exists())
        self.assertTrue((self.spool / SEG2).exists())
        self.assertTrue((self.spool / SEG3).exists(), "later segments wait for the next round")

    def test_checksum_mismatch_keeps_local_copy(self) -> None:
        self.write(SEG1)
        client = FakeOci(corrupt_head_on={f"wal/00000001/{SEG1}"})
        result = wal.ship_spool(self.spool, client)
        self.assertEqual(result.failures, 1)
        self.assertTrue((self.spool / SEG1).exists())
        self.assertIn("diverge", result.messages[0])

    def test_already_uploaded_identical_object_is_confirmed_and_removed(self) -> None:
        content = wal_bytes(SEG1)
        path = self.write(SEG1, content)
        client = FakeOci()
        client.objects[f"wal/00000001/{SEG1}"] = (content, hashlib.sha256(content).hexdigest())
        result = wal.ship_spool(self.spool, client)
        self.assertEqual((result.uploaded, result.already_present, result.failures), (0, 1, 0))
        self.assertFalse(path.exists())

    def test_existing_object_with_different_content_is_never_overwritten(self) -> None:
        self.write(SEG1)
        client = FakeOci()
        client.objects[f"wal/00000001/{SEG1}"] = (b"antigo", hashlib.sha256(b"antigo").hexdigest())
        result = wal.ship_spool(self.spool, client)
        self.assertEqual(result.failures, 1)
        self.assertEqual(client.objects[f"wal/00000001/{SEG1}"][0], b"antigo")
        self.assertTrue((self.spool / SEG1).exists())

    def test_unexpected_file_is_reported_and_kept(self) -> None:
        self.write("notas.txt")
        result = wal.ship_spool(self.spool, FakeOci())
        self.assertEqual(result.failures, 1)
        self.assertTrue((self.spool / "notas.txt").exists())

    def test_base_backup_is_counted(self) -> None:
        self.write("base-20261214T120000Z.tar", b"tar")
        result = wal.ship_spool(self.spool, FakeOci())
        self.assertEqual(result.base_backups, 1)


class MetricTests(SpoolTestCase):
    def test_lag_uses_oldest_spool_file(self) -> None:
        now = time.time()
        path = self.write(SEG1)
        os.utime(path, (now - 1200, now - 1200))
        count, size, oldest = wal.spool_stats(self.spool, now)
        self.assertEqual((count, size), (1, SEGMENT_SIZE))
        archiver = {"archived": 5, "failed": 0, "last_archived": now - 60, "last_failed": 0, "oldest_ready": 0}
        self.assertAlmostEqual(wal.archive_lag_seconds(oldest, archiver, now), 1200, delta=1)

    def test_repeated_failures_before_first_success_keep_growing(self) -> None:
        # Regression: PostgreSQL bumps last_failed_time on every retry, so "now - last_failed"
        # reported ~5 s after three hours of continuous failure and the 1 h alarm never fired.
        start = 10_000.0
        for elapsed in (60.0, 3600.0, 3 * 3600.0):
            now = start + elapsed
            archiver = {"archived": 0, "failed": int(elapsed // 60), "last_archived": 0,
                        "last_failed": now - 5, "oldest_ready": start}
            self.assertEqual(wal.archive_lag_seconds(0.0, archiver, now), elapsed)
        self.assertGreater(wal.archive_lag_seconds(0.0, archiver, now), 3600)

    def test_failures_after_previous_success_measure_pending_segment(self) -> None:
        now = 100_000.0
        archiver = {"archived": 5, "failed": 3, "last_archived": now - 9000,
                    "last_failed": now - 30, "oldest_ready": now - 4000}
        self.assertEqual(wal.archive_lag_seconds(0.0, archiver, now), 4000)

    def test_recovery_clears_lag(self) -> None:
        now = 100_000.0
        archiver = {"archived": 6, "failed": 180, "last_archived": now - 10,
                    "last_failed": now - 300, "oldest_ready": 0}
        self.assertEqual(wal.archive_lag_seconds(0.0, archiver, now), 0.0)

    def test_stats_reset_does_not_hide_pending_wal(self) -> None:
        now = 100_000.0
        archiver = {"archived": 0, "failed": 0, "last_archived": 0, "last_failed": 0,
                    "oldest_ready": now - 7200}
        self.assertEqual(wal.archive_lag_seconds(0.0, archiver, now), 7200)

    def test_idle_database_has_no_lag(self) -> None:
        now = 10_000.0
        archiver = {"archived": 5, "failed": 1, "last_archived": now - 9000,
                    "last_failed": now - 9500, "oldest_ready": 0}
        self.assertEqual(wal.archive_lag_seconds(0.0, archiver, now), 0.0)

    def test_read_archiver_parses_pending_segment_age(self) -> None:
        fake = unittest.mock.Mock(stdout=b"7,2,1700000000,1700000100,1699999000\n")
        with unittest.mock.patch.object(wal, "docker", return_value=fake):
            archiver = wal.read_archiver("a" * 64)
        self.assertEqual(archiver["oldest_ready"], 1699999000)
        self.assertIn("pg_ls_archive_statusdir()", wal.ARCHIVER_SQL)

    def test_read_archiver_rejects_old_shape(self) -> None:
        fake = unittest.mock.Mock(stdout=b"7,2,1700000000,1700000100\n")
        with unittest.mock.patch.object(wal, "docker", return_value=fake):
            with self.assertRaises(wal.WalArchiveError):
                wal.read_archiver("a" * 64)

    def test_metric_payload_shape(self) -> None:
        payload = wal.build_metrics("ocid1.compartment.oc1..ficticio", "bucket-ficticio", {"WalSpoolFiles": 2}, 0)
        self.assertEqual(payload[0]["namespace"], "controle_acesso_veiculos")
        self.assertEqual(payload[0]["dimensions"], {"bucketName": "bucket-ficticio"})
        self.assertEqual(payload[0]["datapoints"][0]["value"], 2.0)


class WalValidationTests(SpoolTestCase):
    def test_accepts_a_matching_segment(self) -> None:
        wal.validate_wal_file(self.write(SEG2))

    def test_rejects_segments_that_do_not_match_their_name(self) -> None:
        cases = {
            "magic": wal_bytes(SEG2, magic=0xD110),
            "timeline": wal_bytes(SEG2, timeline=2),
            "address": wal_bytes(SEG2, address=SEGMENT_SIZE * 7),
            "truncated": wal_bytes(SEG2)[: SEGMENT_SIZE // 2],
            "text": b"conflito-ficticio\n",
        }
        for label, content in cases.items():
            with self.assertRaises(wal.WalArchiveError, msg=label):
                wal.validate_wal_file(self.write(SEG2, content))

    def test_invalid_segment_is_never_uploaded(self) -> None:
        self.write(SEG1, b"conflito-ficticio\n")
        client = FakeOci()
        result = wal.ship_spool(self.spool, client)
        self.assertEqual((result.uploaded, result.failures), (0, 1))
        self.assertEqual(client.puts, [])
        self.assertTrue((self.spool / SEG1).exists())

    def test_history_must_be_small_text(self) -> None:
        wal.validate_wal_file(self.write("00000002.history", b"1\t0/3000000\tno recovery target\n"))
        with self.assertRaises(wal.WalArchiveError):
            wal.validate_wal_file(self.write("00000003.history", b"\xff\xfe"))


class ConfigTests(unittest.TestCase):
    def test_rejects_invalid_configuration(self) -> None:
        with tempfile.TemporaryDirectory() as state:
            good = {"BACKUP_COMPOSE_PROJECT": "cav-hml", "BACKUP_COMPARTMENT": "ocid1.compartment.oc1..ficticio",
                    "STATE_DIRECTORY": state}
            self.assertEqual(wal.Config.from_env(good).bucket, wal.DEFAULT_BUCKET)
            for key, value in (("BACKUP_COMPOSE_PROJECT", "Cav HML"), ("BACKUP_COMPARTMENT", "x"),
                               ("WAL_BUCKET", "../b"), ("STATE_DIRECTORY", "relativo")):
                with self.assertRaises(wal.WalArchiveError, msg=key):
                    wal.Config.from_env({**good, key: value})

    def test_cli_failure_does_not_leak_cli_output(self) -> None:
        secret_like = "ocid1.instance.oc1..SENTINELA opc-request-id: SENTINELA"
        fake = unittest.mock.Mock(returncode=1, stdout="", stderr=secret_like)
        client = wal.OciCli("bucket-ficticio")
        with unittest.mock.patch.object(wal.subprocess, "run", return_value=fake):
            with self.assertRaises(wal.WalArchiveError) as raised:
                client.head("wal/00000001/x")
        self.assertNotIn("SENTINELA", str(raised.exception))

    def test_cli_412_is_reported_as_existing_object(self) -> None:
        fake = unittest.mock.Mock(returncode=1, stdout="", stderr='{"code": "IfNoneMatchFailed", "status": 412}')
        with unittest.mock.patch.object(wal.subprocess, "run", return_value=fake):
            with self.assertRaises(wal.ObjectAlreadyExists):
                wal.OciCli("bucket-ficticio").put("wal/x", Path(__file__), "0" * 64)

    def test_cli_always_uses_instance_principal(self) -> None:
        fake = unittest.mock.Mock(returncode=0, stdout="{}", stderr="")
        with unittest.mock.patch.object(wal.subprocess, "run", return_value=fake) as run:
            wal.OciCli("bucket-ficticio").head("wal/x")
        command = run.call_args.args[0]
        self.assertIn("--auth", command)
        self.assertEqual(command[command.index("--auth") + 1], "instance_principal")

    def test_main_prints_sanitized_error(self) -> None:
        stderr = io.StringIO()
        with redirect_stderr(stderr), unittest.mock.patch.dict(os.environ, {"BACKUP_COMPARTMENT": "invalido"}, clear=True):
            self.assertEqual(wal.main(["upload"]), 1)
        self.assertIn("Configuração", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
