#!/usr/bin/env bash
# Install the pinned lego ACME client on the homologation VM (Issue #509).
# Idempotent: exits early when the installed binary already matches the pinned version.
set -euo pipefail

readonly LEGO_VERSION="5.9.0"
readonly LEGO_ARCHIVE="lego_v${LEGO_VERSION}_linux_amd64.tar.gz"
readonly LEGO_SHA256="996d191bd3684e812df703d8dd72cf4f8afe8965f41c5bf49da1f2df9904a793"
readonly LEGO_URL="https://github.com/go-acme/lego/releases/download/v${LEGO_VERSION}/${LEGO_ARCHIVE}"
readonly INSTALL_PATH="${LEGO_INSTALL_PATH:-/usr/local/bin/lego}"

if [[ "$(uname -m)" != "x86_64" ]]; then
  echo "erro: este instalador fixa somente o binário linux_amd64." >&2
  exit 2
fi

if [[ -x "$INSTALL_PATH" ]] && "$INSTALL_PATH" --version 2>/dev/null | grep -q "version ${LEGO_VERSION}\b"; then
  echo "lego ${LEGO_VERSION} já instalado"
  exit 0
fi

workdir="$(mktemp -d)"
trap 'rm -rf -- "$workdir"' EXIT
chmod 0700 "$workdir"

curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 \
  --output "$workdir/$LEGO_ARCHIVE" "$LEGO_URL"
echo "${LEGO_SHA256}  $workdir/$LEGO_ARCHIVE" | sha256sum --check --status || {
  echo "erro: SHA-256 do pacote do lego não confere; instalação abortada." >&2
  exit 3
}

tar -xzf "$workdir/$LEGO_ARCHIVE" -C "$workdir" lego
install -o root -g root -m 0755 "$workdir/lego" "$INSTALL_PATH"
"$INSTALL_PATH" --version
