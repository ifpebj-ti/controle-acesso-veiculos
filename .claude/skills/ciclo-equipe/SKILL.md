---
name: ciclo-equipe
description: Conduz uma mudança por papéis independentes, do problema ao veredito, com desenvolvedor, testador, usuário leigo, arquiteto, crítico visual e juiz. Use em funcionalidade, mudança de tela ou refatoração relevante.
---

# Ciclo da equipe

Quem faz não aprova. Cada papel é um agente com conversa própria e recebe os fatos, não a opinião de quem implementou.

| Etapa | Papel | Entrega |
| --- | --- | --- |
| 1. Problema | `usuario-leigo` na tela atual, `portaria-ux` ou quem conduz | O que atrapalha e o critério de aceite na issue |
| 2. Caminho | `arquiteto`, se mudar contrato, banco, permissão ou várias telas | Solução recomendada e o que ela sacrifica |
| 3. Execução | `dev-frontend` ou `backend-dotnet` | Código com testes, em worktree própria |
| 4. Avaliação, em paralelo | `testador`, `revisor`, `usuario-leigo`, `critico-visual` se houver tela | Falhas com prova |
| 4b. Outro fornecedor | Codex, pela skill `segunda-opiniao`, em mudança de risco | Achados que quem conduz reproduz ou recusa |
| 5. Decisão | `juiz-final` | PASSA, VOLTA ou PARA |

- **Proporção:** correção pequena usa execução, `revisor` e a skill `validar-mudanca`. Não chame a equipe inteira para trocar um texto.
- **Conflito entre papéis:** segurança e regra de negócio vêm antes de conveniência, e conveniência vem antes de aparência. Registre a escolha.
- **VOLTA:** quem desenvolveu corrige, e só os papéis que acharam o problema conferem de novo. Depois de duas voltas pelo mesmo motivo, pare e reveja o caminho.
- **Escrita:** um agente por worktree. Testes pesados de papéis diferentes não rodam ao mesmo tempo, porque a disputa de CPU causa falha falsa.
- **Fim:** abra o PR com a tabela de achados e o destino de cada um. Agentes não fazem merge.

O `usuario-leigo` é uma simulação. O que ele aponta é hipótese até uma pessoa da portaria usar a tela.
