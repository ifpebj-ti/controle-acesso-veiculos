# Contrato de motoristas da frota

## Nome repetido (#1077)

`POST /institutional-drivers` é exclusivo de Transporte e Administrador:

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
- Um documento que já pertence a um motorista identifica a pessoa. Nesse caso não
  há aviso de nome: o desativado é reativado e o ativo devolve 409 em
  `errors.driver`.

## Motoristas desativados (#1098)

Regra proposta pela equipe, ainda sem confirmação do Transporte (#162). As duas
ações são exclusivas de Transporte e Administrador; os demais perfis recebem 403.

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

A reativação mantém a autorização, a pessoa e o histórico de viagens. Pedidos
simultâneos geram uma única mudança auditada. Uma pessoa tem no máximo uma
autorização, garantida pelo índice `ux_motoristas_institucionais_pessoa_id`.
Cadastros repetidos que já existem não são unidos.
