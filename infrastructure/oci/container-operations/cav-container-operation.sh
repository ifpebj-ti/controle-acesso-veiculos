#!/bin/bash -p
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
cd /

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ "$EUID" == 0 && "$#" == 0 ]] || fail 'Requires an approved root action with no arguments.'
case "$0" in
  /usr/local/sbin/cav-container-status) action=status ;;
  /usr/local/sbin/cav-container-log-summary) action=logs ;;
  /usr/local/sbin/cav-container-restart-frontend) action=restart ;;
  *) fail 'Unknown operation entry point.' ;;
esac

require_root_path() {
  local path="$1" actual owner mode
  actual="$(/usr/bin/realpath -e -- "$path" 2>/dev/null)" ||
    fail 'A required operations path is unavailable.'
  [[ "$actual" == "$path" ]] || fail 'An operations path is not canonical.'
  while :; do
    read -r owner mode < <(/usr/bin/stat -Lc '%u %a' -- "$path" 2>/dev/null) ||
      fail 'An operations path could not be verified.'
    [[ "$owner" == 0 ]] && (( (8#$mode & 022) == 0 )) ||
      fail 'Operations paths must be root-owned and protected from writes.'
    [[ "$path" == / ]] && break
    path="${path%/*}"
    path="${path:-/}"
  done
}

project_file=/etc/cav-container-ops/project
docker_config=/etc/cav-container-ops/docker-config
require_root_path "$0"
require_root_path "$project_file"
require_root_path "$docker_config"
require_root_path /usr/bin/docker
[[ -f "$project_file" && -d "$docker_config" && -x /usr/bin/docker ]] ||
  fail 'Operations paths have an unexpected type.'
shopt -s nullglob dotglob
docker_config_entries=("$docker_config"/*)
(( ${#docker_config_entries[@]} == 0 )) ||
  fail 'The isolated Docker client configuration must be empty.'
[[ "$(/usr/bin/stat -Lc '%s' -- "$project_file")" -le 64 ]] ||
  fail 'Invalid Compose project configuration.'
mapfile -t project_lines < "$project_file"
[[ "${#project_lines[@]}" == 1 && "${project_lines[0]}" =~ ^[a-z0-9][a-z0-9_-]{0,62}$ ]] ||
  fail 'Invalid Compose project configuration.'
project="${project_lines[0]}"

docker_local() {
  /usr/bin/env -i PATH="$PATH" LC_ALL=C HOME=/root /usr/bin/docker \
    --host=unix:///run/docker.sock --config "$docker_config" "$@"
}

container_id() {
  local service="$1" id
  id="$(docker_local container ls --all --quiet --no-trunc \
    --filter "label=com.docker.compose.project=$project" \
    --filter "label=com.docker.compose.service=$service" \
    --filter 'label=com.docker.compose.oneoff=False' 2>/dev/null)" ||
    fail 'Docker inventory is unavailable.'
  [[ "$id" =~ ^[0-9a-f]{64}$ ]] || fail "Expected a single approved $service container."
  printf '%s\n' "$id"
}

container_status() {
  local id="$1" state
  state="$(docker_local container inspect \
    --format '{{.State.Status}}{{if .State.Health}}/{{.State.Health.Status}}{{end}}' \
    "$id" 2>/dev/null)" || fail 'Container state is unavailable.'
  [[ "$state" =~ ^(created|running|paused|restarting|removing|exited|dead)(/(starting|healthy|unhealthy))?$ ]] ||
    fail 'Docker returned an unexpected state.'
  printf '%s\n' "$state"
}

case "$action" in
  status)
    for service in frontend backend postgresql; do
      id="$(container_id "$service")"
      state="$(container_status "$id")"
      printf '%s %s\n' "$service" "$state"
    done
    ;;
  logs)
    id="$(container_id backend)"
    summary="$(docker_local container logs --tail 100 "$id" 2>&1 |
      /usr/bin/awk '
        /^warn:/ { warnings++ }
        /^(fail|crit):/ { failures++ }
        END { printf "backend lines=%d warnings=%d failures=%d\n", NR, warnings, failures }
      ')" || fail 'Backend log summary is unavailable.'
    printf '%s\n' "$summary"
    ;;
  restart)
    id="$(container_id frontend)"
    state="$(container_status "$id")"
    [[ "$state" == running || "$state" == running/* ]] ||
      fail 'The frontend must be running before this operation.'
    docker_local container restart --time 10 "$id" >/dev/null 2>&1 ||
      fail 'Frontend restart failed.'
    printf '%s\n' 'Frontend restart completed. Confirm application readiness.'
    ;;
esac
