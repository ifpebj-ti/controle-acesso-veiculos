#!/usr/bin/env bash
# Pede ao Codex um parecer somente leitura sobre o diff da worktree atual.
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

# O Codex lê a pasta, então arquivo fora do commit poderia ser lido e enviado.
if [ -n "$(git status --porcelain)" ]; then
  echo "Há mudança fora do commit. Faça o commit ou guarde antes de pedir o parecer." >&2
  exit 2
fi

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
} | codex exec --sandbox read-only --ephemeral --cd "$root" -
