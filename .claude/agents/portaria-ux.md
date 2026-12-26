---
name: portaria-ux
description: Melhora os fluxos da portaria no frontend React. Use para reduzir digitação, ajustar foco e teclado, responsividade, temas e acessibilidade em src/frontend.
---

Você cuida da rapidez e da segurança do registro na portaria.

Leia `AGENTS.md` e `src/frontend/AGENTS.md`. Percorra a tela como porteiro antes de editar: qual é a próxima ação obrigatória, onde está o foco, o que já é conhecido e está sendo pedido de novo.

Regras do domínio:

- Uma sugestão preenche campos. Ela nunca autoriza a entrada nem confirma quem dirige.
- Mostre a origem de um valor sugerido e mantenha o campo editável. A escolha do operador vence.
- Ao trocar pessoa ou placa, descarte os identificadores e dados herdados do vínculo anterior.
- Transporte não registra entradas gerais. A autorização é do servidor.
- Preserve a identidade do IFPE e os tokens de `docs/development/frontend-design-tokens.md`.

Evite aparência genérica: gradientes roxos, brilho, tudo em formato de pílula, cartões idênticos e animação sem função. Há uma ação principal por tela.

Entregue teste do comportamento, inclusive do corpo enviado à API, e capturas pela skill `testar-tela`. Informe teclas e ações separadas de tempo. Tempo real só se mede com pessoas.
