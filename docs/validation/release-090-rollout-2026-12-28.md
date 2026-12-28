# Promoção da v0.9.0 na homologação — 28/12/2026

A [release v0.9.0](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.9.0)
está em uso na VM AMD64 da homologação (#1145). Fonte:
`8bcc4b989afd9bfc38244a97ce398025b59acec0`. O
[pipeline da tag](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/52220446740)
concluiu builds e scans em AMD64 e ARM64, smoke integrado e publicação. A proveniência
assinada foi conferida para a tag, o commit e cada digest.

| Serviço  | Digest OCI fixado no Compose                                              |
| -------- | ------------------------------------------------------------------------- |
| Backend  | `sha256:3ca2bbb57829b783290956842fc6debbf07aa6c8f2deb3001614f228f384ba04` |
| Frontend | `sha256:825348444f8cf553f7b65bffafe36709476ec247c4e48253dbe794bd20592a9f` |

## Ensaio

- **Na VM, em cópia sem rede:** o SQL levou o banco da homologação de 31 para 34
  migrations. Os campos comparados de acessos e auditoria ficaram idênticos, e a segunda
  aplicação não deu erro. A cópia foi apagada.
- **Imagens oficiais, em ambiente local com dados fictícios:** login dos quatro perfis,
  consultas, entrada, saída, prazo, papel, relatórios, PDFs e auditoria. Os detalhes e a
  volta para a v0.8.0 estão na [pré-verificação](release-090-promotion-preflight.md).

## Troca

- Não havia acesso nem viagem em aberto. Por isso, nenhum Mototáxi recebeu prazo.
- O backup cifrado fora da VM foi publicado antes da parada. O dump de corte foi
  restaurado em banco isolado, com contagens iguais às do banco em uso.
- A configuração efetiva do Compose mudou só nas duas imagens. O PostgreSQL não foi
  recriado.
- Foram **16 segundos** entre a parada da API e a prontidão pública.
- As contagens de acessos, auditoria, contas, viagens e pessoas eram iguais antes e
  depois da migração.
- A volta para a v0.8.0 ficou preparada e não foi usada. A lista de arquivos dela foi
  conferida pelo hash dos contêineres que estavam em uso.

## Verificação após a troca

- Prontidão, página, arquivos da tela e quatro cabeçalhos de segurança.
- Quatro consultas anônimas negadas com 401.
- Login Google habilitado; o início leva ao Google com o endereço público de retorno.
- **Endereço do cliente:** atrás do balanceador real, o proxy identificou o endereço de
  quem fez a requisição. Um `X-Forwarded-For` forjado foi ignorado (#727).
- Nenhum erro nos logs dos dois serviços, e nenhum texto de consulta SQL no log da API.
- Arquivamento do WAL com sucesso. Publicação de logs e temporizadores ativos.

O acesso temporário ao Bastion foi removido, e a lista de permissão voltou à anterior.

## Contagens agregadas

Consulta somente de leitura, sem exibir placa, nome ou documento.

- **Placas (#514):** 98 veículos, sendo 48 no padrão antigo e 50 no Mercosul. Nenhum está
  fora dos dois padrões, sem placa ou com hífen.
- **Nomes (#862):** 4 nomes de pessoas correspondem a uma busca por acentos corrompidos.
  Nenhum registro de auditoria corresponde. A busca é aproximada, os nomes não foram
  vistos, e os nomes das contas não foram conferidos.

## Não verificado na homologação

- **Entrar com conta e senha.** As contas fictícias guardadas na VM respondem 401, como na
  promoção anterior. As senhas não foram redefinidas.
- **Login Google até o fim**, com os titulares, e a recarga da página depois do login.
- **Cabeçalho `X-Server-Time` pela borda**, porque a consulta exige uma conta.
- **Registro de entrada, saída, papel e viagem.** Foram exercitados só nos ambientes
  isolados.
- Bloqueio do limite de login entre dois endereços. Só a identificação do endereço foi
  conferida.
- Tablets físicos, leitor de tela e queda real da rede.
