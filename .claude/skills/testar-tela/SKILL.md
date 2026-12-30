---
name: testar-tela
description: Abre uma tela do frontend no Chrome sem janela, com sessão e API fictícias, e gera capturas de 320 a 1920 px nos temas claro e escuro. Use ao mudar layout, foco, formulário ou estilo em src/frontend, ou quando pedirem print ou conferência visual.
---

# Testar tela

Na raiz da worktree, com `npm ci` já executado em `src/frontend`:

```sh
node .claude/skills/testar-tela/scripts/capture.mjs acessos/novo SAIDA
node .claude/skills/testar-tela/scripts/capture.mjs utilizacoes-institucionais SAIDA --profile SetorTransporte
node .claude/skills/testar-tela/scripts/capture.mjs acessos/novo SAIDA --keys "rec,ArrowDown,Enter"
node .claude/skills/testar-tela/scripts/capture.mjs "login,acessos/novo,frota@SetorTransporte" SAIDA --only 360-light,1440-light
```

Várias telas em uma execução compartilham o mesmo Vite e saem bem mais rápido; cada uma vai para sua pasta. `rota@Perfil` escolhe o perfil daquela tela.

A rota vai sem a barra inicial, porque o Git Bash converteria o argumento em caminho. `SAIDA` é um diretório fora do repositório. O script inicia e encerra o próprio Vite e o próprio Chrome em portas livres. As chamadas `/api` são respondidas dentro do navegador. Nenhum backend, homologação ou dado real participa.

`--keys` digita no campo de busca focado inicialmente: textos são digitados e nomes de teclas são pressionados (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape` e setas). A saída traz `keystrokes` (total de teclas) e `saved` (gravações fictícias enviadas): use os dois para medir o esforço de um fluxo antes e depois. `click:Texto` aciona o primeiro botão ou link visível que começa com esse texto, o que serve para abrir menus e diálogos. O perfil `PrimeiroAcesso` mostra a troca obrigatória de senha. `--frames 300,1300` guarda também quadros de uma animação, em milissegundos após a última tecla. `--vehicles 100` enche o campus para ver listas longas. `--overdue 3` passa do prazo de saída os três primeiros veículos, e o aviso aparece para Porteiro e Vigilante. Use `--only 360-light,1440-dark` para capturar só algumas variações. `overflow` também acusa, e mostra, o campo ou botão que passa da borda do cartão. `--axe` mede contraste e as demais regras WCAG A e AA no Chrome, o que os testes em jsdom não fazem: `violations` são falhas e `unsure` pede conferência humana. Não rode duas capturas ao mesmo tempo na mesma worktree logo após o `npm ci`, porque as duas disputam o cache do Vite. Na tela de relatórios, `SetorTransporte` confirma o PDF pelo Google e `Administrador` pela senha. `"relatorios?exportStatus=wrong-account"` mostra a volta do Google com aquele resultado, e `confirmed-429` confirma e recusa o arquivo com aquele HTTP; `confirmed-0` para no download e `unavailable` falha a conferência. Em `acessos/novo`, a placa `ABE4D56` ainda consta no campus e a entrada de `SEM1A23` é gravada sem resposta. Em evento, motorista da frota e pré-cadastro, o nome que começa com `Sem resposta`, `Alterado` ou `Desfeito` mostra a gravação sem resposta, a chave usada com outros dados e o registro cancelado ou desativado depois. Para uma rota nova, acrescente a resposta fictícia em `scripts/fixtures.mjs`, seguindo o schema zod do serviço.

## Conferir

1. **Abra as imagens.** Saída sem erro não prova que a tela está boa.
2. `overflow` precisa ser `false` em todas as larguras. A largura de 720 px equivale a 200% de zoom em 1440 px.
3. `missing` lista chamadas sem resposta fictícia. Uma tela de erro causada por isso não é um defeito do produto.
4. `focus` precisa apontar para a próxima ação útil.
5. Confira contraste e bordas no tema escuro.

O resultado vale para Chrome com API simulada. Aparelho físico, leitor de tela e HTTPS publicado são verificações separadas.
