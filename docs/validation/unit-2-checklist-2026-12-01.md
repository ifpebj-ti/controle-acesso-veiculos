# Checklist da Segunda Unidade — 01/12/2026

Avaliação do checklist de 35 linhas fornecido pela equipe, com as repetições
mantidas. **Atendido** indica evidência suficiente para a linha. **Parcial**
indica entrega incompleta ou evidência restrita. **Pendente** indica evidência
obrigatória ausente. Este levantamento complementa a
[matriz consolidada de 17 critérios](unit-2-readiness.md). Os totais das duas
réguas não são diretamente comparáveis.

**Resumo:** 18 atendidos, 14 parciais e 3 pendentes. Com peso de 0,5 para parcial, o índice é 71,4%.

Fonte do código verificada: main 71336b4. Release publicada: v0.5.1. O
frontend público servia o bundle identificado na implantação 0.5.0, com login
HTTP 200 e readiness saudável. Resultados de CI, release e host são evidências
de etapas distintas.

## Processo

| Item                                                  | Estado   | Evidência ou próximo passo                                                                                                                                      |
| ----------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evolução contínua nas sprints                         | Atendido | [Histórico da main][main] e [changelog][changelog].                                                                                                             |
| Review semanal com demonstração                       | Parcial  | Há [reviews documentadas](weekly-review-2026-11-11.md); consolidar as atas, a demo e o feedback das semanas restantes.                                          |
| Releases registradas                                  | Atendido | [Releases publicadas][releases].                                                                                                                                |
| Changelog atualizado                                  | Atendido | [Changelog][changelog], incluindo o trabalho posterior à v0.5.1 em Unreleased.                                                                                  |
| Funcionalidades ligadas a issues, PRs, testes e demos | Parcial  | Há precedentes e registros de CI; faltam demos para os fluxos mais recentes. Ver [revisão arquitetural e roteiro](architecture-and-homologation-2026-11-30.md). |

## Engenharia de Software

