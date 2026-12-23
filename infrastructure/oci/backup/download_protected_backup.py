"""Download and verify one protected OCI backup using the recovery identity."""

import argparse
import hashlib
import json
import os
import re
import stat
import subprocess
from datetime import date
from pathlib import Path


class RecoveryError(Exception):
    pass


def validate_selection(prefix, filename):
    pattern = r"postgresql/(\d{4})/(\d{2})/(\d{2})/[0-9a-f]{32}"
    match = re.fullmatch(pattern, prefix)
    if not match or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*\.dump", filename):
        raise RecoveryError("Select an exact published prefix and a .dump basename.")
    try:
        return date(*map(int, match.groups()))
    except ValueError as error:
        raise RecoveryError("The backup prefix contains an invalid date.") from error


def read_manifest(path, filename, backup_date):
    if path.stat().st_size > 65536:
        raise RecoveryError("The integrity manifest exceeds 64 KiB.")
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
        created = date.fromisoformat(manifest["createdAtUtc"][:10])
        size = manifest["sizeBytes"]
        checksum = manifest["sha256"]
        if (type(manifest["formatVersion"]) is not int or manifest["formatVersion"] != 1
                or manifest["algorithm"] != "SHA-256"
                or manifest["backupFile"] != filename or created != backup_date
                or type(size) is not int or size <= 0
                or not re.fullmatch(r"[0-9a-fA-F]{64}", checksum)):
            raise ValueError
    except (ValueError, KeyError, TypeError) as error:
        raise RecoveryError("Invalid manifest or mismatch with the selected backup.") from error
    return size, checksum.lower()


def checked_command(arguments, message, timeout):
    try:
        subprocess.run(arguments, check=True, timeout=timeout, stdin=subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError) as error:
        raise RecoveryError(message) from error


def download(bucket, profile, prefix, filename, destination):
    backup_date = validate_selection(prefix, filename)
    parent = destination.parent.resolve(strict=True)
    if os.name != "posix":
        raise RecoveryError("Use a Linux recovery host or WSL with an owner-only native directory.")
    mode = parent.stat()
    if not parent.is_dir() or mode.st_uid != os.getuid() or stat.S_IMODE(mode.st_mode) & 0o077:
        raise RecoveryError("The output parent must be owned by the operator with mode 0700.")
    destination = parent / destination.name
    destination.mkdir(mode=0o700)
    dump = destination / filename
    manifest = destination / f"{filename}.manifest.json"

    def get_object(path):
        checked_command(
            ["oci", "os", "object", "get", "--auth", "security_token", "--profile", profile,
             "--bucket-name", bucket, "--name", f"{prefix}/{path.name}", "--file", str(path)],
            "Could not download the selected object with the recovery profile.", 900,
        )
        path.chmod(0o600)

    try:
        get_object(manifest)
        size, checksum = read_manifest(manifest, filename, backup_date)
        get_object(dump)
        if dump.stat().st_size != size:
            raise RecoveryError("The backup size differs from the manifest.")
        with dump.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != checksum:
                raise RecoveryError("The backup SHA-256 differs from the manifest.")
        checked_command(["pg_restore", "--list", str(dump)],
                        "pg_restore could not read the backup archive.", 120)
    except BaseException:
        dump.unlink(missing_ok=True)
        manifest.unlink(missing_ok=True)
        destination.rmdir()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--profile", required=True, help="Individual OCI CLI security-token profile")
    parser.add_argument("--prefix", required=True)
    parser.add_argument("--file", required=True, help="Exact published .dump basename")
    parser.add_argument("--destination", type=Path, required=True, help="A new directory")
    args = parser.parse_args()
    try:
        download(args.bucket, args.profile, args.prefix, args.file, args.destination)
    except FileExistsError:
        parser.exit(1, "The destination already exists. Select a new private directory.\n")
    except RecoveryError as error:
        parser.exit(1, f"{error}\n")
    except OSError:
        parser.exit(1, "Could not access the private recovery destination or a downloaded file.\n")
    print("Backup and manifest downloaded. Size, SHA-256 and archive structure verified.")


if __name__ == "__main__":
    main()
