#!/bin/bash
set -euo pipefail

# Runs as root only inside a self-contained fixture with no Docker socket.
[[ "$EUID" == 0 && -f /.dockerenv && ! -e /run/docker.sock && ! -e /usr/bin/docker &&
  ! -e /etc/cav-container-ops && -f /fixture/cav-container-operation.sh ]]

install -d -m 0755 /etc/cav-container-ops /etc/cav-container-ops/docker-config
printf 'cav-fixture\n' >/etc/cav-container-ops/project
chmod 0644 /etc/cav-container-ops/project
for action in status log-summary restart-frontend; do
  install -m 0755 /fixture/cav-container-operation.sh "/usr/local/sbin/cav-container-$action"
done

cat >/usr/bin/docker <<'DOCKER_FIXTURE'
#!/bin/bash
set -eu
[[ -z "${DOCKER_HOST:-}" && -z "${BASH_ENV:-}" && "$PWD" == / ]]
[[ "$1" == --host=unix:///run/docker.sock && "$2" == --config &&
  "$3" == /etc/cav-container-ops/docker-config && "$4" == container ]]
shift 4
printf -v frontend '%064d' 1
printf -v backend '%064d' 2
printf -v db '%064d' 3

case "$1" in
  ls)
    [[ "$#" == 10 && "$2" == --all && "$3" == --quiet && "$4" == --no-trunc &&
      "$5" == --filter && "$6" == 'label=com.docker.compose.project=cav-fixture' &&
      "$7" == --filter && "$9" == --filter && "${10}" == 'label=com.docker.compose.oneoff=False' ]]
    case "$8" in
      'label=com.docker.compose.service=frontend')
        printf '%s\n' "$frontend"
        if [[ -e /tmp/ambiguous ]]; then printf '%s\n' "$backend"; fi ;;
      'label=com.docker.compose.service=backend') printf '%s\n' "$backend" ;;
      'label=com.docker.compose.service=postgresql') printf '%s\n' "$db" ;;
      *) exit 88 ;;
    esac
    ;;
  inspect)
    [[ "$#" == 4 && "$2" == --format &&
      "$3" == '{{.State.Status}}{{if .State.Health}}/{{.State.Health.Status}}{{end}}' ]]
    if [[ -e /tmp/stopped ]]; then printf 'exited\n'; else printf 'running/healthy\n'; fi
    ;;
  logs)
    [[ "$#" == 4 && "$2" == --tail && "$3" == 100 && "$4" == "$backend" ]]
    printf 'info: synthetic marker\nwarn: synthetic marker\nfail: synthetic marker\n'
    printf 'detail containing SyntheticSecretNotForOutput\n' >&2
    [[ ! -e /tmp/log-error ]]
    ;;
  restart)
    [[ "$#" == 4 && "$2" == --time && "$3" == 10 && "$4" == "$frontend" ]]
    printf '%s\n' "$4" > /tmp/restarted
    printf '%s\n' "$4"
    ;;
  *) exit 88 ;;
esac
DOCKER_FIXTURE
chmod 0755 /usr/bin/docker

status=/usr/local/sbin/cav-container-status
logs=/usr/local/sbin/cav-container-log-summary
restart=/usr/local/sbin/cav-container-restart-frontend

rejects() {
  local expected="$1" result
  shift
  if result="$("$@" 2>&1)"; then
    printf 'Expected rejection: %s\n' "$expected" >&2
    exit 1
  fi
  [[ "$result" == "$expected" ]]
}

printf '%s\n' 'exit 87' > /tmp/invalid-bash-env
expected_status=$'frontend running/healthy\nbackend running/healthy\npostgresql running/healthy'
[[ "$(BASH_ENV=/tmp/invalid-bash-env DOCKER_HOST=tcp://fixture.invalid:2375 "$status")" == "$expected_status" ]]
[[ "$("$logs" 2>&1)" == 'backend lines=4 warnings=1 failures=1' ]]
[[ "$("$restart" 2>&1)" == 'Frontend restart completed. Confirm application readiness.' ]]
[[ "$(< /tmp/restarted)" == "$(printf '%064d' 1)" ]]
rm /tmp/restarted

for operation in "$status" "$logs" "$restart"; do
  rejects 'Requires an approved root action with no arguments.' "$operation" backend
done
if [[ -x /usr/bin/setpriv ]]; then
  rejects 'Requires an approved root action with no arguments.' \
    /usr/bin/setpriv --reuid=1654 --regid=1654 --clear-groups "$status"
fi
ln -s "$status" /usr/local/sbin/cav-container-unknown
rejects 'Unknown operation entry point.' /usr/local/sbin/cav-container-unknown

touch /tmp/ambiguous
rejects 'Expected a single approved frontend container.' "$restart"
rm /tmp/ambiguous
touch /tmp/stopped
rejects 'The frontend must be running before this operation.' "$restart"
rm /tmp/stopped
[[ ! -e /tmp/restarted ]]

touch /tmp/log-error
rejects 'Backend log summary is unavailable.' "$logs"
rm /tmp/log-error

touch /etc/cav-container-ops/docker-config/config.json
rejects 'The isolated Docker client configuration must be empty.' "$status"
rm /etc/cav-container-ops/docker-config/config.json
chmod 0664 /etc/cav-container-ops/project
rejects 'Operations paths must be root-owned and protected from writes.' "$status"
chmod 0644 /etc/cav-container-ops/project
mv /etc/cav-container-ops/project /etc/cav-container-ops/project-target
ln -s project-target /etc/cav-container-ops/project
rejects 'An operations path is not canonical.' "$status"
rm /etc/cav-container-ops/project
mv /etc/cav-container-ops/project-target /etc/cav-container-ops/project
printf 'cav-fixture\nanother-project\n' >/etc/cav-container-ops/project
rejects 'Invalid Compose project configuration.' "$status"

printf '%s\n' 'PASS: fixed actions, clean environment, sanitized output, and rejection cases.'
