# Consulta de autorizações de eventos

Rastreabilidade #743. Contrato candidato; não está habilitado no site por este PR.

## Estados e compatibilidade

| Query HTTP                       | Resultado                                       |
| -------------------------------- | ----------------------------------------------- |
| Sem active/status                | Somente ativos, como antes                      |
| `active=true`                    | Somente ativos                                  |
| `active=false`                   | Somente cancelados                              |
| `status=all` sem active          | Ativos e cancelados                             |
| `status=all` com active          | 400: combinação ambígua                         |
| Status diferente de all ou vazio | 400 de validação                                |
| `active=` ou `active=null`       | Continua inválido; não é representação de todos |

O filtro Todos da interface deve enviar `status=all` e omitir `active`. Ativos e
Cancelados continuam enviando o booleano e omitindo `status`. Não enviar valores
nulos como texto nem combinar/filtrar páginas no navegador para fabricar o total.
O identificador de status é comparado sem diferenciar maiúsculas/minúsculas.

## Exemplo

```http
GET /event-authorizations?status=all&name=Evento&page=1&pageSize=25
```

`name`, `fromUtc`, `toUtc`, `page` e `pageSize` conservam seus contratos e
validações. O mesmo filtro de estado é aplicado na consulta e na contagem do
servidor; `items`, `totalCount` e `totalPages` continuam canônicos. Não há
mudança de permissão, criação/edição/cancelamento, banco ou retenção.

O GET exige a autorização de leitura existente. O acréscimo não transforma
cancelamento em exclusão nem reativa evento. A seleção opcional de evento no
registro de entrada deve continuar pedindo explicitamente `active=true`.

## Ocupação das regras (#1080)

