#!/usr/bin/env bash
set -Eeuo pipefail

backup_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/bin" "$work/state"
export PATH="$work/bin:$PATH"
export STATE_DIRECTORY="$work/state"
export BACKUP_COMPOSE_PROJECT=cav-qa
export BACKUP_COMPARTMENT=ocid1.compartment.oc1..fixture
export EXPECTED_ID="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
export CALLS="$work/calls"
export CAPTURE="$work/backup.manifest.json"
export DUMP_CONTENT='fictional PostgreSQL dump'

cat >"$work/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -Eeuo pipefail
case "$1" in
  ps)
    [[ "$*" == 'ps -q --no-trunc --filter label=com.docker.compose.project=cav-qa --filter label=com.docker.compose.service=postgresql' ]]
    printf '%s\n' "$EXPECTED_ID"
    if [[ "${SCENARIO:-}" == ambiguous ]]; then printf '%064d\n' 2; fi
    ;;
  exec)
    if [[ "$2" == -i ]]; then
      [[ "$3" == "$EXPECTED_ID" && "$4" == pg_restore && "$5" == --list ]]
      [[ "$(cat)" == "$DUMP_CONTENT" ]]
      [[ "${SCENARIO:-}" != invalid_archive ]]
    else
      [[ "$2" == "$EXPECTED_ID" && "$3" == /bin/sh && "$*" == *pg_dump* ]]
      printf '%s\n' "$DUMP_CONTENT"
    fi
    ;;
  *) exit 1 ;;
esac
MOCK

cat >"$work/bin/oci" <<'MOCK'
#!/usr/bin/env bash
set -Eeuo pipefail
printf '%s\n' "$*" >>"$CALLS"
[[ "$*" == *'--auth instance_principal'* ]]
case "$1 $2 $3" in
  'os object put')
    [[ "${SCENARIO:-}" != failed_upload ]]
    while [[ "$1" != --file ]]; do shift; done
    if [[ "$2" == *.manifest.json ]]; then cp -- "$2" "$CAPTURE"; fi
    ;;
  'os object head')
    printf '%s\n' "$(printf '%s\n' "$DUMP_CONTENT" | wc -c)"
    ;;
  'monitoring metric-data post') ;;
  *) exit 1 ;;
esac
MOCK
chmod 0755 "$work/bin/docker" "$work/bin/oci"
subject="$backup_directory/Run-DailyPostgreSqlBackup.sh"

result="$(bash "$subject")"
[[ "$result" == *DAT_BACKUP_PUBLISHED ]]
[[ "$(grep -c '^os object put' "$CALLS")" -eq 2 ]]
python3 - <<'PYTHON'
import hashlib
import json
import os
from pathlib import Path

data = (os.environ["DUMP_CONTENT"] + "\n").encode()
manifest = json.loads(Path(os.environ["CAPTURE"]).read_text())
assert manifest["algorithm"] == "SHA-256"
assert manifest["backupFile"].startswith("controle-acesso-")
assert manifest["sizeBytes"] == len(data)
assert manifest["sha256"] == hashlib.sha256(data).hexdigest()
PYTHON
[[ -z "$(find "$STATE_DIRECTORY" -mindepth 1 -maxdepth 1 -print -quit)" ]]

for scenario in ambiguous invalid_archive failed_upload; do
  : >"$CALLS"
  if output="$(SCENARIO="$scenario" bash "$subject" 2>&1)"; then
    echo "Expected failure for $scenario." >&2
    exit 1
  fi
  [[ "$output" != *DAT_BACKUP_PUBLISHED* ]]
  if [[ "$scenario" != failed_upload ]]; then [[ ! -s $CALLS ]]; fi
  [[ -z "$(find "$STATE_DIRECTORY" -mindepth 1 -maxdepth 1 -print -quit)" ]]
done

grep -Fx 'OnCalendar=*-*-* 03:15:00 America/Fortaleza' "$backup_directory/systemd/cav-protected-backup.timer"
grep -Fx 'StateDirectoryMode=0700' "$backup_directory/systemd/cav-protected-backup.service"
echo 'Daily protected backup fixture passed.'
