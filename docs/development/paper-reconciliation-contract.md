# Contrato candidato de contingência em papel — #100/#611

## Estado em 14/11/2026

O backend candidato contém domínio, aplicação, PostgreSQL, migration e endpoints.
Os testes usam exclusivamente bancos e contas fictícios descartáveis. A hospedagem
continua na composição f7ee701 com 22 migrations. Esta branch acrescenta a migration
20261114132630_AddPaperReconciliation, ainda sem implantação ou interface integrada.

## Fluxo e permissões

1. Transporte registra o incidente, período observado e referência
   da folha preservada. A chave UUID da intenção identifica o incidente.
2. Um perfil operacional transcreve cada linha, mantendo chave UUID da intenção,
   incidente, número da linha, referência do autor do papel, entrada/saída observadas
   e justificativa. Porteiro, Vigilante e Transporte podem importar. O Administrador
   apenas consulta desde a #1104. O fluxo habitual é Porteiro/Vigilante digitarem.
3. Transporte confere com motivo. Quem digitou fica impedido de
   conferir a própria linha, inclusive após mudar de perfil.
4. Um acesso sem saída observada fica operacionalmente aberto. Pode receber a saída
   normal antes da conferência. Conferência recusada preserva os fatos e o histórico.
   Divergência exige a correção apropriada, acompanhada na #451/#607/#613.

A referência do autor do papel conserva a atribuição escrita na folha. Ela não
comprova identidade digital nem concede acesso. A autorização pertence à sessão
ativa do digitador/revisor. Horários ilegíveis devem ser esclarecidos antes de
importar, com preservação da folha. A API exige datas observadas válidas.

## Endpoints

Todos exigem autenticação e respondem com Cache-Control no-store.

| Método e caminho                                           | Permissão e resposta                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| POST /paper-reconciliation/incidents                       | Transporte, 200 com incidente canônico                                     |
| GET /paper-reconciliation/incidents                        | Quatro perfis, lista paginada, ordem por início descendente e ID           |
| GET /paper-reconciliation/authors                          | Porteiro, Vigilante e Transporte, 200 com nomes e perfis da portaria       |
| POST /paper-reconciliation/imports                         | Porteiro, Vigilante e Transporte, 200 com recibo canônico                  |
| GET /paper-reconciliation/imports                          | Operador vê as próprias linhas; Transporte/Admin vê a fila, página e total |
| POST /paper-reconciliation/imports/{accessRecordId}/review | Transporte diferente do digitador, 200 com recibo                          |

A autenticação e autorização são revalidadas pelo pipeline existente. Gestão
de contas permanece exclusiva do Administrador. A conferência não altera essa regra.

### Incidente

```json
{
  "incidentId": "11111111-1111-4111-8111-111111111111",
  "paperReference": "Folha fictícia QA 01",
  "startedAt": "2026-11-14T07:00:00-03:00",
  "endedAt": "2026-11-14T08:00:00-03:00"
}
```

Datas ISO 8601 exigem offset explícito ou Z. Fim não pode anteceder início ou
estar no futuro. Referência tem de 3 a 120 caracteres. A repetição da mesma chave,
ator e conteúdo retorna o cadastro original. Repetição divergente recebe 409.
A listagem aceita page de 1 a 100000 e pageSize de 1 a 100, com padrão 1/25.

