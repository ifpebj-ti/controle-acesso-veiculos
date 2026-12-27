# Claude Code no projeto

## O que está versionado

| Arquivo | Função |
| --- | --- |
| `CLAUDE.md` | Lido no início da sessão. Importa o `AGENTS.md` e aponta para as rotinas. |
| `.claude/agents/*.md` | Papéis com contexto próprio. Fazem: `portaria-ux`, `dev-frontend`, `backend-dotnet`, `pesquisa-tcc`, `infra-homologacao`. Avaliam sem editar o produto: `revisor`, `testador`, `atacante`, `usuario-leigo`, `arquiteto`, `critico-visual`, `juiz-final`. |
| `.claude/skills/*/SKILL.md` | Rotinas repetíveis: `validar-mudanca`, `testar-tela`, `compor-remessa`, `experimento-tcc`, `ciclo-equipe`, `critica-visual`, `limpar-ambiente`, `promover-homologacao`. |

Skill é um procedimento. Agente é quem executa, com uma conversa separada. Regra permanente fica no `AGENTS.md`.

Preferências pessoais ficam em `.claude/settings.local.json`, que não é versionado. Nunca inclua credenciais.

## Como criar uma skill

1. **Espere repetir.** Uma boa candidata é algo que você já explicou duas vezes ou um erro que voltou.
2. **Crie** `.claude/skills/nome-da-skill/SKILL.md`:

   ```markdown
   ---
   name: nome-da-skill
   description: O que faz e quando usar, com as palavras que você usaria no pedido.
   ---

   # Título

   Passos, comandos reais e como saber que deu certo.
   ```

3. **Capriche na `description`.** O Claude decide pela descrição se abre a skill. "Ajuda com testes" é vago. "Executa os testes proporcionais aos arquivos alterados. Use antes de commit ou PR" funciona.
4. **Escreva só o que o Claude não saberia:** comando deste repositório, armadilha conhecida, critério de aceite.
5. **Transforme em script** o que precisa sair sempre igual, em `scripts/`. A skill passa a dizer como chamar e como ler o resultado.
6. **Teste** em uma conversa nova, com um pedido natural. Se a skill não abrir, ajuste a descrição. Se abrir e errar, ajuste o passo.
7. **Revise por PR.** Skill com script executa código na máquina de quem usa.

Para chamar diretamente, digite `/nome-da-skill`.

## Quando criar um agente

Crie quando o trabalho precisar de contexto separado ou de permissão menor. O `revisor` recebe instrução de apenas ler e não tem ferramentas de edição. Dois agentes nunca editam os mesmos arquivos ao mesmo tempo: cada um usa a própria worktree.

## Plugins externos

Nenhum plugin é necessário. Antes de instalar um, leia o código e verifique se ele executa hooks, comandos de shell ou servidores MCP, porque essas partes rodam com as suas permissões. Confira também a licença. O diretório oficial é `anthropics/claude-plugins-official`, e a própria Anthropic avisa que não garante o comportamento de cada plugin. A opção oficial avaliada como útil é a `frontend-design`, que na consulta de 24/12/2026 continha apenas instruções em Markdown.
