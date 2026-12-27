# Contrato do catálogo da frota

Referência: #1078. As alterações abaixo são exclusivas de Transporte.
O Administrador consulta as listas, inclusive a de desativados (#1104).

## Placa já conhecida pela portaria

`POST /institutional-vehicles` aceita o campo opcional `confirmFleetTransfer`
(padrão `false`). Se a placa já existir, nada é criado e a resposta é 409, com uma
única chave em `errors`:

| Situação                                         | Chave           | O que a tela faz                                |
| ------------------------------------------------ | --------------- | ----------------------------------------------- |
| Veículo conhecido pela portaria, sem impedimento | `fleetTransfer` | Pede confirmação e reenvia com o campo `true`   |
| Acesso aberto no campus                          | `vehicle`       | Mostra o texto; a saída deve ser registrada     |
| Pré-cadastro de condutor ativo com o veículo     | `vehicle`       | Mostra o texto; o pré-cadastro deve ser revisto |
| Veículo da frota desativado                      | `vehicle`       | Mostra o texto e oferece a lista de inativos    |
| Veículo da frota ativo ou identificação repetida | `vehicle`       | Mostra o texto                                  |

O campo `code` separa as situações que usam a mesma chave: veja os
[códigos de conflito](conflict-codes.md#frota-e-viagens).

A confirmação não ignora os impedimentos. Com ela, a resposta é 201 e traz o mesmo
`id` que o veículo já tinha:

- Os acessos anteriores continuam ligados ao veículo.
- Campos em branco mantêm o valor gravado pela portaria. Os preenchidos substituem.
- Os vínculos pessoais não são apagados nem encerrados. Eles deixam de aparecer
  nas sugestões de entrada, que excluem veículos da frota.
- A auditoria registra a mudança de `institutional` e os campos alterados, sem
  placa ou nome.

A operação bloqueia a linha do veículo, como a entrada geral e a saída da frota.
Não há ação para devolver um veículo da frota ao uso comum.

## Edições simultâneas

Cadastro, edição e listas devolvem `createdAtUtc` e `updatedAtUtc` (`null` se nunca
alterado). `PUT /institutional-vehicles/{id}` aceita `expectedVersionUtc`, opcional,
com a mesma regra dos [eventos](event-authorization-query.md#edições-simultâneas): o
`updatedAtUtc` recebido ou, se for nulo, o `createdAtUtc`. Devolva o texto exatamente
como veio; converter para `Date` no navegador perde os microssegundos e causa recusa.

Se o veículo mudou depois disso, nada é gravado e a resposta é 409:

```json
{
  "code": "institutional_vehicle_version_changed",
  "message": "Não foi possível atualizar o veículo institucional.",
  "errors": {
    "version": [
      "Outra pessoa alterou este veículo. Recarregue para ver a versão atual antes de salvar."
    ]
  }
}
```

A comparação ocorre com o veículo bloqueado, antes das demais regras. Desativar e
reativar também mudam a versão. Sem o campo, não há verificação, como nos clientes
anteriores.

## Veículos desativados

- `GET /institutional-vehicles/inactive`: mesmo formato da lista de ativos.
- `POST /institutional-vehicles/{id}/reactivation`: 204; 409 se já estiver ativo.

## Aviso de viagem aberta antes de desativar

`GET /institutional-vehicle-usages/open` já traz os dados. Compare `vehicleId` com o
`id` do veículo e `driverId` com o **`personId`** do motorista, não com o `id` da
autorização. A API não impede a desativação durante a viagem, e o retorno continua
possível depois dela. A tela da frota e a de motoristas mostram esse aviso na
confirmação da desativação.
