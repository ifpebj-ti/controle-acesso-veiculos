@AGENTS.md

# Claude Code neste repositório

As regras acima valem para qualquer agente. Este arquivo só acrescenta atalhos.

- Mapa de componentes, fluxos e gates: `docs/development/project-map.md`.
- Como criar skills e agentes: `docs/development/claude-code-guide.md`.
- Antes de abrir um PR, use a skill `validar-mudanca`.
- Ao mudar uma tela, use a skill `testar-tela` e olhe as capturas.
- Para juntar PRs pequenos, use a skill `compor-remessa`.
- Em funcionalidade ou mudança de tela, siga a skill `ciclo-equipe`. Quem implementa não aprova.
- Em mudança de risco, peça também a skill `segunda-opiniao`. O Codex aponta; quem conduz confirma.
- Ao publicar uma versão na homologação, siga a skill `promover-homologacao`, com a autorização de José.
- Depois dos merges, use a skill `limpar-ambiente`.
- Agentes que escrevem trabalham em worktrees separadas. Revisores são somente leitura.
- Consulte os checks do GitHub ao publicar e ao encerrar. Não fique aguardando em laço.
- Não inclua atribuição de IA em commits, PRs ou comentários.
