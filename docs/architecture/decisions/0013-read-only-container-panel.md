# ADR 0013 — Painel visual somente leitura para os contêineres da homologação

- Estado: aceito e implantado na homologação em 14/12/2026
- Data: 2026-12-14
- Issue: #501
- Complementa: [ADR 0010](0010-protected-container-management.md)
- Decisão de implantação: José Ernandes (infraestrutura), 14/12/2026

## Contexto

O ADR 0010 descartou expor o socket do Docker a um console e adotou comandos
fixos por sudo, acessados com identidade individual pelo OCI Bastion. A CLI
consulta o estado, resume o log do backend e reinicia somente o frontend. Ela já
foi implantada e ensaiada na #501.

O barema da Unidade 2 pede uma plataforma visual de gerenciamento, como
Portainer, Dockge ou Dockhand. A CLI cobre a operação, mas não oferece essa
visualização. Era preciso adicionar a interface sem reabrir o risco que motivou
o ADR 0010: o controle do Docker equivale ao controle do host.

## Decisão

Implantar o **Dockhand** como painel **somente leitura**, ligado apenas ao
loopback da VM, atrás de um **proxy do socket Docker** que nega toda operação
de escrita. A única ação de escrita continua sendo
`/usr/local/sbin/cav-container-restart-frontend`, da CLI restrita.

| Camada                 | Controle                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| Rede                   | VM sem IP público; painel publicado só em `127.0.0.1:3900`; proxy em rede Docker `internal`.   |
| Acesso                 | Sessão individual no Bastion e túnel SSH local; sem regra no Load Balancer, WAF ou NSG.        |
| Autenticação do painel | Conta individual no Dockhand; sessão de 1 h; bootstrap fecha a janela sem autenticação.        |
| API do Docker          | Socket montado `:ro` só no proxy; `POST=0`, `EXEC=0`; somente GET de inventário, logs e stats. |
| Arquivos e processos   | Regras explícitas negam `archive`, `export`, `attach`, `exec`, `..` e exportação de imagens.   |
| Imagens                | Fixadas por digest; Trivy sem HIGH/CRITICAL corrigível em 14/12/2026.                          |
| Recursos               | Limites de 384 MiB e 64 MiB de memória e de PIDs; projeto Compose separado (`cav-mgmt`).       |

## Alternativas avaliadas em 14/12/2026

1. **Portainer CE LTS.** A varredura do digest `5511b5ce…` encontrou 5 HIGH
   corrigíveis, e o #864 já registrava o mesmo bloqueio. A edição CE também não
   oferece papel somente leitura. Foi rejeitado.
2. **Dockge.** Exige um diretório de stacks gravável e oferece terminal, o que
   contraria o objetivo de somente leitura. Foi rejeitado.
3. **Dockhand.** Não teve HIGH/CRITICAL corrigível, aceita `DOCKER_HOST` por
   TCP (o que viabiliza o proxy), roda sem root e mantém os dados localmente. A
   licença BUSL-1.1 é gratuita para homologação e para instituições de ensino.
   Foi escolhido.

## Consequências

- O avaliador e os mantenedores visualizam os contêineres, a saúde, os logs e
  as métricas no navegador, sem nova superfície pública.
- Os botões de ação do Dockhand falham, porque o proxy responde 403. Isso é
  esperado e está documentado no runbook.
- Os segredos montados em `/run/secrets` não podem ser lidos pelo painel. O
  ensaio confirmou o vazamento pelo `GET /archive` antes da regra e o bloqueio
  depois dela.
- Os logs exibidos são os logs estruturados do backend, que já passam por
  redação. O painel não exporta nem envia dados ao fornecedor.
- Cada nova versão do proxy exige revisar o template do HAProxy, que deriva do
  template oficial do digest fixado.
- Uma falha do painel não afeta a aplicação: o projeto é separado e o painel
  pode ser removido com `docker compose -p cav-mgmt down`.

## Riscos residuais

- O Dockhand guarda contas e sessões no volume `cav-mgmt_dockhand-data`. Ele
  não guarda segredo da aplicação. A perda do volume exige refazer o bootstrap.
- A inspeção de contêiner (`GET /containers/{id}/json`) devolve `Config.Env`.
  A auditoria de 14/12/2026 mostrou que o backend recebe somente caminhos de
  arquivo. O PostgreSQL em execução, porém, ainda carrega `POSTGRES_PASSWORD`
  literal, herdado de uma criação anterior ao uso de `_FILE`. Por isso, o proxy
  nega a inspeção por padrão (`DENY_INSPECT=1`). Nesse modo, o painel mostra
  lista, estado, saúde, estatísticas e processos. A visualização de logs fica
  indisponível, porque o Dockhand inspeciona o contêiner antes de ler o log. Os
  logs continuam disponíveis pelo resumo da CLI restrita.
- A inspeção só deve ser liberada (`CAV_MGMT_DENY_INSPECT=0`) depois de duas
  condições: o PostgreSQL ser recriado somente com `POSTGRES_PASSWORD_FILE`
  (previsto na ativação do arquivamento de WAL da #312) e a auditoria de
  ambiente do runbook passar para todos os contêineres. Qualquer novo segredo
  por variável de ambiente deve ser recusado na revisão.
- Um operador com conta no painel e acesso ao Bastion vê os logs de todos os
  contêineres. O acesso continua restrito aos responsáveis pela infraestrutura.