| Item                                                   | Estado   | Evidência ou próximo passo                                                                                                                                                     |
| ------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Estratégia de testes concluída                         | Parcial  | CI, testes de integração e [evidências de cobertura](../development/test-coverage.md); recorte crítico e ensaios operacionais abertos.                                         |
| Manual de uso concluído                                | Parcial  | [Manual de Uso na Wiki][manual]; completar revisão com os quatro perfis e novas telas após integração.                                                                         |
| Critérios de aceite das principais histórias validados | Parcial  | Evidências técnicas existentes; homologação humana dos quatro perfis na [#162][162].                                                                                           |
| Cadeia story → PR → testes → pipeline → demo           | Parcial  | Testes e CI rastreados. Acrescentar evidência da demo às histórias prioritárias.                                                                                               |
| Demonstração integrada de ponta a ponta                | Atendido | A [implantação 0.5.0](release-050-rollout-2026-11-18.md) cobre fluxos principais do MVP. A revisão auditada posterior segue com interface candidata no [#613][613].            |
| Responsividade e elementos de acessibilidade           | Atendido | O frontend possui esses recursos. Revisões por tela/dispositivo continuam, inclusive no [#777][777].                                                                           |
| Tags, releases e changelog automatizados               | Parcial  | [Workflow de publicação][publication] valida tag e publica release a partir de seção revisada do changelog. A criação da tag e a revisão do conteúdo ainda têm etapas humanas. |

## Segurança

| Item                                                     | Estado   | Evidência ou próximo passo                                                                                                                                   |
| -------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cobertura mínima de 90% em componentes e fluxos críticos | Parcial  | No [#811][811], Application obteve 91,82% de linhas e 90,70% de ramificações na CI Linux. Completar a matriz de fluxos críticos na [#499][499].              |
| Sem bugs críticos                                        | Parcial  | CI da main verificada e readiness disponível. Registrar triagem e aceite dos fluxos críticos antes de fechar o item.                                         |
| Sem vulnerabilidades críticas                            | Pendente | [Alerta crítico #11][alert] aberto na ferramenta de dependências. [#814][814] propõe atualização; confirmar baixa do alerta e novo scan da imagem candidata. |
| SSL configurado                                          | Atendido | HTTPS válido em [homologação][host]. Automação de renovação em [#509][509].                                                                                  |
| Domínio configurado                                      | Atendido | [Endereço de homologação][host] resolvendo e respondendo.                                                                                                    |
| Proxy reverso configurado                                | Atendido | A borda encaminha a [prontidão da API][health]; [evidência da política HTTP](edge-referrer-policy-2026-11-18.md).                                            |
| Cuidados mínimos de LGPD e dados sensíveis documentados  | Atendido | [Política de retenção e continuidade](../operations/data-retention-and-continuity.md). Validação institucional do tratamento permanece separada.             |

## Infraestrutura

| Item                                            | Estado   | Evidência ou próximo passo                                                                                                                                                             |
| ----------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aplicação em VM na nuvem                        | Atendido | [Implantação em OCI](release-050-rollout-2026-11-18.md) e [aplicação pública][host].                                                                                                   |
| Aplicação conteinerizada na VM                  | Atendido | [Implantação com Compose](release-050-rollout-2026-11-18.md) e imagens fixadas por digest.                                                                                             |
| Plataforma de gerenciamento disponível          | Pendente | [#501][501]; guia preparado, plataforma disponível aos operadores ainda sem comprovação.                                                                                               |
| Guia de deploy concluído e atualizado           | Atendido | [Guia de deploy versionado](../operations/versioned-container-deployment.md), [notas da v0.5.1][releases] e [roteiro de recuperação](../operations/homologation-recovery-exercise.md). |
| Observabilidade com métricas básicas disponível | Atendido | OCI Monitoring retornou 7 amostras de CPU e 7 de memória, com último ponto às 15h45 de 01/12 (Brasília). Métricas da aplicação e alertas seguem na [#500][500].                        |
| Logs da aplicação disponíveis                   | Parcial  | Compose configura rotação. A consulta OCI encontrou log de WAF habilitado, sem coleta de stdout da aplicação comprovada.                                                               |
| Traces disponíveis                              | Pendente | A consulta no compartimento não retornou domínio APM. Confirmar ingestão de traços e consulta na [#500][500].                                                                          |
| Teste de carga com k6 executado                 | Parcial  | [Ensaio local](k6-local-baseline-2026-11-13.md) com 975 requisições. Medição na OCI em [#502][502].                                                                                    |
| Análise básica de gargalos realizada            | Parcial  | O ensaio local tem métricas; falta correlacionar desempenho e recursos no ambiente público.                                                                                            |
| Sugestões de melhoria registradas               | Atendido | [Revisão arquitetural e roteiro](architecture-and-homologation-2026-11-30.md) e issues vinculadas.                                                                                     |
| Sistema implantado e acessível                  | Atendido | [Login público][host] e [API pronta][health] verificados em 01/12.                                                                                                                     |

## Repositório e operação

| Item                                               | Estado   | Evidência ou próximo passo                                                                                        |
| -------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| Releases criadas                                   | Atendido | [Releases publicadas][releases].                                                                                  |
| Tags criadas                                       | Atendido | [Tags do repositório][tags].                                                                                      |
| Changelog atualizado                               | Atendido | [Changelog][changelog].                                                                                           |
| Documentação final revisada                        | Parcial  | Revisão recente de arquitetura e operação; falta conferência final com as evidências da avaliação.                |
| Equipe sabe subir, reiniciar, validar e demonstrar | Parcial  | Procedimentos versionados. Registrar exercício acompanhado com um segundo operador e tempo medido na [#815][815]. |

Os três bloqueios de evidência mais imediatos são fechar o alerta crítico,
preparar a recuperação de 60 minutos e comprovar a operação na OCI. O ensaio
de recuperação tem critérios próprios na [#815][815].

## Complemento de 04/12/2026

**Estado atualizado:** 18 atendidos, 15 parciais e 2 pendentes. O índice passou
de 71,4% para **72,9%** com a mesma régua. A tabela acima preserva a fotografia
de 01/12.

- **Sem vulnerabilidades críticas · Parcial.** A consulta de 04/12 retornou zero
  alertas abertos em Dependabot e Code Scanning. Isso resolve a pendência dos
  alertas da tabela de 01/12. O scan atualizado das imagens efetivamente
  implantadas ainda deve ser associado à evidência deste item.
- **Equipe sabe operar · Parcial.** Houve nova recuperação local em 21,18 s
  com dados fictícios. Raíssa foi confirmada como segunda operadora. Faltam
  abertura da cópia em outro equipamento e recuperação cronometrada na [#815][815].
- **Rastreabilidade · Parcial.** O alerta visual de mototáxi tem
  [história #820](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/820),
  [PR #821 com testes e checks](https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/821/checks)
  e commit de integração b1f8e8e. A demonstração no ambiente atualizado ainda
  precisa de registro.
- **Pendências integrais.** Plataforma de gerenciamento disponível ([#501][501])
  e traces disponíveis ([#500][500]). A coleta de logs da aplicação e o k6 em
  homologação continuam parciais. O aceite dos quatro perfis segue na [#162][162].

## Complemento de 05/12/2026

**Estado atualizado:** 19 atendidos, 14 parciais e 2 pendentes. O índice pela
mesma régua de 35 itens passou de 72,9% para **74,3%**.

- **Sem vulnerabilidades críticas · Atendido no recorte verificado.** Os dois
  digests ativos na homologação correspondem a imagens que passaram no gate de
  vulnerabilidades críticas do pipeline da tag. A consulta do dia também
  retornou zero alertas abertos no Dependabot e no Code Scanning. O resultado
  corresponde aos artefatos e às bases consultadas em 05/12.
  [Evidência da versão implantada](release-060-rollout-2026-12-05.md).
- **Equipe sabe operar · Parcial.** Backup recente, recuperação isolada do
  banco e rollback de imagens foram validados pelo operador principal. O
  ensaio integral com a segunda operadora continua na [#815][815].
- **Aceite e rastreabilidade · Parciais.** A versão nova passou nos cenários
  HTTPS automatizados. A execução acompanhada dos quatro perfis e a demo com
  registro da história de mototáxi continuam pendentes.

## Complemento de 06/12/2026

**Balanço técnico:** 19 atendidos, 15 parciais e 1 pendente. Na régua
ponderada de 35 itens, o índice fica em **75,7%**.

- **Traces disponíveis · Parcial.** A v0.6.1 exportou traces e métricas
  por OTLP em rede isolada, com evidência de privacidade e prontidão
  durante falha do collector. A confirmação da ingestão na OCI segue
  aberta. [Ensaio](../operations/observability.md).
- **Plataforma de gerenciamento · Pendente.** A inspeção pelo Bastion e o
  reinício seletivo local passaram. A imagem candidata do painel teve
  achados altos corrigíveis e não está aprovada para implantação.
  A evidência de operação pelo painel continua em [#501][501].
- **Aceite, recuperação e cobertura · Parciais.** A repetição local com
  as imagens arquivadas da v0.6.1 passou para os quatro perfis pela API.
  A recuperação fictícia cronometrada levou 23,25 s com artefatos
  preparados. As rodadas com titulares e segunda operadora seguem
  em [#162][162] e [#815][815]. O recorte crítico de frontend continua
  abaixo da meta em ramificações, conforme a [#499][499].

## Balanço para a apresentação final

**Estado atualizado:** 20 atendidos, 14 parciais e 1 pendente. A mesma régua
de 35 itens, com peso de 0,5 para cada parcial, resulta em **77,1%**.
A tabela inicial preserva a fotografia de 01/12.

- **Equipe sabe operar · Atendido.** A segunda operadora recuperou Git, Wiki,
  PostgreSQL e a aplicação em outro computador, em 6 min 11 s. Passaram a
  prontidão, o login administrativo, a leitura, a gravação e a auditoria.
  A perda de dados segue indeterminada. [Evidência do ensaio](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/815#issuecomment-7497325895).
- **Traces disponíveis · Parcial.** A exportação OTLP foi exercitada em
  ambiente local. Ainda faltam ingestão, consulta e operação com alertas na
  OCI. A configuração candidata de coleta de logs está em [#846](https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/846).
- **Aceite dos fluxos · Parcial.** Os quatro perfis passaram nos roteiros
  individuais pela v0.6.1. Restam sequência de pico, passagem de turno, frota
  e validação com os responsáveis. [Evidência dos quatro perfis](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162#issuecomment-7495155666).
- **Teste de carga e gargalos · Parciais.** O perfil baixo do k6 fez 63
  requisições a uma pilha isolada na VM, com p95 de 42,32 ms e zero falhas.
  Restam o trajeto público com WAF, os demais perfis e a análise de capacidade.
  A evidência da linha de base está na [#502][502].
- **Plataforma de gerenciamento · Pendente.** Validação da operação e dos
  controles de acesso na OCI ainda vinculada à [#501][501].

## Evidência de automação de release em 08/12/2026

**Estado atualizado:** 21 atendidos, 13 parciais e 1 pendente, ou **78,6%**
pela mesma régua de 35 itens. A evidência completa o critério de tags,
releases e changelog automatizados.

- A preparação gera uma seção versionada a partir de `Unreleased`. A
  [verificação da proposta v0.7.0](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/48168703931)
  validou changelog e notas revisadas.
- Após a revisão e o merge da proposta v0.6.1, a
  [automação de tag](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/47548694211)
  concluiu a criação da tag e disparou o pipeline da versão.
- A [publicação v0.6.1](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/47548709005)
  ocorreu após os scans e a verificação dos manifestos AMD64 e ARM64.
  A revisão humana das notas antecede a automação. A promoção na VM
  segue um procedimento próprio e os critérios operacionais continuam abertos.

## Revisão final dos documentos em 08/12/2026

**Estimativa atualizada:** 22 atendidos, 12 parciais e 1 pendente. Com
peso de 0,5 por parcial, o índice técnico é **80,0%**.

O critério **Documentação final revisada** passa a atendido nesta revisão
técnica. A conferência abrangeu o README, o changelog, o índice, o checklist,
os guias da demonstração e implantação, o contrato e roteiro de relatórios,
segurança, cobertura, recuperação e observabilidade. A
[conferência da entrega](academic-delivery-index.md#conferência-da-entrega-em-08122026)
registra as fontes e separa os estados de integração, publicação e
implantação.

A revisão mantém abertas a homologação do manual com os perfis, a promoção
da v0.7.0 e a validação de logs e traces na OCI. A estimativa usa a régua
técnica da equipe e permanece sujeita à avaliação acadêmica.

[main]: https://github.com/ifpebj-ti/controle-acesso-veiculos/commits/main/
[changelog]: ../../CHANGELOG.md
[releases]: https://github.com/ifpebj-ti/controle-acesso-veiculos/releases
[tags]: https://github.com/ifpebj-ti/controle-acesso-veiculos/tags
[manual]: https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Manual-de-Uso
[publication]: https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/46460939802
[host]: https://dat.ernandescosta.me/login
[health]: https://dat.ernandescosta.me/api/health/ready
[162]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162
[499]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/499
[500]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/500
[501]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/501
[502]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/502
[509]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/509
[613]: https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/613
[777]: https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/777
[811]: https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/811
[814]: https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/814
[815]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/815
[alert]: https://github.com/ifpebj-ti/controle-acesso-veiculos/security/dependabot/11