Decisão de José de 25/12/2026, ainda a confirmar com o Transporte (#162): a
quantidade limita os veículos presentes ao mesmo tempo. A saída libera a vaga e o
retorno a ocupa de novo, até o fim do evento. Cada item de `vehicleRules` informa:

| Campo               | Significado                                                      |
| ------------------- | ---------------------------------------------------------------- |
| `quantity`          | Veículos autorizados ao mesmo tempo                              |
| `presentQuantity`   | Veículos da regra com acesso aberto agora                        |
| `remainingQuantity` | Vagas livres agora: `quantity - presentQuantity`, nunca negativo |
| `totalEntries`      | Entradas já registradas, incluindo repetições                    |
| `consumedQuantity`  | Igual a `totalEntries`; mantido para clientes anteriores à #1080 |

`consumedQuantity` pode ultrapassar `quantity`. Não use esse campo para calcular
vagas.

## Contato do organizador (#1081)

O evento guarda e-mail e telefone em campos separados. Pelo menos um é obrigatório.

| Campo                | Pedido                                                       | Resposta                                          |
| -------------------- | ------------------------------------------------------------ | ------------------------------------------------- |
| `responsibleEmail`   | Opcional, até 254 caracteres                                 | E-mail ou `null`                                  |
| `responsiblePhone`   | Opcional, fixo ou celular brasileiro com DDD, com ou sem +55 | `+55` seguido de DDD e número, ou `null`          |
| `responsibleContact` | Só para clientes anteriores; ignorado se houver um dos novos | E-mail, senão telefone, senão o contato histórico |

- Os dois campos novos são tratados em conjunto: omitir um deles, enviando o outro,
  apaga o omitido.
- Um cliente anterior que devolve o mesmo `responsibleContact` preserva os dois
  canais. Um valor diferente substitui ambos.
- Um contato antigo que não é e-mail nem telefone com DDD continua só em
  `responsibleContact`, até ser trocado.
- Leitura e edição seguem as políticas já existentes. A auditoria registra apenas se
  cada canal existe e se o contato mudou, sem os valores.

## Edição dos veículos com o evento em andamento (#1081)

O `PUT` continua recebendo a lista completa. A placa identifica a regra; sem placa,
o tipo a identifica. O servidor compara as listas com a linha do evento bloqueada,
a mesma proteção usada na entrada.

| Situação da regra    | Permitido                                                  | Recusado                            |
| -------------------- | ---------------------------------------------------------- | ----------------------------------- |
| Sem entrada          | Incluir, alterar, trocar e remover                         | -                                   |
| Com entrada (aberta) | Aumentar a quantidade ou reduzir até os veículos presentes | Remover ou trocar a placa ou o tipo |
| Com entrada (saiu)   | Aumentar a quantidade ou reduzir até o mínimo de 1         | Remover ou trocar a placa ou o tipo |

O período também não pode deixar de fora uma entrada registrada. A redução considera
só os veículos presentes agora: uma ocupação passada maior não a impede, e uma
importação de papel posterior usa a quantidade vigente.

A recusa responde 409, sem placa nem contato no texto:

```json
{
  "code": "event_authorization_has_entries",
  "message": "A quantidade não pode ser menor que os veículos presentes agora (2).",
  "errors": {
    "vehicleRules[0]": [
      "A quantidade não pode ser menor que os veículos presentes agora (2)."
    ]
  }
}
```

As chaves são `version`, para edição desatualizada; `vehicleRules[i]`, com a posição na lista enviada;
`removedVehicleRules[id]`, com o `id` da regra que saiu da lista; `period`; e `event`,
para evento cancelado. O campo `code` identifica a causa: veja os
[códigos de conflito](conflict-codes.md#eventos).

### Edições simultâneas

O `PUT` aceita `expectedVersionUtc`, opcional: o `updatedAtUtc` recebido ou, se for
nulo, o `createdAtUtc`. Devolva o texto exatamente como veio; converter para `Date` no
navegador perde os microssegundos e causa recusa. A comparação ocorre com o evento
bloqueado, antes das demais regras. Se outra pessoa já salvou, a resposta é 409 com a
chave `version`. Sem o campo, não há verificação, como nos clientes anteriores.

### Criação repetida (#1160)

O `POST` aceita `requestKey`, opcional, para que o mesmo pedido enviado de novo não crie
outro evento. As regras, inclusive para um evento já editado ou cancelado, estão em
[repetição do mesmo pedido](conflict-codes.md#repetição-do-mesmo-pedido). O `PUT` ignora o
campo.

### Migration

`SplitEventResponsibleContact` acrescenta `email_responsavel` e `telefone_responsavel`
e copia o contato existente para a coluna correta. `contato_responsavel` permanece e
continua preenchido, o que mantém a versão anterior da aplicação funcionando. O
downgrade junta os dois canais em `contato_responsavel`, separados por ` / `, e um novo
upgrade os separa. Se a soma passar de 254 caracteres, só o e-mail permanece; faça o
backup antes do downgrade.

Para voltar a aplicação, prefira trocar só a imagem e manter o schema novo. Depois do
downgrade, a versão anterior não consegue salvar um evento com os dois canais até que
o contato seja digitado de novo, porque o texto unido não é e-mail nem telefone.

A versão anterior grava só `contato_responsavel`. Quando ele difere do canal principal
(e-mail, senão telefone), é considerado o mais recente: a API ignora as colunas
desatualizadas e lê o canal a partir dele. O próximo salvamento com os campos novos
corrige as colunas. O downgrade segue a mesma regra: junta os canais
só quando o contato único ainda é igual ao e-mail e preserva um contato mais recente.

## Validação e integração

A regressão HTTP/PostgreSQL cria três autorizações fictícias, cancela uma e
consulta Todos em três páginas. Confere IDs únicos, totais, filtros de nome e
período, default ativo, booleanos e rejeições ambíguas. Demais regressões de
autorização e privacidade permanecem na suíte.

A mudança frontend continua com Raíssa na #743: serialização, estados, filtros,
paginação e ensaio com API candidata compatível. O candidato pode ser testado
antes de merge; não há implantação automática e o endpoint hospedado anterior
não deve ser apresentado como compatível sem verificação de versão.
