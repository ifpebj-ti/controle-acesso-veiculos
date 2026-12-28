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
| `DELETE /institutional-drivers/{id}`                 | Motorista já desativado                  | `institutional_driver_already_inactive`      |

O pré-cadastro de condutores já respondia com `campus_driver_conflict` para todas as
causas e continua assim; a chave de `errors` as separa. Veja o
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
