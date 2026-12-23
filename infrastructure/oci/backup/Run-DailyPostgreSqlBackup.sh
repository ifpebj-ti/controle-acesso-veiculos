#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${STATE_DIRECTORY:?}" "${BACKUP_COMPARTMENT:?}" "${BACKUP_COMPOSE_PROJECT:?}"
if [[ ! -d $STATE_DIRECTORY || -L $STATE_DIRECTORY ||
      ! $BACKUP_COMPOSE_PROJECT =~ ^[a-z0-9][a-z0-9_-]+$ ||
      ! $BACKUP_COMPARTMENT =~ ^ocid1\.compartment\.[a-zA-Z0-9.]+$ ]]; then
  echo 'The backup state directory or target configuration is invalid.' >&2
  exit 1
fi

containers="$(docker ps -q --no-trunc \
  --filter "label=com.docker.compose.project=$BACKUP_COMPOSE_PROJECT" \
  --filter label=com.docker.compose.service=postgresql)"
if [[ ! $containers =~ ^[a-f0-9]{64}$ ]]; then
  echo 'Expected exactly one running PostgreSQL container in the configured project.' >&2
  exit 1
fi

publisher_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
publisher="$publisher_directory/Publish-PostgreSqlBackupToOci.sh"
scratch="$(mktemp -d -- "$STATE_DIRECTORY/run.XXXXXXXX")"
file="$scratch/controle-acesso-$(date -u +%Y%m%dT%H%M%S%3NZ).dump"
trap 'rm -f -- "$file" "$file.manifest.json"; rmdir -- "$scratch"' EXIT

docker exec "$containers" /bin/sh -eu -c \
  'exec pg_dump --no-password --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --format=custom --compress=6 --no-owner --no-privileges --lock-wait-timeout=5s' \
  >"$file"
test -s "$file"
docker exec -i "$containers" pg_restore --list <"$file" >/dev/null

python3 - "$file" <<'PYTHON'
import datetime
import hashlib
import json
import pathlib
import sys

archive = pathlib.Path(sys.argv[1])
with archive.open("rb") as stream:
    checksum = hashlib.file_digest(stream, "sha256").hexdigest()
manifest = {
    "formatVersion": 1,
    "algorithm": "SHA-256",
    "backupFile": archive.name,
    "sizeBytes": archive.stat().st_size,
    "sha256": checksum,
    "createdAtUtc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
}
path = archive.with_name(archive.name + ".manifest.json")
path.write_text(json.dumps(manifest), encoding="utf-8")
PYTHON

bash "$publisher" --backup "$file" \
  --bucket controle-acesso-veiculos-backups --compartment-id "$BACKUP_COMPARTMENT"
printf '%s\n' DAT_BACKUP_PUBLISHED
