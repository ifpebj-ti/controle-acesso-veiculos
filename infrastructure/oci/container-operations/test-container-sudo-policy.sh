#!/usr/bin/env bash
set -euo pipefail

# The command fixture installs a fake Docker client under /usr/bin.
if [[ $EUID != 0 || ! -f /.dockerenv || -e /run/docker.sock ||
      -e /usr/bin/docker || -e /etc/cav-container-ops ]]; then
  printf '%s\n' 'Use a disposable root container without Docker or an operations setup.' >&2
  exit 1
fi

bash /fixture/test-container-operation.sh
printf 'cav-fixture\n' >/etc/cav-container-ops/project

reader=cav-fixture-reader
operator=cav-fixture-operator
unassigned=cav-fixture-unassigned
groupadd cav-container-readers
groupadd cav-container-operators
useradd -M -s /bin/sh -G cav-container-readers "$reader"
useradd -M -s /bin/sh -G cav-container-operators "$operator"
useradd -M -s /bin/sh "$unassigned"

policy=/fixture/cav-container-ops.sudoers.example
visudo -c -f "$policy"
install -o root -g root -m 0440 "$policy" /etc/sudoers.d/cav-container-fixture
visudo -c -f /etc/sudoers

status=/usr/local/sbin/cav-container-status
logs=/usr/local/sbin/cav-container-log-summary
restart=/usr/local/sbin/cav-container-restart-frontend

as_user() {
  local user="$1"
  shift
  runuser -u "$user" -- sudo -n "$@"
}

deny() {
  if as_user "$@" >/dev/null 2>&1; then
    printf 'Unexpected sudo permission for %s\n' "$*" >&2
    exit 1
  fi
}

for user in "$reader" "$operator"; do
  [[ "$(as_user "$user" -- "$status")" == $'frontend running/healthy\nbackend running/healthy\npostgresql running/healthy' ]]
  [[ "$(as_user "$user" -- "$logs")" == 'backend lines=4 warnings=1 failures=1' ]]
done

deny "$reader" -- "$restart"
deny "$unassigned" -- "$status"
for command in "$status" "$logs" "$restart"; do
  deny "$operator" -l -- "$command" backend
done
deny "$operator" -E -- "$status"
deny "$operator" -- /bin/sh -c true
deny "$operator" -- /usr/bin/docker version
[[ ! -e /tmp/restarted ]]

[[ "$(as_user "$operator" -- "$restart")" == 'Frontend restart completed. Confirm application readiness.' ]]
[[ "$(< /tmp/restarted)" == "$(printf '%064d' 1)" ]]

printf '%s\n' 'PASS: real sudo enforces the reader, operator, and unassigned account boundaries.'
