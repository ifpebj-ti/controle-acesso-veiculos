# Correção de quilometragem da frota com aprovação

**Rastreabilidade:** #1076, [ADR 0007](../architecture/decisions/0007-audited-access-correction-review.md).
Backend e interface implementados. Nada foi implantado.

## Regra

A portaria solicita com justificativa. Transporte decide e o Administrador consulta
(#1104). Ninguém decide o próprio pedido. O pedido não altera a viagem e não impede o retorno.

- Viagem aberta: corrige a quilometragem de saída.
- Viagem concluída: corrige saída, retorno ou as duas.
- A correção não registra nem remove um retorno.
- A proposta mantém `retorno >= saída >= 0`. O valor original pode ter retorno menor que a saída.
- Cada viagem aceita um pedido pendente.

Porteiro e Vigilante solicitam em viagens abertas e logo após o retorno que
registraram. Eles não consultam o histórico de viagens. Uma correção posterior de
viagem concluída é solicitada por Transporte e decidida por outra pessoa do Transporte. Isso descreve o fluxo de uso: a API não limita o prazo do
pedido por perfil.

## Endpoints

Todos exigem sessão e respondem com `Cache-Control: no-store`.

| Método e rota | Autorização | Resultado |
| --- | --- | --- |
| `POST /institutional-vehicle-usages/{usageId}/mileage-correction-requests` | Porteiro, Vigilante e Transporte | 201 novo; 200 repetição idêntica |
| `GET /mileage-correction-requests` | quatro perfis | Porteiro e Vigilante veem os próprios; Transporte e Administrador veem todos |
| `GET /mileage-correction-requests/{id}` | mesmo escopo | 200 ou 404 |
| `GET /mileage-correction-requests/by-key/{requestKey}` | só o solicitante | 200 ou 404 |
| `POST /mileage-correction-requests/{id}/decision` | Transporte, em pedido de outra pessoa | 200 |
| `POST /mileage-correction-requests/{id}/cancellation` | só o solicitante, enquanto pendente | 200 |

A listagem aceita `status` (`Pendente`, `Aprovada`, `Rejeitada` ou `Cancelada`),
`page` de 1 a 1000000 e `pageSize` de 1 a 100.

## Solicitação

```json
{
  "requestKey": "c90b7d33-46fd-40bf-9cab-3230b650849f",
  "original": { "departureMileage": 125000, "returnMileage": null },
  "proposed": { "departureMileage": 12500, "returnMileage": null },
  "justification": "Dígito repetido na saída fictícia."
}
```

`original` traz os valores recebidos da API. Em viagem aberta, `returnMileage` é
nulo nos dois lados. Em viagem concluída, é preenchido nos dois. A justificativa
tem de 10 a 500 caracteres, sem caractere nulo; um emoji simples conta como um. Repita a mesma `requestKey` só para a mesma intenção.

A decisão recebe `{ "decision": "Approve", "justification": "..." }` ou `Reject`. O
cancelamento recebe `{ "justification": "..." }`.

A resposta traz `original`, `proposed` e `current`. `current` são os valores atuais
da viagem. Se eles mudaram depois do pedido, vale a regra de
[retorno durante a espera](#retorno-durante-a-espera).

Quem pediu e quem decidiu:

- `requestedByName`: nome de quem pediu, para todos que podem ler a solicitação.
- `decidedByName`: nome de quem decidiu, na lista, no detalhe e na busca por chave,
  só para Transporte e Administrador. Porteiro e Vigilante recebem `null`, como em
  `reviewedByName` na [fila de papel](../development/paper-reconciliation-contract.md).
  Também é `null` enquanto o pedido está pendente e na resposta do envio e do
  cancelamento, para qualquer perfil. Nenhum dos dois campos traz e-mail.

## Conflitos

| `code` do 409 | Situação |
| --- | --- |
| `MileageCorrectionAlreadyPending` | A viagem já tem um pedido pendente |
| `MileageCorrectionBaseChanged` | A viagem mudou depois da leitura ou do pedido |
| `MileageCorrectionAlreadyDecided` | O pedido já foi decidido ou cancelado |
| `MileageCorrectionRequestKeyReused` | A chave identifica outro pedido |

### Retorno durante a espera

Um pedido que só corrige a saída continua válido depois do retorno se:

- a saída atual ainda é a do pedido;
- o retorno registrado não é menor que a saída proposta.

A aprovação troca a saída e mantém o retorno. A saída revisada é a mesma, e recusar o
pedido obrigaria a portaria a repeti-lo.

Nos outros casos, a aprovação responde `MileageCorrectionBaseChanged`, nada é aplicado e
o pedido continua pendente. O revisor rejeita ou o solicitante cancela. Depois, um novo
pedido parte dos valores atuais.

## Retorno menor que a saída

Se a saída foi digitada acima do valor real, a portaria registra o retorno verdadeiro na
hora. José decidiu essa regra em 25/12/2026. Ela ainda será apresentada ao Transporte (#162).

`POST /institutional-vehicle-usages/{usageId}/returns` aceita o campo opcional
`departureMileageDisputed`:

```json
{ "returnMileage": 12580, "departureMileageDisputed": true }
```

- `returnMileage` é obrigatório. Ausente ou `null` recebe 400 no próprio campo; `0` é um
  valor válido. A saída segue a mesma regra em `departureMileage`.
- Sem `departureMileageDisputed`, ou com `false`, um retorno menor que a saída recebe 400 em `returnMileage`.
- Com `true`, a viagem é concluída com o valor digitado. O veículo e o motorista ficam livres.
- Se o retorno não é menor que a saída, o campo é ignorado.

A viagem fica em revisão até a aprovação de uma correção. As respostas de viagem trazem
`mileageUnderReview`, calculado por `retorno < saída`. Não há coluna nova.
`GET /institutional-vehicle-usages/history` aceita `mileageUnderReview=true|false`.

Enquanto está em revisão, o relatório da frota devolve `distance` nulo e
`mileageUnderReview` verdadeiro, e o PDF mostra "Em revisão". Nenhum total usa a
quilometragem. A auditoria do retorno guarda quem registrou, os dois valores e
`departureMileageDisputed`.

## Interface

Tudo fica em `/utilizacoes-institucionais`. As permissões são do servidor e a tela só as reflete.

- **Pedir:** em cada veículo em uso, na mensagem que confirma um retorno e nas viagens
  do histórico. A janela mostra os valores registrados e avisa que nada muda antes da
  aprovação de outra pessoa.
- **Registrar retorno:** o campo já vem com a quilometragem de saída, para trocar só os
  últimos dígitos. Se o valor continuar igual, a confirmação pergunta se o veículo não
  rodou. Uma viagem de 0 km é aceita.
- **Retorno menor que a saída:** a confirmação mostra o valor digitado e a saída
  registrada. Ao confirmar, o retorno é registrado, o veículo e o motorista ficam livres
  e a viagem mostra **Quilometragem em revisão**. A mensagem seguinte oferece o pedido
  com os valores registrados e o motivo preenchido. A saída correta não é sugerida.
- **Encontrar no dia seguinte:** Transporte e Administrador veem quantas viagens dos
  últimos 12 meses estão em revisão e as abrem por **Ver viagens**. O histórico tem o
  mesmo filtro. Histórico e relatórios não mostram distância para essas viagens.
- **Acompanhar:** a viagem mostra que há correção em análise. Em **Correções de
  quilometragem**, a portaria vê os próprios pedidos e pode cancelá-los.
- **Decidir:** Transporte compara o valor registrado com o proposto e
  aprova ou rejeita com motivo. O próprio pedido só pode ser cancelado. Um retorno
  registrado depois do pedido aparece como valor que não muda. O pedido da saída continua
  válido se esse retorno não for menor que a saída proposta.
- **Falha de rede:** **Tentar de novo** procura o pedido pela chave. Se não existir,
  envia a mesma chave e os mesmos valores. A chave não sobrevive ao recarregar a página;
  nesse caso, vale a regra de um pedido pendente por viagem.

A portaria não recebe pedidos de outras contas. Se outra pessoa já pediu a correção da
mesma viagem, o aviso aparece só ao enviar.

## Último retorno do veículo

`GET /institutional-vehicles` inclui `lastReturnMileage`: a quilometragem do retorno
mais recente entre as viagens concluídas, ou nulo. Uma saída com valor menor continua
aceita. A tela mostra esse valor e avisa, sem bloquear. José decidiu em 25/12/2026 que o sistema
só avisa. O valor é o do painel no retorno, mesmo com a viagem em revisão.
A regra ainda será apresentada ao Transporte (#162).

## Limite conhecido

O servidor não verifica se a saída estava mesmo errada. Quem registra o retorno com
`departureMileageDisputed` assume a informação, que fica na auditoria até a revisão. A
viagem não sai da revisão sozinha: alguém precisa pedir a correção e outra pessoa aprovar.

## Dados e implantação

Pedido, decisão, alteração da viagem e auditoria usam a mesma transação. A trilha da
viagem guarda os valores anteriores e novos. A do pedido guarda ação e referência, sem
os textos. O autor do retorno nos relatórios não muda.

A migration `20261225164821_AddMileageCorrectionReview` cria a tabela
`dbo.solicitacoes_correcao_quilometragem` e não altera viagens. O downgrade apaga os
pedidos. Execute-o somente em banco descartável. Após uso real, exige backup e plano de
recuperação.

A migration `20261225202227_AllowReturnBelowDisputedDeparture` só relaxa duas regras do
banco: o retorno da viagem e o retorno original do pedido passam a exigir apenas valor não
negativo. Nenhuma linha muda. O downgrade para com uma mensagem se houver viagem em revisão
ou pedido feito sobre uma delas, inclusive já aprovado. Ele não altera nem apaga registros.
Nesse caso, mantenha a versão do banco ou siga um plano de recuperação aprovado.
