# Claude Code no projeto

## O que está versionado

| Arquivo | Função |
| --- | --- |
| `CLAUDE.md` | Lido no início da sessão. Importa o `AGENTS.md` e aponta para as rotinas. |
| `.claude/agents/*.md` | Papéis com contexto próprio. Fazem: `dev-frontend`, `backend-dotnet`, `pesquisa-tcc`, `infra-homologacao`. Definem ou avaliam sem editar o produto: `portaria-ux`, `revisor`, `testador`, `atacante`, `usuario-leigo`, `arquiteto`, `critico-visual`, `juiz-final`. |
| `.claude/skills/*/SKILL.md` | Rotinas repetíveis: `validar-mudanca`, `testar-tela`, `compor-remessa`, `experimento-tcc`, `ciclo-equipe`, `critica-visual`, `limpar-ambiente`, `promover-homologacao`, `segunda-opiniao`. |

Skill é um procedimento. Agente é quem executa, com uma conversa separada. Regra permanente fica no `AGENTS.md`.

## Onde escrever cada regra

Uma regra fica em um lugar só, e os outros arquivos apontam para ele. A exceção são os limites de segurança, merge e testes: eles se repetem em `.github/instructions` porque outras ferramentas podem ler só esses arquivos. Se mudar um, mude todos.

| Tipo de regra | Lugar |
| --- | --- |
| Fluxo de trabalho, limites e entrega | `AGENTS.md` da raiz |
| Tela, foco, dados e testes do frontend | `src/frontend/AGENTS.md` |
| Backend e segurança | `.github/instructions/*.instructions.md` |
| Como um papel trabalha e o que ele entrega | `.claude/agents/*.md` |
| Passos e comandos de uma rotina | `.claude/skills/*/SKILL.md` |

O campo `applyTo` das instruções do GitHub informa ao Copilot a quais arquivos elas se aplicam. O Claude Code lê esses arquivos porque o `AGENTS.md` manda.

Escreva a regra que evita um erro real e diga como conferir. "Escreva código limpo" não muda nada. "Resposta atrasada não muda o foco" muda. Quando o código mudar, corrija a regra no mesmo PR.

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

Nenhum plugin é necessário. A skill `segunda-opiniao` usa o Codex CLI de quem o tiver instalado e continua opcional: sem ele, a revisão fica com o agente `revisor`. Antes de instalar um, leia o código e verifique se ele executa hooks, comandos de shell ou servidores MCP, porque essas partes rodam com as suas permissões. Confira também a licença. O diretório oficial é `anthropics/claude-plugins-official`, e a própria Anthropic avisa que não garante o comportamento de cada plugin. A opção oficial avaliada como útil é a `frontend-design`, que na consulta de 24/12/2026 continha apenas instruções em Markdown.
