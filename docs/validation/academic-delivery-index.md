# Evidências para a apresentação final

A conferência inicial de 04/12/2026 preserva o marco acadêmico. A atualização prepara a demonstração final. As seções
15.1 e 15.2 do documento de entregas definem os marcos. As seções 17.1 e 17.2
detalham o acompanhamento. Este índice aponta as fontes e os itens ainda abertos.

## Conferência da entrega em 09/12/2026

- **Código integrado:** a `main` conferida está em `0d610f6`. Inclui o
  tratamento de resultados de acessos em aberto após negativa de autorização
  (#915), incorporado depois do commit da v0.7.1.
- **Release publicada:** a
  [v0.7.1](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.7.1)
  corresponde à fonte `3546285`. A
  [esteira da versão](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/48215348759)
  concluiu o smoke, os scans e a publicação. Os manifestos no GHCR
  incluem Linux AMD64 e ARM64 para frontend e backend.
- **Frota:** a composição local `7c0957c` dos PRs #918 e #920 passou em
  1.061 testes de frontend. A cobertura global dessa execução foi 93,99% de
  linhas e 85,24% de ramificações. A evidência de 90% nos fluxos críticos
  segue na [#499](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/499).
- **Hospedagem:** a última implantação identificada segue como v0.6.1
  (`2d2cd0b`). A consulta atual ao endpoint público de provedores retornou
  HTTP 200 e Google habilitado. O acesso administrativo à VM não foi
  restabelecido nesta conferência.
- **Segurança:** a consulta de 09/12 ao GitHub retornou zero alertas abertos
  em Dependabot e Code Scanning. O indicador de Code Quality e o reteste
  na VM exigem suas próprias evidências.
- **Aceite dos candidatos:** correções e auditoria (#613/#645/#857) usam
  frontend `b57c4d6` e backend `2d3914f`. Foto Google (#859) usa frontend
  `9dac0bd` e backend `7ff899b`. As duas composições têm smoke HTTPS local
  registrado. Em 09/12, passaram 104 testes focados de frontend e 24 testes
  de integração da API com PostgreSQL descartável, executados separadamente
  nos SHAs de correções e auditoria. O ensaio compartilhado depende de
  endereços verificados e
  contas de teste. A foto depende também do callback e da flag no candidato.
- **Segunda Unidade:** o [checklist de 35 itens](unit-2-checklist-2026-12-01.md)
  permanece em 22 atendidos, 12 parciais e 1 pendente (80,0%). O tempo de
  recuperação independente é 6 min 11 s. A perda de dados continua
  indeterminada.

## Conferência da entrega em 08/12/2026

- **Código integrado:** a main `06ce4aa` contém a restrição de leitura
  da auditoria do Transporte (#877), a configuração de coleta de logs
  (#846) e a atualização do contrato e roteiro de relatórios (#901).
  A [matriz de relatórios](../development/administrative-report-contract.md)
  descreve as permissões da API e a interface atual.
- **Release e hospedagem:** a
  [v0.7.0](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.7.0)
  foi publicada a partir de `005021b`, com imagens AMD64 e ARM64. A última
  implantação identificada é a v0.6.1 (`2d2cd0b`).
  [Pré-verificação e rollback](release-070-promotion-preflight.md).
- **Evidências revisadas:** [relatório do professor](professor-security-retest-v061.md),
  [cobertura](../development/test-coverage.md),
  [recuperação](../operations/homologation-recovery-exercise.md),
  [observabilidade](../operations/observability.md) e
  [roteiro de homologação de relatórios](administrative-report-homologation.md).
  Os documentos registram o que foi integrado, o que foi observado e as
  validações operacionais que ainda faltam.

## Histórico da demonstração na v0.6.1

- [Homologação HTTPS](https://dat.ernandescosta.me/login) e
  [release v0.6.1](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.6.1)
  correspondem à fonte `2d2cd0b`. A main verificada em 07/12 é `fdaa9f9`,
  que inclui as atualizações Dependabot #871 (testes .NET), #872 (npm) e
  #873 (imagem-base Nginx). Confira a
  [CI de contêineres da main](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/47882690336).
- O painel de Transporte, o menu lateral recolhível, o seletor de tema,
  o ajuste dos cards e os filtros recolhíveis já foram incorporados pelos
  PRs #865, #866, #867, #868 e #870. Os checks da
  [CI frontend](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/47931036698)
  e da
  [CI de contêineres](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/47931036705)
  passaram na main. A versão pública continua na v0.6.1.
- O [guia rápido v0.6.1](homologation-v061-quick-guide.md) descreve os quatro
  perfis, o fluxo a demonstrar e onde coletar os resultados.
- Raíssa relatou aprovação dos quatro roteiros individuais na v0.6.1,
  incluindo recarga e logout. Transporte confirmou a saída e o bloqueio da
  rota direta de entrada. Também passou o fluxo de Porteiro por teclado e a
  navegação em largura móvel emulada no Brave. Restam no roteiro de aceite
  os recortes de sequência de pico, turno e frota e a validação com os
  responsáveis. [Resultados dos perfis](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162#issuecomment-7495155666)
  e [resultado de acessibilidade](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162#issuecomment-7495483706).
- Raíssa concluiu o [ensaio independente em 6 min 11 s](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/815#issuecomment-7497325895).
  Git, Wiki, banco e aplicação foram restaurados em seu notebook. Passaram
  prontidão, login, leitura, nova gravação fictícia e auditoria. A meta de
  60 minutos foi atendida. A perda de dados segue indeterminada.
- Na avaliação ponderada de 35 itens, o exercício com uma segunda operadora
  elevou a estimativa de 75,7% para 77,1%. A comprovação da automação de tag,
  release e changelog eleva o índice a 78,6%. São 21 itens atendidos,
  13 parciais e 1 pendente. A base da estimativa inclui o
  [complemento de observabilidade em revisão](https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/846).
  Permanecem abertos o aceite completo dos fluxos, o recorte de cobertura,
  a observabilidade na OCI e a plataforma protegida.

## Unidade 1

| Grupo                                     | Evidência para apresentar                                                                                                                                                                               | Conferência final                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Visão, concorrência, backlog e requisitos | [Mapa da Unidade 1](unit-1-readiness.md), Wiki e GitHub Projects                                                                                                                                        | Abrir as fontes com uma conta que tenha acesso ao Project. Levar um exemplo de issue com aceite e uma evidência de review semanal. |
| Arquitetura, modelo de dados e protótipo  | [Mapa da Unidade 1](unit-1-readiness.md) e [revisão arquitetural](architecture-and-homologation-2026-11-30.md)                                                                                          | Explicar o caminho navegador, API e PostgreSQL. Identificar a versão usada na demonstração.                                        |
| Segurança                                 | [Modelo de ameaças](../security/threat-model.md), [práticas seguras](../security/secure-development-guide.md) e [Dependabot](https://github.com/ifpebj-ti/controle-acesso-veiculos/security/dependabot) | Confirmar os alertas abertos no dia da apresentação e levar o scan da imagem correspondente à versão demonstrada.                  |
| Containers, operação e CI/CD              | [README](../../README.md), [CI/CD](../development/ci-cd.md) e [deploy versionado](../operations/versioned-container-deployment.md)                                                                      | Mostrar lint, build, testes, scans, publicação no GHCR e suporte AMD64/ARM64 nos checks da versão escolhida.                       |

## Unidade 2

Use a [matriz de 17 marcos](unit-2-readiness.md) em conjunto com o
[checklist de 35 itens](unit-2-checklist-2026-12-01.md).
Os dois levantamentos têm critérios e granularidades diferentes.

| Grupo                            | Evidência existente                                                                                                                                                                                                                            | Para completar                                                                                                                                                                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estratégia de testes e cobertura | [Testes, cobertura e gates](../development/test-coverage.md)                                                                                                                                                                                   | Consolidar a medição dos fluxos críticos. O PDF consultado pede 70% nas seções 15.2 e 17.2. O checklist repassado à equipe pede 90%. Apresentar ambos e trabalhar com o alvo mais exigente até confirmar qual versão rege a avaliação. |
| Manual de uso e aceite           | [Manual na Wiki](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Manual-de-Uso), [roteiro dos quatro perfis](backend-mvp-homologation.md) e [homologação #162](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162)    | Percorrer as telas demonstradas, registrar ambiente e resultado por perfil e conferir se o manual descreve a versão usada.                                                                                                             |
| Rastreabilidade                  | [História #820](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/820), [PR #821](https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/821) e [checks](https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/821/checks) | Acrescentar o registro da demonstração na versão que inclui o alerta de mototáxi.                                                                                                                                                      |
| Code Quality                     | [Standard findings](https://github.com/ifpebj-ti/controle-acesso-veiculos/security/quality). Em 04/12, a API mostrou duas notes de Reliability e nenhum achado de Maintainability.                                                             | A seção 15.2 pede ambos acima de Good. Confirmar a classificação no scan da main após corrigir os achados.                                                                                                                             |
| Publicação e implantação         | [Changelog](../../CHANGELOG.md), [releases](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases) e [registro da promoção 0.5.0](release-050-rollout-2026-11-18.md)                                                                  | Identificar release, fonte, imagens escaneadas e versão da VM no dia do ensaio. Registrar a diferença se os dois ambientes estiverem em versões distintas.                                                                             |
| Segurança e privacidade          | [Central de segurança](../security/README.md) e [retenção e continuidade](../operations/data-retention-and-continuity.md)                                                                                                                      | Conferir vulnerabilidades, triagem de bugs críticos e escopo dos dados da demonstração.                                                                                                                                                |
| Operação e recuperação           | [Exercício #815](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/815) e [gestão de containers #501](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/501)                                                             | Registrar a recuperação pelo segundo operador, os tempos e a disponibilidade da plataforma de gestão.                                                                                                                                  |
| Observabilidade e carga          | [Observabilidade #500](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/500) e [ensaio k6 #502](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/502)                                                                  | Demonstrar métrica, log e trace do ambiente avaliado. Registrar a janela autorizada de carga, resultados e gargalos observados.                                                                                                        |

Para cada evidência acrescentada, informe **data, versão ou SHA, ambiente,
resultado e link**. Preserve as atas e testes anteriores com seus snapshots.
