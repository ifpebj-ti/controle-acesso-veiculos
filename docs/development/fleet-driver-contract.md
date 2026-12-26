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

Limite atual: um motorista desativado e cadastrado sem documento não pode ser
reativado pela API. A confirmação cria um novo cadastro, com histórico separado.
