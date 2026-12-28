#!/usr/bin/env bash
# Pede ao Codex um parecer somente leitura sobre os commits da worktree atual.
# Uso: pedir-parecer.sh [base] [arquivo-com-foco]
set -euo pipefail

base="${1:-origin/main}"
focus_file="${2:-}"

command -v codex >/dev/null || { echo "Codex não instalado: use o agente revisor." >&2; exit 3; }
codex login status >/dev/null 2>&1 || { echo "Codex sem login: use o agente revisor." >&2; exit 3; }

root="$(git rev-parse --show-toplevel)"
head="$(git rev-parse HEAD)"
merge_base="$(git merge-base "$base" HEAD)"

if [ "$merge_base" = "$head" ]; then
  echo "Não há commit além de $base para revisar." >&2
  exit 2
fi

if [ -n "$focus_file" ] && [ ! -r "$focus_file" ]; then
  echo "Não consegui ler o foco: $focus_file" >&2
  exit 2
fi

status="$(git status --porcelain)"
[ -z "$status" ] || echo "Aviso: a mudança fora do commit não entra no parecer." >&2

# Uma cópia do commit não tem .env, log nem edição em andamento de outro agente.
copy="$(mktemp -d)"
trap 'git -C "$root" worktree remove --force "$copy" >/dev/null 2>&1 || true' EXIT
git worktree add --quiet --detach "$copy" "$head"

{
  cat <<PROMPT
Revise o commit $head em relação a $merge_base (git diff $merge_base $head).
Leia AGENTS.md e as instruções da área alterada. Depois leia o código ao redor do diff.

Limites: somente leitura. Não edite, não faça commit, push nem comentário, não use a rede e
não rode testes nem Docker. Leia só arquivos versionados deste repositório.

Tente provar que a mudança está errada. Procure regra de negócio quebrada, permissão no
servidor, dado pessoal exposto, concorrência, virada do dia, repetição de envio, erro
engolido, teste que passaria sem a correção e texto que afirma mais do que o código faz.

Para cada achado, informe: gravidade, arquivo e linha, a entrada ou o estado que dispara o
erro, a consequência e como reproduzir. Separe defeito comprovado de suspeita. Não relate
estilo. Se não houver defeito, diga isso em uma frase. Termine com o que não verificou.
Responda em português.
PROMPT
  if [ -n "$focus_file" ]; then
    printf '\nFoco pedido:\n'
    cat "$focus_file"
  fi
} | codex exec --sandbox read-only --ephemeral --cd "$copy" -
