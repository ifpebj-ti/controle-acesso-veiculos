# Acompanhamento do relatório de segurança na v0.6.1

A referência é a matriz sanitizada dos 28 achados da avaliação externa. A
release de homologação é a [v0.6.1](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.6.1),
fonte `2d2cd0b`. A main consultada em 08/12/2026 estava em `8da7731`.
Os estados abaixo indicam evidências técnicas da equipe e o trabalho que resta
para a avaliação independente. [Matriz histórica](professor-delivery-security-status-2026-11-15.md).

## Achados e evidências

| Achado | Estado técnico e continuidade                                                                                                                  |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| CAV-01 | Revogação de sessão instalada e exercitada na promoção. Reteste independente pendente.                                                         |
| CAV-02 | Pesquisa literal com regressões e evidências anteriores. Revalidar filtros novos no reteste.                                                   |
| CAV-03 | Contenção da alteração de veículos vinculados. Snapshot histórico integral e tratamento de legados permanecem pendentes.                       |
| CAV-04 | Disponibilidade após falhas de login e recuperação precisam de validação coordenada na [#727][727].                                            |
| CAV-05 | Limites efetivos da aplicação e da borda ainda precisam de confirmação conjunta na [#727][727].                                                |
| CAV-06 | Pausa para falhas de confirmação é candidata no [#847][847]. Faltam ensaio de disponibilidade HTTPS/WAF e revisão da migração.                 |
| CAV-07 | Reativação Local implementada. Revalidar procedimento de recuperação e entrega de credencial com o avaliador.                                  |
| CAV-08 | Backend de solicitação e decisão integrado. Interface [#613][613] aguarda fluxo HTTPS com duas contas distintas.                               |
| CAV-09 | Paridade de Portaria e Vigilância definida. Roteiros individuais passaram na [#162][162]. A observação operacional das correções segue aberta. |
| CAV-10 | Auditoria protegida. Catálogo operacional de Transporte é candidato no [#877][877]. Minimização dos textos livres requer revisão própria.      |
| CAV-11 | `no-store` exercitado em rotas protegidas na promoção. A consulta pública de dezembro cobre apenas prontidão e provedores.                     |
| CAV-12 | Prontidão pública saudável na consulta. Limites e custo operacional ainda precisam de avaliação.                                               |
| CAV-13 | O logout possui controle CSRF. O custo e os limites para tráfego anônimo continuam em avaliação.                                               |
| CAV-14 | Validação de datas extremas incorporada e exercitada anteriormente. Reteste independente pendente.                                             |
| CAV-15 | Validação de NUL incorporada nos caminhos revisados. Reteste independente e regressões nos campos novos seguem aplicáveis.                     |
| CAV-16 | Correlação interna gerada pelo servidor no [#845][845], incluído na v0.6.1. Verificações pós-promoção registradas.                             |
| CAV-17 | A resposta pública de `/api` levou a `/api/` por 308 na mesma origem HTTPS, em 08/12.                                                          |
| CAV-18 | Backend preserva estado original e trata decisões concorrentes. Aceite integrado da interface continua no [#613][613].                         |
| CAV-19 | Projeto atual do login local exige avaliação específica do risco de CSRF. A evidência desta rodada é somente de rotas públicas de leitura.     |
| CAV-20 | O identificador técnico de erro permanece no contrato. A política de exposição de identificadores ainda pede decisão.                          |
| CAV-21 | O reteste anterior confirmou 404 para estáticos ausentes. O status das rotas SPA desconhecidas continua em avaliação.                          |
| CAV-22 | Um único `X-Frame-Options: DENY` nas quatro respostas públicas consultadas em 08/12.                                                           |
| CAV-23 | O login retornou `no-cache` em 08/12. Use a evidência anterior para assets versionados.                                                        |
| CAV-24 | WAF aplicado. Falta confirmar limites e respostas efetivas por camada nos cenários do relatório.                                               |
| CAV-25 | Validação de entrada do login diferenciada no [#845][845], incluído na v0.6.1. Verificações pós-promoção registradas.                          |
| CAV-26 | Quatro perfis exercitados na v0.6.1. Transporte consultou e registrou saída, com entrada bloqueada. Aceite operacional segue na [#162][162].   |
| CAV-27 | As quatro rotas consultadas devolveram um único `Referrer-Policy: no-referrer` em 08/12.                                                       |
| CAV-28 | Credencial temporária e desativação preservam controles anteriores. Entrega, finalidade e retenção seguem sob governança institucional.        |

## Consulta pública de 08/12/2026

O [verificador de TLS](../operations/public-tls-verification.md) registrou
TLS 1.3 e prontidão HTTP 200 às 17h37 de Fortaleza. O certificado se
encontrava válido até 24/01/2027, às 20h55 UTC. A automação da renovação
continua na #509.

A consulta GET de `/login`, `/api`, `/api/health/ready` e
`/api/auth/providers` confirmou HSTS, `DENY` e `no-referrer` nesses quatro
caminhos. Prontidão e provedores devolveram `no-store`, e a descoberta
indicou Google habilitado. A revisão do GitHub encontrou zero alertas
abertos em Dependabot e Code Scanning na hora da consulta. O teste foi
pontual e sem autenticação. A revisão de sessões, limites e imagens da
hospedagem exige evidências próprias.

[Promoção e verificações da v0.6.1](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/382) ·
[Resultados dos quatro perfis](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162#issuecomment-7495155666).

[162]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162
[613]: https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/613
[727]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/727
[845]: https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/845
[847]: https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/847
[877]: https://github.com/ifpebj-ti/controle-acesso-veiculos/pull/877
