#!/bin/sh
set -eu

# Fixture only. Every server listens solely on a private Unix socket.
[ "$(id -u)" != 0 ] || { echo 'Run as an unprivileged fixture user.' >&2; exit 1; }
work=$(mktemp -d /tmp/cav-pitr.XXXXXX)
origin="$work/origin"
archive="$work/archive"
base="$work/base"
mkdir "$work/socket" "$archive"
export PGHOST="$work/socket" PGPORT=5440 PGUSER=postgres PGDATABASE=postgres

cleanup() {
    for instance in origin complete missing corrupt; do
        if [ -f "$work/$instance/postmaster.pid" ]; then
            pg_ctl -D "$work/$instance" -m immediate -w stop >/dev/null 2>&1 || true
        fi
    done
    case "$work" in /tmp/cav-pitr.*) rm -rf -- "$work" ;; esac
}
trap cleanup EXIT
trap 'exit 130' INT TERM

sql() { psql -XqAt -v ON_ERROR_STOP=1 -c "$1"; }

initdb -D "$origin" -U postgres --auth-local=trust --auth-host=reject >/dev/null
cat >> "$origin/postgresql.conf" <<EOF
listen_addresses = ''
unix_socket_directories = '$PGHOST'
port = $PGPORT
wal_level = replica
archive_mode = on
archive_command = 'test ! -f "$archive/%f" && cp "%p" "$archive/%f"'
EOF
pg_ctl -D "$origin" -l "$work/origin.log" -w start >/dev/null
sql "CREATE TABLE fixture_event (event_id integer PRIMARY KEY); INSERT INTO fixture_event VALUES (1);"
pg_basebackup -D "$base" -X stream -c fast
pg_verifybackup "$base" >/dev/null
sql "SELECT pg_switch_wal();" >/dev/null
sql "INSERT INTO fixture_event VALUES (2);"
target_wal=$(sql "SELECT pg_walfile_name(pg_create_restore_point('cav_before_incident'));")
target_epoch=$(date +%s)
sql "INSERT INTO fixture_event VALUES (3);"
cut_epoch=$(date +%s)
sql "SELECT pg_switch_wal();" >/dev/null

attempts=0
while [ ! -f "$origin/pg_wal/archive_status/$target_wal.done" ]; do
    attempts=$((attempts + 1))
    [ "$attempts" -lt 20 ] || { echo 'Target WAL was not archived.' >&2; exit 1; }
    sleep 1
done
test -s "$archive/$target_wal"
pg_ctl -D "$origin" -m fast -w stop >/dev/null

prepare_restore() {
    destination="$work/$1"
    restore_archive="$2"
    cp -a "$base" "$destination"
    cat >> "$destination/postgresql.conf" <<EOF
archive_mode = off
hot_standby = off
archive_command = ''
restore_command = 'cp "$restore_archive/%f" "%p"'
recovery_target_name = 'cav_before_incident'
recovery_target_action = 'promote'
EOF
    touch "$destination/recovery.signal"
}

# The segment containing the target must come from the archive.
test ! -e "$base/pg_wal/$target_wal"
start_epoch=$(date +%s)
prepare_restore complete "$archive"
pg_ctl -D "$work/complete" -l "$work/complete.log" -W start >/dev/null
attempts=0
until [ "$(sql 'SELECT pg_is_in_recovery();' 2>/dev/null || true)" = 'f' ]; do
    attempts=$((attempts + 1))
    [ "$attempts" -lt 20 ] || { cat "$work/complete.log" >&2; exit 1; }
    sleep 1
done
test "$(sql 'SELECT string_agg(event_id::text, chr(44) ORDER BY event_id) FROM fixture_event;')" = '1,2'
test "$(sql 'SELECT pg_is_in_recovery();')" = 'f'
end_epoch=$(date +%s)
pg_ctl -D "$work/complete" -m fast -w stop >/dev/null
printf 'Target reached; rows=1,2; later row excluded; simulated_window_seconds=%s; restore_seconds=%s\n' \
    "$((cut_epoch - target_epoch))" "$((end_epoch - start_epoch))"

assert_rejected() {
    case_name="$1"
    start_log="$work/$case_name.log"
    prepare_restore "$case_name" "$work/$case_name-archive"
    pg_ctl -D "$work/$case_name" -l "$start_log" -W start >/dev/null
    attempts=0
    until grep -q 'recovery ended before configured recovery target was reached' "$start_log" 2>/dev/null; do
        if [ "$(sql 'SELECT pg_is_in_recovery();' 2>/dev/null || true)" = 'f' ]; then
            printf '%s WAL unexpectedly reached the target\n' "$case_name" >&2
            exit 1
        fi
        attempts=$((attempts + 1))
        [ "$attempts" -lt 15 ] || { cat "$start_log" >&2; exit 1; }
        sleep 1
    done
    attempts=0
    while pg_ctl -D "$work/$case_name" status >/dev/null 2>&1; do
        attempts=$((attempts + 1))
        [ "$attempts" -lt 10 ] || { cat "$start_log" >&2; exit 1; }
        sleep 1
    done
    printf '%s WAL rejected before recovery target\n' "$case_name"
}

cp -a "$archive" "$work/missing-archive"
rm -- "$work/missing-archive/$target_wal"
assert_rejected missing
cp -a "$archive" "$work/corrupt-archive"
dd if=/dev/zero of="$work/corrupt-archive/$target_wal" bs=512 count=1 conv=notrunc 2>/dev/null
assert_rejected corrupt
