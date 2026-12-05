# Promoção da v0.6.0 na homologação — 05/12/2026

A [release v0.6.0](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.6.0)
foi promovida na VM AMD64. Fonte da release `5eadc7c01dcc8b50d6c6833ff0e5b050d3e1d0a3`.
O [pipeline da tag](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/47473222464)
concluiu builds e scans em AMD64 e ARM64, smoke integrado e publicação. A
proveniência assinada foi conferida para a tag, o commit, o workflow e cada digest.

| Serviço  | Digest OCI fixado no Compose                                              |
| -------- | ------------------------------------------------------------------------- |
| Backend  | `sha256:67de8d9059ec66f12cdddb09cf8476ae5a6c11de2fd0c3eee20e9f6e2e99c236` |
| Frontend | `sha256:abbcfd36b4162b0f2f1e93dc18538168ab067d91e44262fabde52c6e016b4de9` |

## Banco, recuperação e troca das imagens

- A cópia cifrada fora da VM foi restaurada em um PostgreSQL isolado e conferida
  com as 23 migrations anteriores. Após pausar as escritas do backend, o dump
  de corte teve seu catálogo lido e foi cifrado no host. O arquivo cifrado
  foi transferido para fora da VM, conferido por SHA-256 e restaurado em
  PostgreSQL sem rede, com dados em memória. A restauração confirmou os 23 IDs
  do ponto anterior à migration e levou 13,45 s na estação do operador.
- Os dois IDs faltantes eram `20261103160537_AddAccessCorrectionReview` e
  `20261103164228_PreserveAccessClosureActor`. O SQL idempotente revisado foi
  aplicado e a lista final conferiu com os 25 IDs da tag.
- A configuração efetiva do Compose mudou apenas nas duas referências de
  imagem. O contêiner PostgreSQL, as montagens, as opções de segurança, as
  portas e as contagens das tabelas de negócio antes da reabertura foram
  preservados.
- Do início da parada até a verificação do site decorreram 20,13 s. Essa
  medição cobre a promoção, com as imagens já baixadas.
- O rollback de imagens para a `0.5.0` com o schema novo foi ensaiado
  localmente com dados fictícios. O procedimento de retorno ficou preparado
  na VM. A promoção foi concluída sem precisar executá-lo.

## Verificação após a troca

- O login público carregou o módulo `/assets/index-CUQfD-CM.js`. Readiness
  retornou HTTP 200 com TLS 1.3.
- Passaram 50 cenários HTTPS, incluindo acesso administrativo local,
  autorização anônima negada, leitura de solicitações de correção, cookies
  seguros, CSRF, renovação e logout. Os cenários não escreveram dados de
  negócio.
- Passaram os checks HTTP de redirecionamento, frame, referrer, cache e
  recurso ausente.
- O provedor Google continuou habilitado. O login de um titular e a
  homologação acompanhada dos quatro perfis têm evidências próprias. O titular
  compartilhou uma captura do painel autenticado como Porteiro às 07h54, após
  a promoção, e confirmou que a tela foi capturada depois de pressionar F5.
  O ensaio com titular confirma a continuidade da sessão em uma recarga no
  perfil esperado. A identidade e a captura original ficaram fora do registro.
  Os demais perfis e cenários seguem na homologação acompanhada.
- O acesso temporário do Bastion foi encerrado e a regra temporária foi
  removida. A recuperação integral com a segunda operadora e a renovação
  automática do TLS seguem abertas.

Acompanhe a [operação da VM #382](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/382),
a [recuperação #815](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/815)
e a [homologação dos perfis #162](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/162).
