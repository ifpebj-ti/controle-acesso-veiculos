# Códigos de conflito (409)

Toda resposta 409 das rotas abaixo traz `code`, um valor estável que identifica a causa
(#1135). A tela decide pelo `code`; o texto de `message` e de `errors` pode mudar.

O campo foi acrescentado. O status, `message` e `errors` continuam iguais, então a tela
que só lê a mensagem funciona sem alteração.

```json
{
  "code": "vehicle_in_fleet_trip",
  "message": "Não foi possível registrar a saída institucional.",
  "errors": { "vehicle": ["O veículo já possui um uso institucional aberto."] }
}
```

Regras:

- Código novo usa `snake_case`. Valor publicado não muda, mesmo quando segue o formato
  antigo, como `AccessClosed`.
- A mesma causa tem o mesmo código em todas as rotas.
- O código não traz dado pessoal nem diz que um e-mail já tem conta.
- A tela trata um código desconhecido como conflito comum e mostra `message`.
- Os valores ficam em `ConflictCodes`, na Application. Os testes os escrevem por extenso.

## Entrada, saída e correção de acesso

| Rota                                            | Causa                                                         | `code`                                  |
| ----------------------------------------------- | ------------------------------------------------------------- | --------------------------------------- |
| `POST /access-records/entries`                  | O veículo já tem acesso aberto                                | `vehicle_has_open_access`               |
|                                                 | Veículo, pessoa, pré-cadastro ou categoria inativos           | `entry_data_inactive`                   |
|                                                 | Outro cadastro simultâneo da mesma placa, pessoa ou categoria | `entry_concurrent_conflict`             |
|                                                 | Veículo ou condutor escolhido não está mais disponível        | `entry_selection_unavailable`           |
|                                                 | Veículo em viagem da frota                                    | `vehicle_in_fleet_trip`                 |
|                                                 | Evento inexistente                                            | `event_authorization_not_found`         |
|                                                 | Evento cancelado                                              | `event_authorization_cancelled`         |
|                                                 | Fora da janela do evento                                      | `event_outside_window`                  |
|                                                 | Placa ou tipo não autorizado no evento                        | `event_vehicle_not_authorized`          |
|                                                 | Cota do evento atingida                                       | `event_quota_exceeded`                  |
| `POST /access-records/{id}/exit`                | Acesso já encerrado                                           | `AccessClosed`                          |
| `POST /access-records/{id}/exceptional-closure` | Acesso já encerrado                                           | `AccessClosed`                          |
| `PUT /access-records/{id}/correction`           | A revisão é obrigatória                                       | `CorrectionApprovalRequired`            |
|                                                 | Nada mudou                                                    | `access_correction_unchanged`           |
|                                                 | Categoria inativa                                             | `access_category_inactive`              |
|                                                 | Alteração simultânea                                          | `access_correction_concurrent_conflict` |

`entry_data_inactive` não separa o veículo, a pessoa e a categoria. Separar diria à
portaria que o documento digitado é de uma pessoa inativa.

O acréscimo de prazo tem [contrato próprio](exit-deadline-contract.md#dar-mais-tempo).

## Eventos

| Rota                                        | Causa                                                 | `code`                                |
| ------------------------------------------- | ----------------------------------------------------- | ------------------------------------- |
| `PUT` e `DELETE /event-authorizations/{id}` | Evento já cancelado                                   | `event_authorization_cancelled`       |
| `PUT /event-authorizations/{id}`            | Outra pessoa alterou o evento                         | `event_authorization_version_changed` |
|                                             | A mudança contradiz entradas registradas              | `event_authorization_has_entries`     |
| `POST` e `PUT`                              | Restrição do banco violada, sem causa mais específica | `event_authorization_conflict`        |
| `POST /event-authorizations`                | A `requestKey` já foi usada com outro conteúdo        | `event_authorization_request_key_reused` |

`event_authorization_has_entries` pode reunir várias regras e o período na mesma
resposta. As chaves de `errors` dizem quais.

## Motoristas

| Rota                                                 | Causa                                    | `code`                                       |
| ---------------------------------------------------- | ---------------------------------------- | -------------------------------------------- |
| `POST /institutional-drivers` e `/{id}/reactivation` | Nome igual ao de um motorista ativo      | `institutional_driver_name_matches_active`   |
| `POST /institutional-drivers`                        | Nome igual ao de um motorista desativado | `institutional_driver_name_matches_inactive` |
| `POST /institutional-drivers`                        | Documento já cadastrado com outro nome   | `institutional_driver_document_has_another_name` |
| `POST /institutional-drivers` e `/{id}/reactivation` | Pessoa inativa                           | `institutional_driver_person_inactive`       |
|                                                      | Motorista já ativo                       | `institutional_driver_already_active`        |
| `POST /institutional-drivers`                        | Cadastro simultâneo da mesma pessoa      | `institutional_driver_concurrent_conflict`   |
|                                                      | A `requestKey` já foi usada com outro conteúdo | `institutional_driver_request_key_reused` |
|                                                      | A `requestKey` é de um motorista depois desativado | `institutional_driver_already_inactive` |
| `DELETE /institutional-drivers/{id}`                 | Motorista já desativado                  | `institutional_driver_already_inactive`      |

O pré-cadastro de condutores já respondia com `campus_driver_conflict` para todas as
causas e continua assim; a chave de `errors` as separa. A exceção é a `requestKey` usada
com outro conteúdo, que responde `campus_driver_request_key_reused`. Veja o
[contrato](campus-driver-registry-contract.md).

## Frota e viagens

| Rota                                              | Causa                                           | `code`                                   |
| ------------------------------------------------- | ----------------------------------------------- | ---------------------------------------- |
| `POST /institutional-vehicles`                    | Placa conhecida pela portaria, sem confirmação  | `fleet_transfer_not_confirmed`           |
|                                                   | Acesso aberto no campus                         | `vehicle_has_open_access`                |
|                                                   | Pré-cadastro de condutor ativo com o veículo    | `vehicle_linked_to_campus_driver`        |
|                                                   | Veículo da frota desativado                     | `institutional_vehicle_inactive`         |
| `POST` e `PUT /institutional-vehicles`            | Placa ou identificação já cadastrada            | `vehicle_identity_already_exists`        |
| `PUT /institutional-vehicles/{id}`                | Placa ou identificação com registros vinculados | `institutional_vehicle_identity_in_use`  |
|                                                   | Outra pessoa alterou o veículo                  | `institutional_vehicle_version_changed`  |
| `DELETE /institutional-vehicles/{id}`             | Já desativado                                   | `institutional_vehicle_already_inactive` |
| `POST /institutional-vehicles/{id}/reactivation`  | Já ativo                                        | `institutional_vehicle_already_active`   |
| `POST /institutional-vehicle-usages/departures`   | Veículo já em viagem                            | `vehicle_in_fleet_trip`                  |
|                                                   | Veículo com acesso aberto no campus             | `vehicle_has_open_access`                |
|                                                   | Motorista já em viagem                          | `driver_in_fleet_trip`                   |
| `POST /institutional-vehicle-usages/{id}/returns` | Retorno já registrado                           | `fleet_trip_already_returned`            |

## Tipo de veículo

| Rota                      | Causa                              | `code`                         |
| ------------------------- | ---------------------------------- | ------------------------------ |
| `PUT /vehicles/{id}/type` | O tipo mudou depois da consulta    | `vehicle_type_changed`         |
|                           | Veículo da frota                   | `vehicle_belongs_to_fleet`     |
|                           | Ocupa vaga de evento de outro tipo | `vehicle_occupies_event_quota` |

## Contas

| Rota                                                                | Causa                                     | `code`                                         |
| ------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------- |
| `POST /users`                                                       | A conta não pôde ser criada               | `account_creation_conflict`                    |
| `POST /users/{id}/temporary-credential` e `PUT /users/{id}/profile` | Conta inativa                             | `account_inactive`                             |
| `POST /users/{id}/temporary-credential`                             | Própria conta                             | `account_own_credential_reset`                 |
| `/temporary-credential` e `/reactivation-with-reset`                | Conta com login Google                    | `account_uses_google`                          |
| `/reactivation-with-reset` e `/reactivation`                        | Conta já ativa                            | `account_already_active`                       |
| `POST /users/{id}/reactivation-with-reset`                          | Própria conta                             | `account_own_reactivation`                     |
| `POST /users/{id}/reactivation`                                     | Conta local exige nova credencial         | `local_reactivation_requires_credential_reset` |
| `PUT /users/{id}/profile`                                           | Próprio perfil                            | `account_own_profile_change`                   |
|                                                                     | Perfil pedido inexistente ou inativo      | `account_profile_unavailable`                  |
|                                                                     | A conta já tem o perfil                   | `account_profile_unchanged`                    |
| `DELETE /users/{id}`                                                | Própria conta                             | `account_own_deactivation`                     |
|                                                                     | Conta já inativa                          | `account_already_inactive`                     |
| `DELETE /users/{id}` e `PUT /users/{id}/profile`                    | O sistema ficaria sem administrador ativo | `last_administrator`                           |

`account_creation_conflict` reúne e-mail repetido, perfil inativo e cadastro simultâneo,
que o servidor não separa hoje.

`GET /users` envia também o cabeçalho `X-Server-Time`, em UTC, para a tela conferir a
validade da credencial temporária sem usar o relógio do aparelho.

## Repetição do mesmo pedido

Quando a resposta de uma gravação se perde, a pessoa pode enviar o mesmo pedido de novo
(#1160). A tabela diz o que acontece com o segundo, enviado depois do primeiro ou ao mesmo
tempo, **sem** `requestKey`. Os testes ficam em `RepeatedWriteTests`.

| Gravação                                                        | Repetição          | O que a impede                                             | Teste                                                                  |
| --------------------------------------------------------------- | ------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| `POST /access-records/entries`                                  | Impossível (1)     | Um acesso aberto por veículo                               | `RepeatedEntryIsStoredOnce`                                            |
| `POST /access-records/{id}/exit-deadline/extension`             | Impossível         | O prazo informado já não é o atual (`ExitDeadlineChanged`) | `RepeatedExitDeadlineExtensionIsAddedOnce`                             |
| `POST /institutional-vehicle-usages/departures`                 | Impossível (1)     | Uma viagem aberta por veículo e por motorista              | `RepeatedFleetDepartureIsStoredOnce`                                   |
| `POST /institutional-vehicle-usages/{id}/returns`               | Impossível         | A viagem já terminou (`fleet_trip_already_returned`)       | `RepeatedFleetReturnIsStoredOnceAndTheDepartureIsThenAnotherTrip`      |
| `POST /event-authorizations`                                    | **Possível**       | Nada: dois eventos iguais são aceitos                      | `RepeatedEventWithoutKeyIsStoredTwice`                                 |
| `POST /institutional-drivers`, com documento                    | Não duplica (3)    | Documento único e uma autorização por pessoa               | `RepeatedDriverWithDocumentIsStoredOnceEvenWhenConfirmed`              |
| `POST /institutional-drivers`, sem documento                    | Impossível         | Aviso de nome repetido                                     | `RepeatedDriverWithoutKeyIsStoredTwiceOnlyWhenConfirmed`               |
| A mesma, com `confirmPossibleDuplicate: true`                   | **Possível**       | Nada: a confirmação pula o aviso                           | `RepeatedDriverWithoutKeyIsStoredTwiceOnlyWhenConfirmed`               |
| `POST /institutional-drivers/{id}/reactivation`                 | Não duplica (3)    | Já está ativo (`institutional_driver_already_active`)      | `RepeatedDriverReactivationIsStoredOnceUntilAnotherDeactivation`       |
| `POST /campus-drivers`                                          | Impossível         | Aviso de nome e nascimento repetidos                       | `RepeatedPreRegistrationWithoutKeyIsStoredTwiceOnlyWhenConfirmed`      |
| A mesma, com `confirmPossibleDuplicate: true`                   | **Possível**       | Nada: a confirmação pula o aviso                           | `RepeatedPreRegistrationWithoutKeyIsStoredTwiceOnlyWhenConfirmed`      |
| `POST /campus-drivers/{id}/vehicles`                            | Impossível         | O vínculo já existe (`campus_driver_conflict`)             | `RepeatedCampusDriverVehicleIsLinkedOnce`                              |
| `POST /institutional-vehicles`                                  | Impossível         | Placa e identificação únicas                               | `RepeatedFleetVehicleIsStoredOnce`                                     |
| `POST /institutional-vehicles/{id}/reactivation`                | Não duplica (3)    | Já está ativo (`institutional_vehicle_already_active`)     | `RepeatedFleetVehicleReactivationIsStoredOnceUntilAnotherDeactivation` |
| `POST /users`                                                   | Impossível (2)     | E-mail único                                               | `RepeatedAccountIsStoredOnce`                                          |
| `POST /users/{id}/reactivation` e `.../reactivation-with-reset` | Não duplica (2, 3) | Já está ativa (`account_already_active`)                   | `RepeatedAccountReactivationIsStoredOnceUntilAnotherDeactivation`      |

1. Vale enquanto o acesso ou a viagem está aberto. Depois da saída, o mesmo pedido é outra
   permanência (`EntryRepeatedAfterTheExitIsAnotherStay`). Um pedido atrasado só gravaria em
   dobro se chegasse ao servidor depois da saída do veículo.
2. A conta não se repete, mas a credencial temporária só aparece na primeira resposta. Se ela
   se perder, a administração gera outra em `POST /users/{id}/temporary-credential`. O mesmo
   vale para `reactivation-with-reset`.
3. O registro não se repete enquanto continua ativo. Se outra pessoa o desativar e só depois
   o pedido atrasado chegar, ele **reativa de novo** e desfaz essa decisão, porque o servidor
   não o distingue de um pedido novo. Só `POST /institutional-drivers` com `requestKey`
   impede isso (`KeyThatReactivatedADriverNeverUndoesALaterDeactivation`). As rotas de
   reativação não têm chave.

A tabela não cobre:

- correções de acesso e de quilometragem, ocorrências e linhas de papel, que têm chave própria
  e contrato próprio;
- saída, encerramento excepcional, decisões, cancelamentos, desativações e edições, que não
  foram medidos nesta tabela;
- `POST /users/{id}/temporary-credential`, sessão, senha e exportações.

### `requestKey`

As três gravações possíveis aceitam `requestKey`, um UUID opcional criado pela tela para cada
intenção de salvar. A tela o repete ao tentar de novo e cria outro para um cadastro novo. É a
mesma regra das correções, da quilometragem e do papel. Os testes ficam em `RequestKeyTests`.

| Pedido                                       | Resposta                                                       |
| -------------------------------------------- | -------------------------------------------------------------- |
| Chave nova                                   | 201, como sem a chave                                          |
| Mesma pessoa, mesma chave, mesmo conteúdo    | 200 com o registro já criado, sem novo registro nem auditoria  |
| Mesma pessoa, mesma chave, outro conteúdo    | 409 com `..._request_key_reused`, em `errors.requestKey`       |
| Chave usada por outra pessoa                 | A mesma de uma chave nova: não revela que a chave existe       |
| Sem a chave ou com `null`                    | Como antes, sem proteção contra a repetição                    |
| UUID vazio ou inválido                       | 400                                                            |

- O conteúdo é comparado depois de normalizado, então espaço nas pontas não conta como
  diferença. `confirmPossibleDuplicate` faz parte dele: confirmar é outro pedido.
- A chave vale para sempre e identifica o pedido **original**. Uma edição posterior não muda
  a comparação.
- O registro volta **no estado atual**. Com a mesma chave e o mesmo conteúdo, a repetição não
  recria nem reativa:
  - evento editado: vem com os dados novos; evento cancelado: vem com `active: false`;
  - pré-cadastro desativado: vem com `active: false` e o veículo do pedido original;
  - motorista desativado: 409 com `institutional_driver_already_inactive`, porque a resposta
    de motorista não tem campo de estado e um 200 pareceria uma autorização em vigor.
- `POST /institutional-drivers` com o documento de um motorista desativado o reativa e também
  guarda a chave. Assim, um pedido atrasado não desfaz uma desativação posterior.
- A chave só é guardada quando o pedido é aceito. Depois de uma recusa, ela continua livre.

A tela deve ler o estado do registro antes de anunciar sucesso em uma resposta 200.

Enquanto o resultado de um envio é desconhecido, a tela repete a chave mesmo que a pessoa
mude um campo. Assim, `..._request_key_reused` significa que o primeiro envio foi gravado
com os dados anteriores. Veja o [README do frontend](../../src/frontend/README.md).

### Banco

`AddCreationRequestKeys` acrescenta `chave_requisicao` e `assinatura_requisicao`, nulas, a
`eventos_acesso` e `pessoas`, com um índice único parcial por quem criou e chave. Para
motoristas, cria a tabela `chaves_autorizacao_motorista`, com autor, chave, assinatura,
motorista e instante, única por autor e chave: o mesmo motorista pode ser criado por um pedido
e reativado por outros, e cada chave continua reconhecida.

A assinatura é o SHA-256 do pedido normalizado. `RequestSignatureTests` fixa um valor por tipo,
para que um campo novo não mude em silêncio a assinatura do que já foi gravado. Ela resume
dados pessoais e não é anonimização: ao descartar o registro, apague-a também, e as chaves do
motorista antes dele.

A versão anterior da aplicação funciona com o schema novo. O downgrade remove só essas
colunas e essa tabela e mantém os registros; as chaves se perdem, e uma repetição posterior seria aceita
como pedido novo. Prefira voltar só a imagem.
