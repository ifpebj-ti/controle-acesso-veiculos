# Promoção da v0.8.0 na homologação — 26/12/2026

A [release v0.8.0](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.8.0)
está em uso na VM AMD64 da homologação (#1099). Fonte:
`4f1ac0945834afdf6075a3d6b1b1aafc8baa04fe`. O
[pipeline da tag](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/52019279757)
concluiu builds e scans em AMD64 e ARM64, smoke integrado e publicação. A
proveniência assinada foi conferida para a tag, o commit e cada digest.

| Serviço  | Digest OCI fixado no Compose                                              |
| -------- | ------------------------------------------------------------------------- |
| Backend  | `sha256:c6206f2c5035d503b2748b855414e4d2f7e0e41e62a6fb3903330573ddb1ca03` |
| Frontend | `sha256:80a16d5c4784cb41a95a1b1a905876e5ea28b2edc1b8d1eda440fb8e1bab5a16` |

## Ensaio

- **Na VM, em cópia sem rede:** o banco da homologação foi copiado e restaurado em
  memória. O SQL levou o esquema de 25 para 31 migrations. Os campos comparados de
  acessos e auditoria ficaram idênticos, e a segunda aplicação não deu erro. A
  cópia foi apagada.
- **Imagens oficiais, em ambiente local com dados fictícios:** login, consultas,
  renovação e encerramento de sessão com os quatro perfis; uma entrada e uma saída
  pelo Porteiro.

## Troca

- Não havia motorista com viagem aberta duplicada nem viagem em aberto.
- O backup cifrado fora da VM foi publicado antes da parada. O dump de corte foi
  restaurado em banco isolado, com contagens iguais às do banco em uso.
- A configuração efetiva do Compose mudou só nas duas imagens. O PostgreSQL não foi
  recriado.
- Foram **17 segundos** entre a parada da API e a prontidão pública.
- As contagens de acessos, auditoria, contas, viagens e pessoas eram iguais antes e
  depois da migração.
- A volta para a v0.7.4 ficou preparada e não foi usada. A lista de arquivos dela foi
  conferida pelo hash dos contêineres que estavam em uso.

## Verificação após a troca

- Prontidão, página, arquivos da tela e quatro cabeçalhos de segurança.
- Quatro consultas anônimas negadas com 401.
- Login Google habilitado; o início leva ao Google com o endereço público de retorno.
- Nenhum erro nos logs dos dois serviços. Publicação de logs e temporizadores ativos.
- Certificado válido até 15/03/2027, com a verificação diária em funcionamento.

O acesso temporário ao Bastion foi removido, e a lista de permissão voltou à anterior.

## Não verificado na homologação

- **Entrar com conta e senha.** As contas fictícias guardadas na VM respondem 401
  desde antes da troca. As senhas não foram redefinidas. Falta o Administrador entrar.
- **Login Google até o fim**, com os titulares (#699, #593 e #448).
- **Registro de entrada, viagem e evento** na homologação. Foram exercitados só nos
  ambientes isolados.
- Aparelhos físicos e leitor de tela.
