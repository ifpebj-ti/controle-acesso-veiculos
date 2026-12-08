# Pré-verificação da promoção v0.7.0

Consulta de 08/12/2026. A tag `v0.7.0` aponta para `005021b`. A comparação
foi feita com a fonte da v0.6.1, `2d2cd0b`. O
[pipeline da tag](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/48169931351)
é a referência para o resultado final da publicação. Esta evidência cobre
a preparação local e deve acompanhar o
[runbook de deployment](../operations/versioned-container-deployment.md).

## Conferido antes da promoção

| Verificação                      | Resultado                                                                                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migrations e Compose de produção | Sem diferenças de arquivos entre as duas fontes. Conferir o histórico do banco da VM antes da mudança.                                                                |
| Renderização local do Compose    | `docker compose config` aceitou a configuração de exemplo com `DEPLOYMENT_VERSION=0.7.0`. Frontend e backend resolveram as duas imagens pela versão, sem build local. |
| Exposição                        | Frontend em loopback. Backend e PostgreSQL sem publicação de portas. A imagem PostgreSQL permanece fixada por digest.                                                 |
| Pipeline da tag                  | Validação da tag, quatro scans e smoke de Compose concluídos. Na consulta, a publicação do backend ARM64 ainda rodava.                                                |

## Condições para executar na VM

1. Conferir a release publicada, as atestações e os digests de frontend e
   backend. Validar que os manifests contêm AMD64 e ARM64 e que a VM usa
   a arquitetura esperada.
2. Registrar o estado efetivo da VM, os digests anteriores e o histórico
   de migrations. Verificar o backup e conservar a configuração local
   protegida. Interromper a promoção se o estado observado divergir.
3. Promover a dupla de imagens e conferir prontidão, autenticação,
   renovação de sessão e uma leitura autorizada. Para o CAV-20, a evidência
   de uma resposta de erro controlada deve registrar apenas se os campos
   públicos `traceId` e `correlationId` coincidem com `X-Correlation-ID`.
   O identificador interno permanece nos diagnósticos.
4. Se prontidão, autenticação ou smoke não cumprirem o roteiro, restaurar
   as duas referências anteriores e repetir as verificações. O rollback
   de imagens depende da base compatível conferida antes da operação.

A promoção e o reteste autenticado serão registrados em
[#382](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/382).
