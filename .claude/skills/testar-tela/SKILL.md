---
name: testar-tela
description: Abre uma tela do frontend no Chrome sem janela, com sessão e API fictícias, e gera capturas em 360, 768 e 1440 px nos temas claro e escuro. Use ao mudar layout, foco, formulário ou estilo em src/frontend, ou quando pedirem print ou conferência visual.
---

# Testar tela

Na raiz da worktree, com `npm ci` já executado em `src/frontend`:

```sh
node .claude/skills/testar-tela/scripts/capture.mjs acessos/novo SAIDA
node .claude/skills/testar-tela/scripts/capture.mjs utilizacoes-institucionais SAIDA --profile SetorTransporte
node .claude/skills/testar-tela/scripts/capture.mjs acessos/novo SAIDA --keys "rec,ArrowDown,Enter"
```

A rota vai sem a barra inicial, porque o Git Bash converteria o argumento em caminho. `SAIDA` é um diretório fora do repositório. O script inicia e encerra o próprio Vite e o próprio Chrome em portas livres. As chamadas `/api` são respondidas dentro do navegador. Nenhum backend, homologação ou dado real participa.

`--keys` digita no campo de busca focado inicialmente: textos são digitados e nomes de teclas são pressionados (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape` e setas). A saída traz `keystrokes` (total de teclas) e `saved` (gravações fictícias enviadas): use os dois para medir o esforço de um fluxo antes e depois. Use `--only 360-light,1440-dark` para capturar só algumas variações. `overflow` também acusa campo ou botão que passa da borda do cartão. Não rode duas capturas ao mesmo tempo na mesma worktree logo após o `npm ci`, porque as duas disputam o cache do Vite. Para uma rota nova, acrescente a resposta fictícia em `scripts/fixtures.mjs`, seguindo o schema zod do serviço.

## Conferir

1. **Abra as imagens.** Saída sem erro não prova que a tela está boa.
2. `overflow` precisa ser `false` em todas as larguras. A largura de 720 px equivale a 200% de zoom em 1440 px.
3. `missing` lista chamadas sem resposta fictícia. Uma tela de erro causada por isso não é um defeito do produto.
4. `focus` precisa apontar para a próxima ação útil.
5. Confira contraste e bordas no tema escuro.

O resultado vale para Chrome com API simulada. Aparelho físico, leitor de tela e HTTPS publicado são verificações separadas.
