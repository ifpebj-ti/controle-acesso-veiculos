#!/usr/bin/env bash
# Prove which client address the frontend proxy sends to the API and what the proxy logs.
# Usage: verify_client_address.sh FRONTEND_IMAGE. Uses throwaway containers without published ports.
set -euo pipefail
export MSYS_NO_PATHCONV=1

image="${1:?Usage: verify_client_address.sh FRONTEND_IMAGE}"
name="cav-client-address-$$"
trap 'docker rm --force "${name}-api" "${name}-web" >/dev/null 2>&1 || true
docker network rm "${name}" >/dev/null 2>&1 || true' EXIT

docker network create "${name}" >/dev/null
# The stub answers with the header that the API would receive.
docker run --detach --name "${name}-api" --network "${name}" --network-alias backend \
  --entrypoint sh "${image}" -c \
  'printf "server { listen 8080; location / { return 200 \"\$http_x_forwarded_for\"; } }" \
     > /tmp/stub.conf &&
   printf "pid /tmp/stub.pid; events {} http { access_log off; include /tmp/stub.conf; }" \
     > /tmp/nginx.conf && exec nginx -c /tmp/nginx.conf -g "daemon off;"' >/dev/null
docker run --detach --name "${name}-web" --network "${name}" \
  --network-alias frontend "${image}" >/dev/null

# The request comes from another container, as the edge proxy reaches the published port.
ask() {
  docker exec "${name}-api" wget -q -O - "${@:2}" "http://frontend:8080$1"
}

for _ in $(seq 1 30); do
  ask /api/ >/dev/null 2>&1 && break
  sleep 0.5
done

expect() {
  if [[ "$2" != "$3" ]]; then
    echo "$1: expected '$3', received '$2'." >&2
    exit 1
  fi
}

for path in /api/ /signin-google /auth/google/complete; do
  expect "${path} behind the load balancer" \
    "$(ask "${path}" --header 'X-Forwarded-For: 203.0.113.7')" 203.0.113.7
  expect "${path} with an address invented by the client" \
    "$(ask "${path}" --header 'X-Forwarded-For: 198.51.100.9, 203.0.113.7')" 203.0.113.7
  # The proxy of the host adds the private address of the load balancer.
  expect "${path} with the whole chain" \
    "$(ask "${path}" --header 'X-Forwarded-For: 198.51.100.9, 203.0.113.7, 10.0.1.5')" 203.0.113.7
done
echo 'The API receives the address of the client.'

# The logs keep the path and never the filters, with the API up or down.
probe='/api/access-records/history?plate=ZZZ9Z99&driverName=Pessoa-Ficticia'
ask "${probe}" >/dev/null
docker exec "${name}-web" wget -q -O /dev/null 'http://127.0.0.1:8080/accesses?plate=ZZZ9Z99'
docker rm --force "${name}-api" >/dev/null
docker exec "${name}-web" wget -q -O /dev/null "http://127.0.0.1:8080${probe}" 2>/dev/null || true
logs="$(docker logs "${name}-web" 2>&1)"
if grep -E 'ZZZ9Z99|Pessoa-Ficticia' <<<"${logs}" >/dev/null; then
  echo 'The proxy log holds the filters of a request.' >&2
  exit 1
fi
for status in 200 50[24]; do
  if ! grep -E "GET /api/access-records/history HTTP/1.1\" ${status} " <<<"${logs}" >/dev/null; then
    echo "The proxy log does not show the path with the status ${status}." >&2
    exit 1
  fi
done
echo 'The proxy log keeps the path without the query.'
