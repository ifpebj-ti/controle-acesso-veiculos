# Correção de quilometragem da frota com aprovação

**Rastreabilidade:** #1076, [ADR 0007](../architecture/decisions/0007-audited-access-correction-review.md).
Backend e interface implementados. Nada foi implantado.

## Regra

A portaria solicita com justificativa. Transporte ou Administrador decide. Ninguém
decide o próprio pedido. O pedido não altera a viagem e não impede o retorno.

- Viagem aberta: corrige a quilometragem de saída.
- Viagem concluída: corrige saída, retorno ou as duas.
- A correção não registra nem remove um retorno.
- A proposta mantém `retorno >= saída >= 0`.
- Cada viagem aceita um pedido pendente.

Porteiro e Vigilante solicitam em viagens abertas e logo após o retorno que
registraram. Eles não consultam o histórico de viagens. Uma correção posterior de
viagem concluída é solicitada por Transporte ou Administrador e decidida por outra
pessoa com um desses perfis. Isso descreve o fluxo de uso: a API não limita o prazo do
pedido por perfil.

## Endpoints

Todos exigem sessão e respondem com `Cache-Control: no-store`.

| Método e rota | Autorização | Resultado |
| --- | --- | --- |
| `POST /institutional-vehicle-usages/{usageId}/mileage-correction-requests` | quatro perfis | 201 novo; 200 repetição idêntica |
| `GET /mileage-correction-requests` | quatro perfis | Porteiro e Vigilante veem os próprios; Transporte e Administrador veem todos |
| `GET /mileage-correction-requests/{id}` | mesmo escopo | 200 ou 404 |
| `GET /mileage-correction-requests/by-key/{requestKey}` | só o solicitante | 200 ou 404 |
| `POST /mileage-correction-requests/{id}/decision` | Transporte e Administrador, em pedido de outra pessoa | 200 |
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
da viagem. Se um pedido pendente tem `current` diferente de `original`, ele não pode
mais ser aprovado.

## Conflitos

| `code` do 409 | Situação |
| --- | --- |
| `MileageCorrectionAlreadyPending` | A viagem já tem um pedido pendente |
| `MileageCorrectionBaseChanged` | A viagem mudou depois da leitura ou do pedido |
| `MileageCorrectionAlreadyDecided` | O pedido já foi decidido ou cancelado |
| `MileageCorrectionRequestKeyReused` | A chave identifica outro pedido |

Um retorno registrado durante a espera muda a base. A aprovação responde
`MileageCorrectionBaseChanged`, nada é aplicado e o pedido continua pendente. O
revisor rejeita ou o solicitante cancela. Depois, um novo pedido parte dos valores atuais.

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
- **Decidir:** Transporte e Administrador comparam o valor registrado com o proposto e
  aprovam ou rejeitam com motivo. O próprio pedido só pode ser cancelado. Um retorno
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
aceita. A tela mostra esse valor e avisa, sem bloquear.
José decidiu em 25/12/2026 manter só o aviso. A regra ainda será apresentada ao
Transporte (#162).

## Dados e implantação

Pedido, decisão, alteração da viagem e auditoria usam a mesma transação. A trilha da
viagem guarda os valores anteriores e novos. A do pedido guarda ação e referência, sem
os textos. O autor do retorno nos relatórios não muda.

A migration `20261225164821_AddMileageCorrectionReview` cria a tabela
`dbo.solicitacoes_correcao_quilometragem` e não altera viagens. O downgrade apaga os
pedidos. Execute-o somente em banco descartável. Após uso real, exige backup e plano de
recuperação.
