#!/usr/bin/env python3
"""Publish only the allowlisted HTTP completion records to OCI Logging."""
import datetime as dt
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import uuid

OCI_REGION = "sa-saopaulo-1"
BACKEND_CONTAINER = "cav-hml-backend-1"
STATE_DIRECTORY = Path("/var/lib/cav-oci-application-logs")
MAX_LOOKBACK = dt.timedelta(minutes=10)
INITIAL_LOOKBACK = dt.timedelta(seconds=90)
RECORD = re.compile(
    r"(?P<time>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z)\s+"
    r"HTTP request completed (?P<method>GET) "
    r"(?P<route>/(?:auth/providers|access-records/open|operations/daily-summary)) "
    r"with (?P<status>[1-5]\d\d) in (?P<elapsed>[0-9]{1,7}(?:[.,][0-9]{1,6})?) ms"
)
LOG_ID = re.compile(r"ocid1\.log\.oc1\.sa-saopaulo-1\.[a-z0-9]+")


def project(line):
    result = RECORD.fullmatch(line.strip())
    if result is None:
        return None
    fields = result.groupdict()
    stamp = fields["time"]
    payload = {
        "method": fields["method"],
        "route": fields["route"],
        "httpStatus": int(fields["status"]),
        "durationMs": float(fields["elapsed"].replace(",", ".")),
        "sourceKind": "dat-normalized-host-log",
    }
    return {
        "id": str(uuid.uuid5(uuid.NAMESPACE_URL, line.strip())),
        "time": stamp,
        "data": json.dumps(payload, separators=(",", ":")),
    }


def run(argv, *, merge_streams=False):
    result = subprocess.run(
        argv, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT if merge_streams else subprocess.PIPE,
        text=True, encoding="utf-8", errors="replace", timeout=35, check=False,
    )
    if result.returncode:
        raise RuntimeError("A local command or OCI ingestion failed.")
    return result.stdout


def post(log_id, entries, temporary_path):
    entry_batch = {
        "source": "dat-backend-oci-instance",
        "type": "dat.http.completed",
        "entries": entries,
    }
    request = {
        "logId": log_id,
        "specversion": "1.0",
        "logEntryBatches": [entry_batch],
    }
    temporary_path.write_text(json.dumps(request), encoding="utf-8")
    run([
        "oci", "logging-ingestion", "put-logs",
        "--region", OCI_REGION, "--auth", "instance_principal",
        "--from-json", f"file://{temporary_path}",
    ])


def timestamp(value):
    return value.astimezone(dt.timezone.utc).isoformat()


def publish():
    log_id = os.environ.get("CAV_APPLICATION_LOG_ID", "")
    if not LOG_ID.fullmatch(log_id):
        raise ValueError("Set the approved OCI custom log ID.")
    watermark_file = STATE_DIRECTORY / "checkpoint"
    until = dt.datetime.now(dt.timezone.utc) - dt.timedelta(seconds=2)
    since = until - INITIAL_LOOKBACK
    if watermark_file.is_file():
        watermark = dt.datetime.fromisoformat(watermark_file.read_text(encoding="ascii"))
        if watermark.tzinfo is None or watermark >= until:
            raise ValueError("Invalid checkpoint.")
        since = max(watermark, until - MAX_LOOKBACK)

    output = run([
        "docker", "logs", "--timestamps", "--since", timestamp(since),
        "--until", timestamp(until), "--tail", "2000", BACKEND_CONTAINER,
    ], merge_streams=True)
    records = [record for line in output.splitlines() if (record := project(line))]
    with tempfile.TemporaryDirectory() as scratch:
        path = Path(scratch) / "batch.json"
        for index in range(0, len(records), 50):
            post(log_id, records[index:index + 50], path)

    prepared = watermark_file.with_suffix(".pending")
    prepared.write_text(timestamp(until), encoding="ascii")
    prepared.replace(watermark_file)
    print(f"published_sanitized_application_records={len(records)}")


if __name__ == "__main__":
    try:
        publish()
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired):
        sys.exit("DAT log publisher failed. Check the approved local and OCI configuration.")
