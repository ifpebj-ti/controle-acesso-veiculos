#!/usr/bin/env bash
# List what changed in the API contract between two published backend images.
# Usage: compare_api.sh CURRENT_IMAGE CANDIDATE_IMAGE. Local only, without a database.
set -euo pipefail
export MSYS_NO_PATHCONV=1

[ $# -eq 2 ] || { echo "Usage: compare_api.sh CURRENT_IMAGE CANDIDATE_IMAGE" >&2; exit 2; }
OASDIFF='tufin/oasdiff@sha256:d318f0caab9cd2f08bc429e8f5be65cac4748dbe21e0953d04d8c840b8c8935f'
folder="$(mktemp -d)"
# Windows programs need a drive path, because the conversion of paths is off.
if command -v cygpath >/dev/null; then folder="$(cygpath -m "$folder")"; fi
name="cav-api-contract-$$"
trap 'docker rm --force "$name" >/dev/null 2>&1 || true; rm -rf "$folder"' EXIT

# The contract is served only in Development. The key is fictitious and signs nothing.
extract() {
  docker run --detach --name "$name" --publish 127.0.0.1::8080 \
    --env ASPNETCORE_ENVIRONMENT=Development \
    --env 'ConnectionStrings__DefaultConnection=Host=127.0.0.1;Database=x;Username=x;Password=x' \
    --env Authentication__Jwt__SigningKey=fictitious-key-only-to-read-the-contract \
    --env Authentication__Jwt__Issuer=contract --env Authentication__Jwt__Audience=contract \
    "$1" >/dev/null
  port="$(docker port "$name" 8080/tcp | head -1 | sed 's/.*://')"
  for _ in $(seq 1 40); do
    curl --silent --fail --output "$folder/$2" "http://127.0.0.1:$port/openapi/v1.json" && break
    sleep 0.5
  done
  docker rm --force "$name" >/dev/null
  [ -s "$folder/$2" ] || { echo "No contract from $1." >&2; exit 1; }
}

extract "$1" current.json
extract "$2" candidate.json
diff_api() {
  docker run --rm --network none --volume "$folder:/api:ro" "$OASDIFF" "$@"
}
diff_api changelog /api/current.json /api/candidate.json
echo '--- Breaking for a client of the current version:'
# Exit 1 when something is breaking, so the promotion stops to look at it.
diff_api breaking --fail-on ERR /api/current.json /api/candidate.json
