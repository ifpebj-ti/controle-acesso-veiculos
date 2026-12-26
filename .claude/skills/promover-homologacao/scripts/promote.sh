#!/usr/bin/env bash
# Run as root on the VM, detached from the SSH session. Protected backup, cut-off dump with restore check, migrations, image change.
# usage: promote.sh WORKDIR MIGRATIONS_BEFORE MIGRATIONS_AFTER PUBLIC_URL
# WORKDIR holds upgrade.sql, upgrade.sql.sha256 and the wrappers `old` and `new`, each one the full
# docker compose command of its version.
# Any failure after the stop brings the previous images back. The database is never reverted here.
set -Eeuo pipefail; umask 077
W=$1 from=$2 to=$3 url=$4; PG=cav-hml-postgresql-1; T=cav-cutoff-check; stopped=0
exec 9>>"${PROMOTION_LOCK:-/opt/controle-acesso-veiculos/operations/promotion.lock}"; flock -n 9 || { echo "outra promocao em andamento"; exit 1; }
exec 3>&1; say(){ echo "$(date -u +%T) $*" >&3; } # fd 3: the trap may run inside a redirected function
fail(){ c=$?; [ "$BASH_SUBSHELL" = 0 ] || exit "$c"; trap - ERR; say "FALHOU na linha $1"; docker rm -f $T >/dev/null 2>&1 || true
  if [ $stopped = 1 ]; then "$W"/old up -d --no-deps --wait backend frontend >/dev/null 2>&1 && say "voltou para as imagens anteriores" || say "VOLTA FALHOU"; fi; exit $((c ? c : 1)); }
trap 'fail $LINENO' ERR; trap 'fail $LINENO' INT TERM # a stop request also restores the previous images
live(){ docker exec -i $PG sh -c 'psql -v ON_ERROR_STOP=1 -At -U "$POSTGRES_USER" "$POSTGRES_DB"'; }
C="select count(*) from dbo.registros_acesso union all select count(*) from dbo.auditorias union all select count(*) from dbo.usuarios union all select count(*) from dbo.usos_veiculos_institucionais union all select count(*) from dbo.pessoas"
M='select count(*) from "__EFMigrationsHistory"'
[ "$(echo "$M" | live)" = "$from" ]
(cd "$W" && sha256sum -c upgrade.sql.sha256 >/dev/null)
systemctl start cav-protected-backup.service; [ "$(systemctl show -p Result --value cav-protected-backup.service)" = success ]; say "backup protegido publicado"
stopped=1; "$W"/old stop backend >/dev/null 2>&1; say "API parada"
docker exec $PG sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$W"/cutoff.dump
before=$(echo "$C" | live | tr '\n' ' ')
docker run -d --name $T --network none --tmpfs /var/lib/postgresql/data:rw,size=600m -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=r -e POSTGRES_DB=r "$(docker inspect $PG --format '{{.Image}}')" >/dev/null
for _ in $(seq 40); do docker exec $T psql -h 127.0.0.1 -U r -d r -c 'select 1' >/dev/null 2>&1 && break; sleep 1; done
docker exec -i $T pg_restore --exit-on-error --no-owner --no-privileges -U r -d r < "$W"/cutoff.dump
copy=$(echo "$C" | docker exec -i $T psql -At -U r -d r | tr '\n' ' '); docker rm -f $T >/dev/null
[ "$before" = "$copy" ]; say "copia de corte restaurada e conferida: $before"
live < "$W"/upgrade.sql >/dev/null
[ "$(echo "$M" | live)" = "$to" ]; [ "$(echo "$C" | live | tr '\n' ' ')" = "$before" ]; say "$to migrations, contagens iguais"
"$W"/new up -d --no-deps --wait --wait-timeout 120 backend frontend >/dev/null 2>&1; say "imagens novas saudaveis"
curl -fsS -m 15 "$url"/api/health/ready | grep -q Healthy; say "prontidao publica ok"
echo CONCLUIDO
