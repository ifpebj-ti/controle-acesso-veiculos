#!/usr/bin/env bash
# Rehearses the migration SQL on a restored copy of the live database, without network.
# Run as root on the VM. It never writes to the live database and prints only counts.
# usage: upgrade_rehearsal.sh POSTGRES_CONTAINER UPGRADE.sql
set -Eeuo pipefail
umask 077
live=$1 sql=$2 copy="cav-rehearsal-$$"
work=$(mktemp -d /root/cav-rehearsal.XXXXXX)
trap 'docker rm -f "$copy" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

docker exec "$live" sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$work/live.dump"
docker run -d --name "$copy" --network none \
  --tmpfs /var/lib/postgresql/data:rw,size=600m \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=r -e POSTGRES_DB=r \
  "$(docker inspect "$live" --format '{{.Image}}')" >/dev/null
# The first start of the image restarts the server, so wait on TCP and not on the socket.
for _ in $(seq 60); do
  docker exec "$copy" psql -h 127.0.0.1 -U r -d r -c 'select 1' >/dev/null 2>&1 && break
  sleep 1
done
docker exec -i "$copy" pg_restore --exit-on-error --no-owner --no-privileges -U r -d r < "$work/live.dump"

run() { docker exec -i "$copy" psql -q -At -v ON_ERROR_STOP=1 -U r -d r; }
counts="select 'migrations', count(*) from \"__EFMigrationsHistory\"
  union all select 'acessos', count(*) from dbo.registros_acesso
  union all select 'auditorias', count(*) from dbo.auditorias
  union all select 'contas', count(*) from dbo.usuarios
  union all select 'viagens', count(*) from dbo.usos_veiculos_institucionais"
# Columns that no migration should change. Extend the list when a migration rewrites data on purpose.
facts="select md5(string_agg(x::text, '|' order by x.id)) from (
    select id, veiculo_id, pessoa_id, data_hora_entrada, data_hora_saida, status, objetivo from dbo.registros_acesso) x
  union all select md5(string_agg(x::text, '|' order by x.id)) from (
    select id, data_hora, entidade, registro_id, detalhes from dbo.auditorias) x"

echo "antes:"; run <<<"$counts"; run <<<"$facts" > "$work/before"
run < "$sql" >/dev/null
run <<<"$facts" > "$work/after"
cmp "$work/before" "$work/after" && echo "fatos antigos identicos"
run < "$sql" >/dev/null && echo "segunda aplicacao sem erro"
echo "depois:"; run <<<"$counts"
