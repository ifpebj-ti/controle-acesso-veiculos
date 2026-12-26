---
name: compor-remessa
description: Junta vários PRs pequenos e revisados em uma única branch testada, com um só merge para quem aprova. Use quando houver muitos PRs prontos, quando pedirem ordem de merge ou uma carga única.
---

# Compor remessa

A proteção da `main` exige branch atualizada. Cada merge deixa os outros PRs atrasados e obriga nova rodada de checks. Uma remessa com N PRs troca N rodadas por uma.

1. **Escolha.** Leia o diff e a issue de cada PR. Junte os que tratam da mesma área. Deixe separado o que muda infraestrutura, autenticação, banco ou dependência major.
2. **Componha** em worktree nova, a partir de `origin/main`. Registre o SHA de base.

   ```sh
   git fetch origin
   git worktree add -b feature/issue-N-descricao ../remessa origin/main
   git merge --no-ff --no-edit origin/<branch-do-pr>
   ```

   Use merge commit. Ele preserva a autoria e faz o GitHub marcar o PR original como incorporado. Não use squash, rebase ou cherry-pick.
3. **Conflito:** preserve os dois comportamentos e teste a interação. Branches que se juntam sem conflito ainda podem se contradizer.
4. **Valide** com a skill `validar-mudanca`. Corrija em commits separados.
5. **Publique** com `git push` normal e um PR em inglês. Use `Closes #N` só quando todos os critérios foram atendidos, e `Refs #N` nos demais. Liste os PRs incluídos.
6. **Avise** nos PRs originais qual remessa os contém. Não os feche antes do merge.

Ao entregar, informe a ordem de merge, o que pode seguir em paralelo e o que aguarda decisão. O merge é sempre da pessoa responsável.
