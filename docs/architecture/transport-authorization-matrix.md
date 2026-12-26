# Permissões do Transporte — backend incorporado pelo #700

## Decisão de 12/11/2026

José autorizou o Setor de Transporte nas funções de negócio do Administrador.
A concessão de acesso e o gerenciamento de contas continuam sob responsabilidade
do Administrador, incluindo perfis, credenciais, desativação e reativação.
A política `ManageUsers` protege todas essas operações no servidor.

## Matriz da API na main

| Função                                                  | Porteiro e Vigilante       | Transporte           | Administrador |
| ------------------------------------------------------- | -------------------------- | -------------------- | ------------- |
| Registrar entrada geral (ajuste candidato #823)         | Sim                        | Não                  | Sim           |
| Registrar saída e encerramento excepcional justificado  | Sim                        | Sim                  | Sim           |
| Consultar acessos e resumo operacional                  | Sim                        | Sim                  | Sim           |
| Correção descritiva vigente com auditoria               | Sim                        | Sim                  | Sim           |
| Solicitar correção de quilometragem (#1076)             | Sim                        | Sim                  | Sim           |
| Decidir correção de quilometragem de outra pessoa       | Não                        | Sim                  | Sim           |
| Consultar catálogos da frota, motoristas e eventos      | Sim                        | Sim                  | Sim           |
| Manter frota, motoristas, eventos e pré-cadastros       | Não                        | Sim                  | Sim           |
| Corrigir tipo de veículo fora da frota (proposta #1079) | Não                        | Sim                  | Sim           |
| Consultar utilizações e relatórios administrativos      | Conforme fluxo operacional | Sim                  | Sim           |
| Consultar trilha de auditoria                           | Não                        | Sim                  | Sim           |
| Criar ou gerenciar contas, perfis e credenciais         | Não                        | Não                  | Sim           |
| Exportar PDF com confirmação de senha local válida      | Não                        | Conta local elegível | Sim           |
| Exportar PDF pela conta Google                          | Não                        | Sim (#699)           | Não se aplica |

O pré-cadastro foi incorporado pelo #695. O fluxo novo de proposta e revisão de correção
continua nos candidatos #607/#613. A matriz descreve permissões da API na main `8b61ccd`. A integração dos controles
de navegação e ações do frontend é acompanhada no #705/#703.

## Catálogo de auditoria operacional — candidato #857

`GET /audits` mantém o mesmo contrato de filtros e paginação. O perfil
autenticado define o escopo. O Administrador conserva a trilha completa.
O Setor de Transporte recebe apenas os pares entidade/ação listados abaixo.
A restrição é aplicada na consulta ao PostgreSQL, antes dos filtros,
da contagem e da paginação.

| Entidade                                                                                                                      | Ações visíveis para Transporte |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `RegistroAcesso`, `SolicitacaoCorrecaoAcesso`, `EventoAcesso`, `Veiculo`, `MotoristaInstitucional`, `UsoVeiculoInstitucional` | `Inclusao`, `Alteracao`        |
| `SolicitacaoCorrecaoQuilometragem`                                                                                            | `Inclusao`, `Alteracao`        |
| `IncidenteContingencia`                                                                                                       | `Inclusao`                     |
| `ReconciliacaoContingencia`                                                                                                   | `Alteracao`                    |
| `Pessoa` com origem `campus-driver-registry`                                                                                  | `Inclusao`, `Alteracao`        |
| `Pessoa` com origem `institutional-driver-authorization`                                                                      | `Inclusao`                     |

Para `Pessoa`, a origem é a chave `source` do novo estado JSON, gravada
pelo backend. Registros genéricos de pessoa, autenticação, contas, perfis,
credenciais e pares desconhecidos ficam no escopo completo.
`AdministrativeReport` permanece no escopo completo porque o mesmo
registro legado também representa tentativas de confirmação de senha.
Isso preserva as permissões do módulo de relatórios.

Um filtro por evento reservado, usado por Transporte, devolve HTTP 200
com lista vazia, `totalCount=0` e `totalPages=0`. Porteiro e Vigilante
continuam sem acesso à trilha. Nenhum evento persistido ou estado original
é alterado por essa consulta.

## Governança de contas (#449)

O perfil Administrador é único. Com a política Google operacional ativa,
a conta operacional inicia com vínculo Google pendente, sem credencial local.
A mudança de perfil exige justificativa, preserva autoria na auditoria e
revoga sessões incompatíveis. A promoção para Administrador desvincula
a identidade Google e emite credencial local temporária. O rebaixamento
remove a credencial local e volta ao vínculo Google pendente. O servidor
impede autoalteração de perfil e perda do último Administrador ativo.

## Ajuste candidato de entrada geral — #823

A política de registro de entrada protege exclusivamente
`POST /access-records/entries`. Setor de Transporte continua autorizado a
consultar `GET /access-records/open` e registrar saída pela política compartilhada.
A interface e o roteiro da #162 aguardam validação da composição identificada.

## Confirmação da exportação

A API mantém confirmação de senha local válida e auditoria da exportação.
A habilitação de uma política de papel não substitui essa confirmação.
O vínculo Google remove a senha local conforme a política existente.
A conta Transporte Google não exporta com a senha antiga. Ela confirma com uma nova
passagem pela mesma conta Google, conforme o
[ADR 0015](decisions/0015-google-account-confirmation-for-pdf-export.md).

## Evidência e integração

Testes usam contas fictícias e PostgreSQL descartável. Exercitam operações de
Transporte, negação de gestão de contas e credenciais, confirmação inválida de
PDF e uso de senha anterior após vínculo Google. A suíte conjunta com cadastro
é registrada no PR com seu SHA e resultado.

A promoção exige coordenar o frontend com a API candidata e conferir os fluxos
com os quatro perfis. A hospedagem mantém a composição identificada no runbook
até a implantação de uma versão revisada.

## Complemento candidato de papel — #611/#100, 14/11/2026

Os quatro perfis podem transcrever as linhas de um incidente já cadastrado.
Transporte/Admin cadastram o incidente e conferem as linhas de outra pessoa.
Quem importa fica impedido de aprovar o próprio lançamento, inclusive quando tem
perfil de gestão ou muda de perfil depois. Operadores consultam suas transcrições;
gestores consultam a fila. Esses endpoints pertencem ao candidato #611 e ainda
não estão na main/hospedagem. Ver [contrato](../development/paper-reconciliation-contract.md).