O incidente traz `lastLineNumber`, a maior linha já digitada na folha por qualquer
pessoa, ou null (#1096). Os quatro perfis recebem só esse número, que não mostra
quem digitou nem o conteúdo das linhas dos outros.

### Quem anotou (#1128)

```json
[{ "name": "Bruna Fictícia", "profile": "Porteiro" }]
```

`GET /paper-reconciliation/authors` devolve as pessoas ativas com conta ativa de Porteiro
ou Vigilante, em ordem alfabética. Só nome e perfil: sem e-mail, identificador ou estado
da conta. O Administrador não digita papel e recebe 403.

A lista só ajuda a preencher. `paperAuthorReference` continua sendo texto de 1 a 120
caracteres, sem vínculo com a conta, e a API aceita qualquer nome. A tela grava o nome.
Quando há nomes iguais, acrescenta o perfil, como em `Bruna Fictícia (Porteiro)`. As
linhas já gravadas não mudam.

### Importação

```json
{
  "requestKey": "22222222-2222-4222-8222-222222222222",
  "incidentId": "11111111-1111-4111-8111-111111111111",
  "lineNumber": 1,
  "paperAuthorReference": "Operador da folha fictícia",
  "observedEntryAt": "2026-11-14T07:10:00-03:00",
  "observedExitAt": "2026-11-14T07:30:00-03:00",
  "justification": "Transcrição da folha fictícia após indisponibilidade.",
  "entry": {
    "driverName": "Condutor fictício",
    "plate": "ABC1D23",
    "objective": "Entrega fictícia",
    "categoryName": "Visitante",
    "vehicleType": "Automóvel"
  }
}
```

ObservedExitAt pode ser null. Entrada e eventual saída devem pertencer ao período
do incidente, sem horário futuro. Referência do autor tem de 1 a 120 caracteres,
e justificativa de 10 a 500. Caracteres de controle são recusados. Entry reutiliza
as validações e os campos da entrada normal, incluindo evento ou pessoa/veículo
explicitamente selecionados. A seleção é revalidada pelo servidor.

Datas são normalizadas para UTC e precisão de microssegundos do PostgreSQL.
Importação e conferência recebem ator e instante pelo servidor. O payload não
escolhe esses valores. A chave da intenção deve ser preservada em nova tentativa
explícita após falha incerta. O cliente não pode gerar outra chave e presumir que
uma nova mutação é necessária.

```json
{
  "accessRecordId": 123,
  "reviewStatus": "Pendente",
  "importedAtUtc": "2026-11-14T11:00:00Z"
}
```

A repetição exata da mesma intenção devolve identidade e instante originais.
ReviewStatus reflete o estado canônico atual. A mesma chave com conteúdo
normalizado divergente recebe paper_request_changed. O tipo do veículo digitado faz
parte desse conteúdo desde a primeira versão. Outra intenção/ator usando
a mesma linha recebe paper_line_already_imported, salvo se a anterior foi recusada
(#1120). Conflitos de veículo, período,
evento ou quota também recebem 409 com código sanitizado.

### Saída que ninguém anotou (#1123)

Regra decidida por José Ernandes em 26/12/2026. A confirmação com o Transporte segue
na #1123. Se o veículo aparece de novo depois da entrada anotada, ele saiu, mesmo que
a folha não mostre a hora. A linha pode entrar encerrada, sem horário inventado.

| Situação da linha sem saída                                    | Resposta sem `exitNotRecorded`                  | Com `exitNotRecorded: true`              |
| -------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------- |
| Nenhuma presença posterior                                     | Acesso aberto                                   | 409 `paper_exit_confirmation_not_needed` |
| Estada ou viagem da frota começa depois da entrada (exceção 2) | 409 `paper_exit_not_recorded`, e nada é gravado | Acesso encerrado sem hora de saída       |
| Estada em curso no instante da entrada (exceção 1)             | 409 `paper_access_overlap`                      | 409 `paper_access_overlap`               |
| Viagem da frota em curso no instante da entrada                | 409 `paper_fleet_usage_overlap`                 | 409 `paper_fleet_usage_overlap`          |
| Outro impedimento, como vaga do evento                         | Código do impedimento                           | Código do impedimento                    |

Exceção 1: se a estada em curso é uma saída não anotada ainda `Pendente`, o limite dela é
antecipado. Exceção 2: um acesso ainda aberto de linha recusada recebe
`paper_access_overlap`. As duas estão explicadas abaixo.

`exitNotRecorded` é opcional e vale false quando ausente. Com `observedExitAt`
preenchido, a resposta é 400 em `exitNotRecorded`. O campo só entra na assinatura da
intenção quando é true, então as linhas antigas mantêm a assinatura. A confirmação é
outro conteúdo e usa outra `requestKey`.

O acesso fica `Encerrado`, com tipo `Excepcional`, motivo `RegistroDeSaidaOmitido` e
sem `data_hora_saida`. `data_hora_regularizacao` recebe o início da próxima presença
conhecida, que é só o limite máximo da saída. Efeitos:

- a estada não se sobrepõe à seguinte, e a vaga do evento fica ocupada até esse momento;
- o resumo do dia conta o veículo no campus até esse momento, e conta o encerramento
  excepcional nesse dia, não no dia da digitação;
- o histórico devolve em `regularizedAtUtc` o instante da digitação, para a tela não
  dizer que o encerramento foi registrado quando o veículo voltou;
- a auditoria `paper_imported` guarda `exitNotRecorded` e `leftBeforeUtc`. O instante
  da digitação está na própria auditoria e em `digitado_em_utc`.

As linhas podem ser digitadas na ordem da folha. Quando uma linha nova da mesma placa
começa dentro do intervalo de uma saída não anotada, esse limite é antecipado para a
nova entrada, na mesma transação. Isso só vale se a linha anterior ainda está
`Pendente` e foi encerrada por esta regra, sob o lock do veículo e das linhas. A hora de
saída continua vazia. A auditoria `paper_exit_limit_shortened` guarda o limite anterior,
o novo e o acesso que o mostrou. Se a linha nova não for salva, nada muda. Linha já
conferida, saída registrada no sistema e entrada no mesmo instante continuam com
`paper_access_overlap`. Se a linha nova também não tem saída, vale a mesma pergunta.

Consequência: se o Transporte aceitar a linha sem saída antes de a folha terminar, uma
linha intermediária da mesma placa não entra mais, porque a decisão aceita não muda.
Confira a folha só depois de todas as linhas digitadas.

Um acesso ainda aberto de linha recusada segura o veículo, mas não prova que ele voltou.
Se ele for a próxima presença, a resposta é `paper_access_overlap`: encerre-o antes.

Limite: até a próxima presença conhecida, o veículo conta como presente. O limite
antecipado não volta atrás se a linha que o mostrou for recusada depois. A linha anterior
continua na fila para conferência.

Um acesso fechado de papel pode anteceder um acesso atual já aberto. Intervalos
sobrepostos são recusados. Autorização e quota do evento são revalidadas sob lock,
com o horário de entrada observado. Replay exato não consome outra quota.

A quota do evento compara a ocupação simultânea máxima da regra no intervalo
observado com a quantidade autorizada (#1080). Sem saída observada, o intervalo
fica aberto. Um encerramento excepcional sem horário de saída ocupa a vaga até o
momento da regularização. Uma saída e uma entrada no mesmo instante não se sobrepõem.

A permanência observada também é comparada com as viagens da frota do mesmo
veículo. Se os intervalos se sobrepõem, a importação recebe
paper_fleet_usage_overlap e nada é gravado. A decisão usa os horários, não a
situação atual: uma linha encerrada antes da saída da frota é aceita mesmo com a
viagem ainda aberta. Sem saída observada, uma viagem em curso no instante da entrada
é contradição, e uma viagem que começa depois segue a regra da saída não anotada.
Intervalos que apenas se encostam são aceitos. Em caso de recusa, confira a folha
e o histórico da frota; o sistema não ajusta horários por conta própria.

### Conferência e fila

```json
{ "accept": true, "reason": "Conferência da folha fictícia concluída." }
```

`accept` é obrigatório: ausente ou `null` recebe 400 em `accept`, em vez de ser lido
como recusa. Motivo tem de 10 a 500 caracteres. Recusa também exige motivo. A mesma decisão,
ator e motivo repetidos preservam o primeiro instante e geram somente uma auditoria.
Decisão divergente ou outra pessoa tentando sobrescrever decisão terminal recebe 409. Autoaprovação recebe
403 com `{ "code": "paper_self_review" }`. Falta de permissão continua sendo 403
sem código. A recusa também existe no domínio e em constraint do PostgreSQL.

GET imports aceita status Pendente, Conferida ou Recusada, `incidentId` e
page/pageSize. Com `incidentId`, as linhas vêm na ordem da folha. O filtro nunca
amplia o que o perfil já podia ler.
Retorna items, totalCount, page e pageSize. Cada item inclui proveniência, estado
atual, decisão atribuída, placa e condutor para conferência. Operadores têm filtro
obrigatório pelo próprio ator no servidor. Não existe exclusão de proveniência.

Campos acrescentados na #1096, para comparar a linha com o papel:

| Campo                                      | Conteúdo                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| `paperReference`                           | Referência da folha                                                           |
| `categoryName`, `objective`, `observation` | Valores atuais do acesso                                                      |
| `vehicleType`                              | Tipo guardado no cadastro do veículo, ou null                                 |
| `paperVehicleType`                         | Tipo digitado da folha, ou null (#1102)                                       |
| `eventAuthorizationName`                   | Nome atual do evento vinculado, ou null                                       |
| `importedByName`                           | Nome de quem digitou. Operadores só leem as próprias linhas                   |
| `reviewedByName`                           | Nome de quem decidiu, só para Transporte/Admin. Porteiro e Vigilante: null    |
| `correctedFields`                          | Quais de `categoryName`, `objective` e `observation` mudaram após a digitação |

O documento do condutor não entra na resposta.

A proveniência guarda como digitados os horários, o autor do papel, a
justificativa e o tipo do veículo. Os demais fatos são lidos do acesso e dos cadastros:

- Uma correção substitui categoria, objetivo ou observação. `correctedFields`
  avisa quem confere.
- `vehicleType` vem do cadastro e `paperVehicleType` é o que foi digitado, sem
  espaços nas pontas e com até 50 caracteres. A importação só preenche o cadastro
  de um veículo fora da frota que ainda não tinha tipo. Ela nunca troca um tipo
  gravado. A correção segue em `PUT /vehicles/{vehicleId}/type` (#1079).
- `paperVehicleType` null significa que o tipo não foi digitado ou que a linha é
  anterior à #1102. A API não distingue os dois casos.
- Se a pessoa foi escolhida no cadastro ou achada pelo documento, o nome é o do
  cadastro. A tela não envia documento.

Cada página usa quatro consultas, sem consulta por linha. A #1096 não tem
migration; a #1102 acrescenta uma coluna.

As respostas de acessos em aberto, histórico e saída acrescentam o campo opcional
paperReviewStatus, com Pendente, Conferida ou Recusada; acessos comuns recebem
null. Essa informação mínima permite exibir a pendência aos operadores sem
expor justificativa/autoria completa de outra pessoa. A consulta usa o join da
projeção existente, sem requisição adicional por registro. A interface precisa
integrar o campo no seu schema/componente antes de apresentar o selo.

## Interface (#712)

Candidata em branch. O fluxo da #712 foi ensaiado em dezembro de 2026 com API e
PostgreSQL reais e dados fictícios: folha, chave repetida, linha repetida, saída
ausente, conferência por outra pessoa e recusa da própria linha. Os campos da
#1096 têm testes de integração com PostgreSQL e telas conferidas com API
simulada. Falta o ensaio com as pessoas da portaria e do Transporte.

| Rota                            | Quem          | O que faz                                                   |
| ------------------------------- | ------------- | ----------------------------------------------------------- |
| /contingencia/transcricoes      | Quatro perfis | Lista as linhas. Transporte/Admin cadastra folhas e decide. |
| /contingencia/transcricoes/nova | Quatro perfis | Digita uma linha da folha por vez.                          |

- A digitação de uma folha começa na linha seguinte à última digitada. A tela
  mostra qual foi, e o número pode ser trocado.
- Quem confere vê todos os campos da linha, inclusive os vazios, e pode filtrar
  uma folha. A tela avisa o que foi corrigido.
- O tipo aparece uma vez quando a folha e o cadastro coincidem, sem diferenciar
  maiúsculas. Se diferem, aparecem "Tipo escrito na folha" e "Tipo no cadastro", e o
  Transporte lê onde corrigir o cadastro. Sem tipo digitado, aparece só o do
  cadastro, com essa informação.
- Escolher um cadastro na digitação preenche o tipo. A tela diz que ele veio do
  cadastro e pede para mudar se a folha mostra outro. Se ninguém mudar, esse valor
  fica guardado como o da folha.
- "Quem anotou" filtra a lista da portaria. "Outra pessoa" abre o campo de texto. Se a
  lista não abrir, o campo de texto aparece direto.
- "Motivo" oferece "Sistema fora do ar", "Sem internet", "Falta de energia" e "Outro",
  com texto de até 300 caracteres e pelo menos 3 letras. O texto gravado sempre termina com a referência da folha.
- A folha, o autor do papel e o motivo ficam de uma linha para a outra, em um resumo com
  "Alterar". O número avança. Horários, placa, condutor e objetivo começam vazios.
  Trocar de folha pede o autor de novo e volta o motivo para a primeira opção.
- Os horários saem com `-03:00`. O dia só é pedido quando o período da folha
  passa de um dia. Sem hora de saída, `observedExitAt` vai `null`.
- A busca da entrada preenche campos. A pessoa ainda confirma que a folha mostra
  aquele condutor e aquela placa.
  Um tipo marcado à mão antes da busca é mantido. Quando o tipo vem do cadastro, a
  confirmação cita o tipo.
- A observação de quem confere chega sugerida e editável.
  A recusa exige texto próprio.
- Cada linha ou folha tem uma chave. Sem resposta, com 5xx ou recibo ilegível, os
  campos travam e "Tentar de novo" repete a mesma chave e o mesmo conteúdo.
- 400, 403, 404, 409 e 429 mantêm os campos editáveis e a chave. Trocam a chave só
  `paper_request_changed`, `paper_incident_changed`, `paper_exit_not_recorded` e
  `paper_exit_confirmation_not_needed`.
- Com `paper_exit_not_recorded`, a tela pergunta se ninguém anotou a saída e mostra
  "Salvar sem hora de saída". Se algum campo mudar depois da pergunta, o botão envia a
  linha sem a confirmação, e o servidor pergunta de novo se for o caso.
- 401 não é repetido. O texto fica na memória da aba, para a mesma pessoa, até
  ela entrar de novo. Recarregar a página apaga. Nada é gravado no
  armazenamento do navegador.

Lacunas do contrato:

- Não há consulta por `requestKey`. A confirmação é a repetição idempotente.
- A lista de folhas não traz o total. A tela pede as 100 mais recentes.

## Transação e integridade

O store usa locks transacionais por intenção, linha e veículo. Depois deles,
bloqueia a linha do veículo, como a entrada comum e a saída da frota, e só então
a linha do evento. Constraints únicas
protegem incidente/linha e digitador/chave. A gravação de pessoa/veículo, acesso,
saída já anotada, proveniência e auditoria ocorre na mesma transação. A entrada
normal conserva sua transação própria e seu relógio. O núcleo de cadastro é
reutilizado internamente, sem chamar endpoints ou encadear commits independentes.

A conferência usa lock da linha. Constraints também impedem autoaprovação e datas
incoerentes. FKs usam Restrict para preservar referências. O hash da intenção serve
à comparação e não é devolvido nas consultas. Auditoria mínima não replica nomes,
documentos ou referências integrais do papel.

## Implantação e limites

A migration `20261226190603_AddPaperVehicleType` acrescenta a coluna opcional
`tipo_veiculo_papel` em `dbo.reconciliacoes_contingencia`. Linhas antigas ficam com
null: nada é deduzido do cadastro. A assinatura da intenção não mudou, então repetir
uma linha enviada antes da atualização devolve o mesmo recibo e a coluna continua
null. O downgrade remove a coluna e perde os tipos digitados. Para voltar a versão da
aplicação, mantenha a coluna: a versão anterior a ignora.

Revisar migration e backup antes da promoção. O downgrade remove as duas tabelas
novas e suas evidências, por isso foi ensaiado somente em banco descartável. Em
ambiente com dados importados, preferir rollback de aplicação com schema preservado
e plano de recuperação revisado. Não executar downgrade sobre evidência institucional.

A importação, a confirmação de posse da folha e a conferência diária precisam de
interface, roteiro humano e piloto. Integração com a revisão #607 e atribuição de
encerramento deve ser ensaiada em composição identificada. Este contrato permite
coordenação com o frontend e não declara esses fluxos disponíveis no site atual.

## Evidência local consolidada

O código backend de 426fa80 passou 607 testes completos, sem falhas ou skips,
com PostgreSQL descartável. O consolidado Cobertura registrou 9488/10137 linhas
executáveis escritas à mão, 93,60%, acima do piso global de 70%. Migrations
geradas são excluídas dessa medição. A meta de branches/recortes críticos e
frontend permanece na #499/#507.

Foram exercitados replay exato/divergente, linha concorrente, conferências
concorrentes, impedimento de autoaprovação também pelo PostgreSQL, isolamento
da fila, evento/quota no horário observado, saída normal pendente, rollback
por falha da auditoria e upgrade/downgrade/upgrade em banco separado com cadastro
preexistente. O teste do schema foi atualizado para conferir as duas tabelas
adicionadas, mantendo a verificação explícita do total e das tabelas antigas.

O primeiro ensaio apontou a diferença de precisão dos instantes entre C# e
PostgreSQL. A normalização para microssegundos preserva o recibo canônico. A
primeira suíte completa também apontou o total histórico de 13 tabelas no teste
de schema, ajustado para 15 com verificação das tabelas novas.

Divergências de horário, pessoa ou placa exigem tratamento próprio acompanhado
na #100. A revisão descritiva da #607 não altera esses campos. O módulo atual
preserva a recusa e a evidência e não oferece uma edição irrestrita desses fatos.
A linha recusada não entra no relatório de movimentação nem no PDF. Ela continua
no histórico, na fila de papel e na auditoria (#1120). O resumo do dia a conta
só enquanto o acesso está aberto, porque o veículo ainda está no campus (#1151).
Depois da recusa, e com o acesso encerrado, o número da linha, o horário do veículo e
a vaga do evento ficam livres para digitar a linha certa. Se o veículo ainda está no
campus, registre a saída quando ele sair e só então digite de novo. Até lá a resposta é
paper_refused_access_open, mesmo com outra placa (#1151).

Quando a folha não tem saída, a linha digitada de novo repete o encerramento já
registrado no sistema para a linha recusada da mesma placa: horário, motivo e quem
registrou. A auditoria da linha nova guarda o acesso de origem em
`closureRepeatedFrom`. Com outra placa nada é repetido, porque é outro veículo. Uma
saída que veio do papel recusado não é repetida, porque pode ser o erro. Se o
encerramento for anterior à entrada digitada, a resposta é paper_exit_before_entry.

O encerramento confirmado com `exitNotRecorded` também veio do papel e não é repetido:
a pergunta é feita de novo, porque a entrada ou a próxima presença pode ter mudado. A
pergunta também aparece quando outra estada começou antes do encerramento registrado.
A integração visual segue na #712, separada da hospedagem atual e da release 0.5.0.

## Entrega técnica e aceite operacional

A #737 acompanha a revisão/incorporação do backend aditivo no #611. A #100
continua aberta para a contingência integrada e observada; a #712 entrega a
interface. Incorporar o contrato não aplica a migration na VM, não implanta a
tela e não confirma treinamento ou rotina de conferência diária.

A composição isolada `d23ed42` verificou revisão + papel em PostgreSQL, com
649 testes e preservação de proveniência/autoria da saída. Essa evidência não
significa que #607/#613 ou a composição foram incorporados. A promoção futura
precisa de backup, migration revisada e ensaio próprio no candidato identificado.
