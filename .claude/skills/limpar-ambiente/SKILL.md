---
name: limpar-ambiente
description: Remove worktrees antigas do projeto e mostra o que ocupa o disco, sem perder trabalho que só existe na máquina. Use depois dos merges, quando o disco encher ou quando pedirem limpeza.
---

# Limpar ambiente

Worktrees, caches e imagens de teste se acumulam a cada entrega. Limpe ao fim de cada remessa incorporada.

1. **Veja antes.** O comando só lista:

   ```sh
   git fetch --prune origin
   python .claude/skills/limpar-ambiente/scripts/clean_worktrees.py
   ```

   - `remover`: sem alteração local e com todos os commits em algum branch remoto.
   - `manter`: tem alteração, commit sem push, arquivo ignorado que não é gerado, está bloqueada ou foi criada há menos de 24 horas.

2. **Aplique** com `--apply`. O script remove só o grupo `remover`. Os branches continuam no Git.
3. **Grupo `manter`:** leia o motivo e o conteúdo de cada uma. Faça push ou guarde o trabalho antes de remover. Pergunte se não souber para que serve.
4. **Docker:** consulte `docker system df`. O cache de build pode sair com `docker builder prune`. Antes de remover imagem ou contêiner, confirme que é deste projeto.

Nunca use `docker system prune --volumes` nem `docker volume prune`. Os volumes guardam bancos deste e de outros projetos. Não apague `infrastructure/docker/.env`, `infrastructure/docker/secrets/` nem `infrastructure/database/backups/`.
