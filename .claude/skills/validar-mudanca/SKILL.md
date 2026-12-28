---
name: validar-mudanca
description: Executa os testes e gates locais proporcionais aos arquivos alterados neste repositório (frontend, backend, CI). Use antes de commit, push ou PR, ou quando pedirem para validar, testar ou conferir a mudança.
---

# Validar mudança

Na raiz da worktree:

```sh
python .claude/skills/validar-mudanca/scripts/validate.py --list
python .claude/skills/validar-mudanca/scripts/validate.py
```

O script compara a branch com `origin/main`, inclui arquivos ainda não commitados e roda em paralelo só o que se aplica, primeiro o frontend e depois o backend. `--all` executa tudo. `--base REF` troca a base. O log de cada tarefa fica no diretório temporário informado na saída.

Pré-requisitos: `npm ci` em `src/frontend` e, para os testes de integração, Docker em execução. O build do backend roda antes dos testes.

## Depois

- Falhou: leia o log da tarefa e corrija a causa. Não reduza limite de cobertura, remova teste ou desative scanner.
- Vários `Test timed out` no frontend: a máquina estava disputando CPU. Repita sem outras cargas antes de mexer no teste.
- Cobertura crítica abaixo de 90%: acrescente testes para os ramos descobertos listados em `src/frontend/coverage/cobertura-coverage.xml`.
- Mudou uma tela: use também a skill `testar-tela`.
- Mudou `.github/workflows`: com o Docker aberto, rode o actionlint. Ele acha expressão e referência erradas antes do push. A nota `SC2129` do `ci-containers.yml` é de estilo e já existia.

  ```sh
  MSYS_NO_PATHCONV=1 docker run --rm --network none -v "$(cygpath -m "$PWD"):/repo:ro" -w /repo rhysd/actionlint:1.7.12 -color=false
  ```

- Mudou ou moveu documento: confira os links locais e as âncoras com o Lychee. Sem rede, ele não testa site externo.

  ```sh
  MSYS_NO_PATHCONV=1 docker run --rm --network none -v "$(cygpath -m "$PWD"):/repo:ro" -w /repo lycheeverse/lychee:latest --offline --include-fragments --no-progress --exclude-path node_modules '**/*.md'
  ```

- No PR, registre os números da execução e o que ficou sem testar.
