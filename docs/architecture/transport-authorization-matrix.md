# Permissões do Transporte — backend incorporado pelo #700

## Decisão de 12/11/2026

José autorizou o Setor de Transporte nas funções de negócio que eram do Administrador.
A concessão de acesso e o gerenciamento de contas continuam sob responsabilidade
do Administrador, incluindo perfis, credenciais, desativação e reativação.
A política `ManageUsers` protege todas essas operações no servidor.

## Decisão de 26/12/2026 — Administrador somente leitura (#1104)

José informou, já conversado com Eurico, que o Administrador deixa de alterar a
operação. Ele gerencia contas e perfis, consulta o que o Transporte consulta, vê
a auditoria completa e exporta relatórios. Esta decisão substitui a de 12/11 no
que ela dava ao Administrador. Porteiro, Vigilante e Transporte não mudam.

Consultas e alterações usam políticas separadas no servidor. `operations:read` e
`transportation-registry:read` incluem o Administrador. Nenhuma política que altera a
operação o inclui. `ProfilePermissionMatrixTests` confere os quatro perfis em
todos os endpoints e falha quando um endpoint novo não é classificado.

Os registros que um Administrador já fez continuam no histórico. Um pedido de
correção que ele deixou pendente não pode mais ser cancelado por ele: outra pessoa
do Transporte aprova ou rejeita. Um pedido feito pelo próprio Transporte precisa de
uma **segunda conta de Transporte** para ser decidido, e o mesmo vale para a linha
de papel digitada pelo Transporte. Por isso o Transporte precisa de pelo menos
duas contas ativas.

## Matriz da API

| Função                                                        | Porteiro e Vigilante  | Transporte           | Administrador |
| ------------------------------------------------------------- | --------------------- | -------------------- | ------------- |
| Registrar entrada geral e sugestões de preenchimento          | Sim                   | Só sugestões         | Não           |
| Definir prazo na entrada e dar mais tempo (#1129)             | Sim                   | Não                  | Não           |
| Registrar saída e encerramento excepcional justificado        | Sim                   | Sim                  | Não           |
| Consultar acessos, histórico e resumo operacional             | Sim                   | Sim                  | Sim           |
| Corrigir ou solicitar correção descritiva de acesso           | Sim                   | Sim                  | Não           |
| Registrar saída e retorno da frota                            | Sim                   | Sim                  | Não           |
| Solicitar correção de quilometragem (#1076)                   | Sim                   | Sim                  | Não           |
| Cancelar o próprio pedido de correção pendente                | Sim                   | Sim                  | Não           |
| Consultar pedidos de correção e quilometragem                 | Só os próprios        | Todos                | Todos         |
| Decidir correção pedida por outra pessoa                      | Não                   | Sim                  | Não           |
| Consultar frota, motoristas ativos, eventos e viagens abertas | Sim                   | Sim                  | Sim           |
| Consultar frota e motoristas desativados e pré-cadastros      | Não                   | Sim                  | Sim           |
| Consultar o histórico de viagens                              | Não                   | Sim                  | Sim           |
| Manter frota, motoristas, eventos e pré-cadastros             | Não                   | Sim                  | Não           |
| Corrigir tipo de veículo fora da frota (proposta #1079)       | Não                   | Sim                  | Não           |
| Cadastrar folha de papel e conferir linha de outra pessoa     | Não                   | Sim                  | Não           |
| Digitar linha de papel                                        | Sim                   | Sim                  | Não           |
| Consultar nomes da portaria para digitar o papel (#1128)      | Sim                   | Sim                  | Não           |
| Consultar folhas e linhas de papel                            | Só as próprias linhas | Todas                | Todas         |
| Consultar relatórios administrativos                          | Não                   | Sim                  | Sim           |
| Consultar trilha de auditoria                                 | Não                   | Escopo operacional   | Completa      |
| Criar ou gerenciar contas, perfis e credenciais               | Não                   | Não                  | Sim           |
| Exportar PDF com confirmação de senha local válida            | Não                   | Conta local elegível | Sim           |
| Exportar PDF pela conta Google                                | Não                   | Sim (#699)           | Não se aplica |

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

### Quem agiu e em qual registro (#1106)

Cada item de `GET /audits` traz também os campos abaixo. Eles são calculados na
leitura e podem ser nulos. O escopo da tabela anterior não muda.

| Campo          | Conteúdo                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `actorName`    | Nome atual da conta que agiu, mesmo desativada. Nulo quando foi o sistema                                                 |
| `actorProfile` | Perfil **atual** dessa conta. Pode ser diferente do perfil que ela tinha na data do evento                                |
| `subject`      | `plate` e `name` atuais do registro: placa e identificação do veículo, nome do evento, do motorista, da conta ou da folha |
| `report`       | `operation`, `reportType` e `result` de uma ação sobre relatório. O período consultado não faz parte                      |

`subject` segue o que o perfil já consulta em outra tela. Para acessos, linhas de
papel, viagens e pedidos de correção é o veículo. O nome de uma pessoa só aparece
quando a origem gravada é `campus-driver-registry` ou
`institutional-driver-authorization`. O nome de uma conta só aparece no escopo
completo. Registro desconhecido ou inexistente devolve `subject` nulo.
E-mail, documento e contato não são devolvidos. O Transporte vê o nome e o perfil de
quem fez cada ação que já estava no seu escopo.

A quantidade de consultas ao banco depende dos tipos de registro presentes na
página, e não do número de linhas.

## Governança de contas (#449)

O perfil Administrador é único. Com a política Google operacional ativa,
a conta operacional inicia com vínculo Google pendente, sem credencial local.
A mudança de perfil exige justificativa, preserva autoria na auditoria e
revoga sessões incompatíveis. A promoção para Administrador desvincula
a identidade Google e emite credencial local temporária. O rebaixamento
remove a credencial local e volta ao vínculo Google pendente. O servidor
impede autoalteração de perfil e perda do último Administrador ativo.

## Ajuste candidato de entrada geral — #823

A política de registro de entrada protege
`POST /access-records/entries` e, desde a #1129,
`POST /access-records/{id}/exit-deadline/extension`, porque o prazo é uma escolha
da portaria. As consultas mostram o prazo aos quatro perfis. Setor de Transporte continua autorizado a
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

Porteiro, Vigilante e Transporte transcrevem as linhas de um incidente já cadastrado.
Transporte cadastra o incidente e confere as linhas de outra pessoa. O
Administrador apenas consulta (#1104).
Quem importa fica impedido de aprovar o próprio lançamento, inclusive quando tem
perfil de gestão ou muda de perfil depois. Operadores consultam suas transcrições;
gestores consultam a fila. Esses endpoints pertencem ao candidato #611 e ainda
não estão na main/hospedagem. Ver [contrato](../development/paper-reconciliation-contract.md).
