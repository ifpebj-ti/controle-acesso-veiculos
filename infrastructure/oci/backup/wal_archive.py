#!/usr/bin/env python3
"""Ship the PostgreSQL WAL spool to the protected OCI bucket (Issue #312, ADR 0014).

Subcommands, run by root-owned systemd units on the homologation VM:

``upload``
    Uploads every completed file in the WAL spool volume (segments, timeline
    history, backup labels and physical base backups) with ``--no-overwrite`` and
    a SHA-256 metadata value, confirms remote size and checksum, and only then
    deletes the local copy. It also publishes the custom metrics used by the
    archive-lag, disk and heartbeat alarms.

``basebackup``
    Streams a physical base backup (``pg_basebackup -Ft -X none``) from the
    running container into the spool, atomically, and uploads it.

Authentication is always the compute instance principal. Output never contains
command output from the OCI CLI, OCIDs, credentials or database rows.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path

DEFAULT_BUCKET = "controle-acesso-veiculos-backups"
METRIC_NAMESPACE = "controle_acesso_veiculos"
SEGMENT = re.compile(r"^[0-9A-F]{24}$")
HISTORY = re.compile(r"^[0-9A-F]{8}\.history$")
BACKUP_LABEL = re.compile(r"^[0-9A-F]{24}\.[0-9A-F]{8}\.backup$")
BASE_BACKUP = re.compile(r"^base-\d{8}T\d{6}Z\.tar$")
PROJECT = re.compile(r"^[a-z0-9][a-z0-9_-]+$")
COMPARTMENT = re.compile(r"^ocid1\.compartment\.[a-zA-Z0-9._-]+$")
BUCKET = re.compile(r"^[A-Za-z0-9._-]{1,256}$")
CONTAINER_ID = re.compile(r"^[a-f0-9]{64}$")
STATE_FILE = "wal-archive-state.json"
ARCHIVER_SQL = (
    "select archived_count, failed_count,"
    " coalesce(extract(epoch from last_archived_time), 0)::bigint,"
    " coalesce(extract(epoch from last_failed_time), 0)::bigint,"
    # Oldest segment still waiting for archive_command: its .ready marker is created when the
    # segment completes and only becomes .done after a successful archive. Unlike last_failed_time,
    # it does not move on every retry and survives uploader restarts and pg_stat_reset_shared().
    " coalesce((select extract(epoch from min(modification))::bigint"
    " from pg_ls_archive_statusdir() where name like '%.ready'), 0)"
    " from pg_stat_archiver"
)


class WalArchiveError(RuntimeError):
    """A sanitized failure that is safe to print."""


class ObjectAlreadyExists(WalArchiveError):
    """The object name is already taken in the bucket."""


def object_name_for(file_name: str) -> str:
    """Map a spool file to its object name; one prefix per timeline."""
    if BASE_BACKUP.fullmatch(file_name):
        return f"basebackup/{file_name}"
    if SEGMENT.fullmatch(file_name) or HISTORY.fullmatch(file_name) or BACKUP_LABEL.fullmatch(file_name):
        return f"wal/{file_name[:8]}/{file_name}"
    raise WalArchiveError("Arquivo inesperado no spool de WAL.")


def is_shippable(file_name: str) -> bool:
    return any(p.fullmatch(file_name) for p in (SEGMENT, HISTORY, BACKUP_LABEL, BASE_BACKUP))


# XLOG_PAGE_MAGIC for PostgreSQL 16 (src/include/access/xlog_internal.h). Update it,
# with a test, when the server major version changes.
WAL_PAGE_MAGIC = {0xD113}
XLP_LONG_HEADER = 0x0002
MAX_TEXT_FILE_BYTES = 1024 * 1024


def validate_wal_file(path: Path) -> None:
    """Reject spool files whose content does not match their WAL name.

    The bucket is retention-locked, so a wrong object under a segment name could
    never be replaced. Segments must carry a long page header whose magic,
    timeline and page address match the file name and whose segment size matches
    the file size. Text files (history, backup label) must be small UTF-8 text.
    """
    name = path.name
    size = path.stat().st_size
    if BASE_BACKUP.fullmatch(name):
        return
    if HISTORY.fullmatch(name) or BACKUP_LABEL.fullmatch(name):
        if size == 0 or size > MAX_TEXT_FILE_BYTES:
            raise WalArchiveError("Arquivo de histórico ou rótulo de backup com tamanho inválido.")
        try:
            path.read_bytes().decode("utf-8")
        except UnicodeDecodeError as error:
            raise WalArchiveError("Arquivo de histórico ou rótulo de backup não é texto.") from error
        return
    with path.open("rb") as stream:
        header = stream.read(40)
    if len(header) < 40:
        raise WalArchiveError("Segmento WAL com cabeçalho inválido; cópia local preservada.")
    magic, info, timeline, page_address = struct.unpack_from("<HHIQ", header, 0)
    _system_id, segment_size, _block_size = struct.unpack_from("<QII", header, 24)
    expected_timeline = int(name[:8], 16)
    if (
        magic not in WAL_PAGE_MAGIC
        or not info & XLP_LONG_HEADER
        or timeline != expected_timeline
        or segment_size <= 0
        or segment_size & (segment_size - 1)
        or size != segment_size
    ):
        raise WalArchiveError("Segmento WAL com cabeçalho inválido; cópia local preservada.")
    segments_per_id = 0x100000000 // segment_size
    segment_number = int(name[8:16], 16) * segments_per_id + int(name[16:24], 16)
    if page_address != segment_number * segment_size:
        raise WalArchiveError("Segmento WAL com cabeçalho inválido; cópia local preservada.")


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


class OciCli:
    """Thin wrapper around the OCI CLI; every call uses the instance principal."""

    def __init__(self, bucket: str, executable: str = "oci") -> None:
        self.bucket = bucket
        self.executable = executable

    def _run(self, *args: str) -> str:
        command = [self.executable, *args, "--auth", "instance_principal", "--output", "json"]
        completed = subprocess.run(command, capture_output=True, text=True, check=False)
        if completed.returncode != 0:
            stderr = completed.stderr or ""
            if any(marker in stderr for marker in ("IfNoneMatchFailed", "PreconditionFailed", "already exists", '"status": 412')):
                raise ObjectAlreadyExists("Objeto já existe no bucket.")
            raise WalArchiveError(f"Chamada OCI falhou ({args[0]} {args[1]} {args[2]}, código {completed.returncode}).")
        return completed.stdout

    def put(self, name: str, path: Path, sha256: str) -> None:
        self._run(
            "os", "object", "put",
            "--bucket-name", self.bucket,
            "--name", name,
            "--file", str(path),
            "--content-type", "application/octet-stream",
            "--metadata", json.dumps({"sha256": sha256}),
            "--no-overwrite",
            "--verify-checksum",
        )

    def head(self, name: str) -> dict:
        raw = self._run("os", "object", "head", "--bucket-name", self.bucket, "--name", name)
        try:
            value = json.loads(raw or "{}")
        except json.JSONDecodeError as error:
            raise WalArchiveError("Resposta inválida ao conferir objeto.") from error
        return value if isinstance(value, dict) else {}

    def post_metrics(self, payload: list[dict]) -> None:
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as handle:
            json.dump(payload, handle)
            metric_file = handle.name
        try:
            self._run("monitoring", "metric-data", "post", "--metric-data", f"file://{metric_file}")
        finally:
            os.unlink(metric_file)


@dataclass
class ShipResult:
    uploaded: int = 0
    already_present: int = 0
    failures: int = 0
    base_backups: int = 0
    messages: list[str] = field(default_factory=list)


def remote_matches(head: dict, size: int, sha256: str) -> bool:
    remote_size = str(head.get("content-length", ""))
    remote_sha = str(head.get("opc-meta-sha256", "")).lower()
    return remote_size == str(size) and remote_sha == sha256


def ship_spool(spool: Path, client, now: float | None = None) -> ShipResult:
    """Upload completed spool files in name order; delete only verified copies."""
    result = ShipResult()
    for path in sorted(spool.iterdir(), key=lambda p: p.name):
        if path.name.startswith(".") or not path.is_file() or path.is_symlink():
            continue  # partial copies (".name.partial") and anything unexpected stay put
        if not is_shippable(path.name):
            result.failures += 1
            result.messages.append("arquivo inesperado ignorado no spool")
            continue
        name = object_name_for(path.name)
        size = path.stat().st_size
        checksum = sha256_of(path)
        try:
            validate_wal_file(path)
            try:
                client.put(name, path, checksum)
                created = True
            except ObjectAlreadyExists:
                created = False
            if not remote_matches(client.head(name), size, checksum):
                raise WalArchiveError("Objeto remoto diverge do arquivo local; cópia local preservada.")
        except WalArchiveError as error:
            result.failures += 1
            result.messages.append(str(error))
            # Stop the round: the next timer run retries from the first pending file.
            break
        path.unlink()
        if created:
            result.uploaded += 1
        else:
            result.already_present += 1
        if BASE_BACKUP.fullmatch(path.name):
            result.base_backups += 1
    return result


def spool_stats(spool: Path, now: float) -> tuple[int, int, float]:
    count = size = 0
    oldest = now
    for path in spool.iterdir():
        if path.name.startswith(".") or not path.is_file():
            continue
        stat = path.stat()
        count += 1
        size += stat.st_size
        oldest = min(oldest, stat.st_mtime)
    return count, size, max(0.0, now - oldest) if count else 0.0


def archive_lag_seconds(spool_oldest_age: float, archiver: dict, now: float) -> float:
    """Age of the oldest WAL not yet safe in the bucket.

    Two places can hold it: PostgreSQL's archive_status (archive_command keeps failing) and the
    spool (archive_command worked, upload did not). An idle database has neither, so it reports 0.
    """
    oldest_ready = archiver.get("oldest_ready", 0)
    pending_age = (now - oldest_ready) if oldest_ready else 0.0
    return max(spool_oldest_age, pending_age, 0.0)


def build_metrics(compartment: str, bucket: str, values: dict[str, float], now: float) -> list[dict]:
    timestamp = dt.datetime.fromtimestamp(now, dt.timezone.utc).isoformat()
    return [
        {
            "namespace": METRIC_NAMESPACE,
            "compartmentId": compartment,
            "name": name,
            "dimensions": {"bucketName": bucket},
            "datapoints": [{"timestamp": timestamp, "value": float(value), "count": 1}],
        }
        for name, value in sorted(values.items())
    ]


def docker(*args: str, stdout=subprocess.PIPE, input_bytes: bytes | None = None) -> subprocess.CompletedProcess:
    completed = subprocess.run(["docker", *args], stdout=stdout, stderr=subprocess.PIPE, input=input_bytes, check=False)
    if completed.returncode != 0:
        raise WalArchiveError(f"Comando docker falhou ({args[0]}, código {completed.returncode}).")
    return completed


def postgres_container(project: str) -> str:
    out = docker(
        "ps", "-q", "--no-trunc",
        "--filter", f"label=com.docker.compose.project={project}",
        "--filter", "label=com.docker.compose.service=postgresql",
    ).stdout.decode().strip()
    if not CONTAINER_ID.fullmatch(out):
        raise WalArchiveError("Esperado exatamente um contêiner PostgreSQL em execução no projeto.")
    return out


def volume_path(project: str, volume: str) -> Path:
    raw = docker("volume", "inspect", "--format", "{{.Mountpoint}}", f"{project}_{volume}").stdout.decode().strip()
    path = Path(raw)
    if not path.is_absolute() or not path.is_dir() or path.is_symlink():
        raise WalArchiveError("Volume do PostgreSQL inválido ou ausente.")
    return path


def read_archiver(container: str) -> dict:
    out = docker(
        "exec", "-e", "PGOPTIONS=-c default_transaction_read_only=on", container,
        "sh", "-euc",
        'exec psql -X -q -At -F, -v ON_ERROR_STOP=1 --no-password -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$0"',
        ARCHIVER_SQL,
    ).stdout.decode().strip()
    parts = out.split(",")
    if len(parts) != 5 or not all(p.lstrip("-").isdigit() for p in parts):
        raise WalArchiveError("Leitura de pg_stat_archiver inválida.")
    archived, failed, last_archived, last_failed, oldest_ready = (int(p) for p in parts)
    return {
        "archived": archived,
        "failed": failed,
        "last_archived": last_archived,
        "last_failed": last_failed,
        "oldest_ready": oldest_ready,
    }


def load_state(state_dir: Path) -> dict:
    try:
        return json.loads((state_dir / STATE_FILE).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def save_state(state_dir: Path, state: dict) -> None:
    target = state_dir / STATE_FILE
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(state), encoding="utf-8")
    os.replace(temporary, target)


@dataclass
class Config:
    project: str
    compartment: str
    bucket: str
    state_dir: Path

    @classmethod
    def from_env(cls, env: dict[str, str]) -> "Config":
        project = env.get("WAL_COMPOSE_PROJECT") or env.get("BACKUP_COMPOSE_PROJECT", "")
        compartment = env.get("BACKUP_COMPARTMENT", "")
        bucket = env.get("WAL_BUCKET", DEFAULT_BUCKET)
        state_dir = Path(env.get("STATE_DIRECTORY", ""))
        if not PROJECT.fullmatch(project) or not COMPARTMENT.fullmatch(compartment) or not BUCKET.fullmatch(bucket):
            raise WalArchiveError("Configuração de projeto, compartimento ou bucket inválida.")
        if not state_dir.is_absolute() or not state_dir.is_dir() or state_dir.is_symlink():
            raise WalArchiveError("Diretório de estado inválido.")
        return cls(project, compartment, bucket, state_dir)


def run_upload(config: Config, client, now_fn=time.time) -> int:
    spool = volume_path(config.project, "postgres-wal-spool")
    data = volume_path(config.project, "postgres-data")
    state = load_state(config.state_dir)

    result = ship_spool(spool, client)
    now = now_fn()
    if result.uploaded or result.already_present:
        state["last_upload"] = now
    if result.base_backups:
        state["last_base_backup"] = now
    save_state(config.state_dir, state)

    archiver = read_archiver(postgres_container(config.project))
    count, size, oldest_age = spool_stats(spool, now)
    disk = shutil.disk_usage(data)
    last_base = state.get("last_base_backup")
    values = {
        "WalArchiveLagSeconds": archive_lag_seconds(oldest_age, archiver, now),
        "WalArchiveFailedCount": archiver["failed"],
        "WalUploadFailures": result.failures,
        "WalSpoolFiles": count,
        "WalSpoolBytes": size,
        "DataVolumeUsedPercent": round(100.0 * disk.used / disk.total, 2) if disk.total else 0.0,
        "WalUploaderHeartbeat": 1,
    }
    if last_base:
        values["BaseBackupAgeSeconds"] = max(0.0, now - float(last_base))
    client.post_metrics(build_metrics(config.compartment, config.bucket, values, now))

    print(
        f"WAL: {result.uploaded} enviados, {result.already_present} já presentes e conferidos, "
        f"{result.failures} falhas; spool com {count} arquivos."
    )
    for message in dict.fromkeys(result.messages):
        print(f"aviso: {message}", file=sys.stderr)
    return 1 if result.failures else 0


def run_basebackup(config: Config, client, now_fn=time.time) -> int:
    spool = volume_path(config.project, "postgres-wal-spool")
    container = postgres_container(config.project)
    stamp = dt.datetime.fromtimestamp(now_fn(), dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    final = spool / f"base-{stamp}.tar"
    partial = spool / f".{final.name}.partial"
    try:
        with partial.open("wb") as stream:
            docker(
                "exec", container, "sh", "-euc",
                'exec pg_basebackup --no-password -U "$POSTGRES_USER" -D - -Ft -X none -c fast -l cav-base-backup',
                stdout=stream,
            )
            stream.flush()
            os.fsync(stream.fileno())
        with tarfile.open(partial) as archive:
            names = archive.getnames()
        if "backup_label" not in names or "global/pg_control" not in names:
            raise WalArchiveError("Base backup incompleto: backup_label ou pg_control ausente.")
        os.replace(partial, final)
    finally:
        if partial.exists():
            partial.unlink()
    print(f"Base backup físico gerado ({final.stat().st_size} bytes); iniciando envio.")
    return run_upload(config, client, now_fn)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=("upload", "basebackup"))
    args = parser.parse_args(argv)
    try:
        config = Config.from_env(dict(os.environ))
        client = OciCli(config.bucket, os.environ.get("OCI_CLI_EXECUTABLE", "oci"))
        if args.command == "upload":
            return run_upload(config, client)
        return run_basebackup(config, client)
    except WalArchiveError as error:
        print(f"erro: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
