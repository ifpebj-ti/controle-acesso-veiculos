# Contrato de motoristas da frota

## Nome repetido (#1077)

`POST /institutional-drivers` é exclusivo de Transporte:

```json
{
  "name": "Motorista Fictício",
  "documentType": null,
  "documentNumber": null,
  "confirmPossibleDuplicate": false
}
```

O servidor compara o nome com todos os motoristas da frota, ativos e desativados.
A comparação ignora maiúsculas, acentos e espaços repetidos. Se houver nome igual
e `confirmPossibleDuplicate` não for `true`, nada é gravado e a resposta é 409:

```json
{
  "code": "institutional_driver_name_matches_active",
  "message": "Não foi possível autorizar o motorista institucional.",
  "errors": {
    "possibleDuplicate": [
      "Já existe um motorista ativo com este nome. Confirme somente se for outra pessoa."
    ]
  }
}
```

- O texto informa se o motorista existente está ativo ou desativado. A resposta
  não traz nome, documento nem identificador dele.
- Repetir o envio com `confirmPossibleDuplicate: true` cria outra pessoa. A
  auditoria registra `possibleDuplicateConfirmed`, sem nome ou documento.
- O campo opcional `requestKey` impede que o mesmo pedido confirmado, enviado de novo,
  crie duas pessoas, e que um pedido atrasado reative quem foi desativado depois (#1160).
  Veja a
  [repetição do mesmo pedido](conflict-codes.md#repetição-do-mesmo-pedido).
- Um documento que já pertence a um motorista identifica a pessoa. Nesse caso não
  há aviso de nome: o desativado é reativado e o ativo devolve 409 em
  `errors.driver`.
- Se esse documento está cadastrado com outro nome, e a pessoa não é motorista ativo, a
  resposta é 409 `institutional_driver_document_has_another_name` em
  `errors.documentNumber`, sem mostrar o nome guardado (#1151). Acento, maiúscula e
  espaço repetido não contam como diferença.

## Motoristas desativados (#1098)

Regra proposta pela equipe, ainda sem confirmação do Transporte (#162). A lista é
de Transporte e Administrador. A reativação é exclusiva de Transporte (#1104).

- `GET /institutional-drivers/inactive`: mesmo formato da lista de ativos, sem
  dados de documento.
- `POST /institutional-drivers/{id}/reactivation`: `id` é o da autorização, não o
  `personId`. O corpo é opcional: `{ "confirmPossibleDuplicate": true }`.

| Resposta | Chave em `errors`   | Situação                                                      |
| -------- | ------------------- | ------------------------------------------------------------- |
| 204      | —                   | Autorização reativada, com ou sem documento                   |
| 400      | `id`                | Identificador menor que 1                                     |
| 404      | —                   | Autorização inexistente                                       |
| 409      | `possibleDuplicate` | Há outro motorista **ativo** com nome igual; pede confirmação |
| 409      | `driver`            | O motorista já está ativo ou a pessoa está inativa            |

O campo `code` do 409 separa essas causas: veja os
[códigos de conflito](conflict-codes.md#motoristas).

A reativação mantém a autorização, a pessoa e o histórico de viagens. Pedidos
simultâneos geram uma única mudança auditada. Uma pessoa tem no máximo uma
autorização, garantida pelo índice `ux_motoristas_institucionais_pessoa_id`.
Cadastros repetidos que já existem não são unidos.
