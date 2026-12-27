# Prazo de saída da entrada rápida (#1129)

Quem só vai deixar ou buscar alguém pode entrar com um prazo curto. O prazo serve
para avisar a portaria. Ele nunca registra a saída, bloqueia o veículo ou classifica
o acesso como irregular.

O backend e a tela estão implementados. O aviso substitui o de Mototáxi, que era
calculado no navegador, e está descrito em `src/frontend/README.md`. Os tempos sugeridos são **hipótese a validar** com
porteiros e vigilantes.

## Entrada

`POST /access-records/entries` aceita o campo opcional `exitDeadlineMinutes`.

| Valor enviado                | Resultado                                                  |
| ---------------------------- | ---------------------------------------------------------- |
| Inteiro de 1 a 120           | Prazo contado da hora oficial da entrada                   |
| `null`                       | Sem prazo, inclusive para Mototáxi                         |
| Campo ausente                | Sem prazo. Em Mototáxi, 10 minutos, como no aviso anterior |
| Inteiro fora do limite       | 400 com `errors.exitDeadlineMinutes`                       |
| Fração ou texto não numérico | 400 sem campo, porque o corpo não pôde ser lido            |

A tela deve sempre enviar o campo. A ausência só atende clientes antigos.

## Consulta

Os registros de acesso trazem `exitDeadlineAtUtc`, um instante UTC ou `null`, na
entrada, em `/open`, em `/history`, na saída e na correção.

`GET /access-records/open` continua devolvendo uma lista. A hora do servidor vem no
cabeçalho `X-Server-Time`, em UTC. O prazo passou quando `exitDeadlineAtUtc` é menor ou
igual a essa hora. Em `/history`, um acesso encerrado conserva o prazo que tinha: ele só
gera aviso enquanto o acesso está aberto.

## Dar mais tempo

`POST /access-records/{id}/exit-deadline/extension`, para Porteiro e Vigilante.

```json
{ "minutes": 5, "expectedExitDeadlineAtUtc": "2026-12-27T13:10:00.123Z" }
```

`expectedExitDeadlineAtUtc` é o prazo que a pessoa viu. `minutes` vai de 1 a 120 e soma
ao prazo atual. Se ele já passou, soma à hora do servidor. Os dois campos são
obrigatórios. Não há limite de vezes.

| Resposta | Quando                                                                       |
| -------- | ---------------------------------------------------------------------------- |
| 200      | Devolve o registro com o novo `exitDeadlineAtUtc`                            |
| 400      | `errors.minutes` ou `errors.expectedExitDeadlineAtUtc`                       |
| 401, 403 | Sem sessão, ou perfil Transporte ou Administrador                            |
| 404      | O acesso não existe                                                          |
| 409      | `code`: `ExitDeadlineChanged`, `AccessClosed` ou `AccessWithoutExitDeadline` |

Repetir um pedido já aceito devolve `ExitDeadlineChanged` e não soma o tempo de novo.
Depois de um 409 ou de uma falha de rede, consulte `/open` antes de tentar outra vez.

## Regras

- O prazo é gravado em milissegundos. Assim, um `Date` do JavaScript devolve o mesmo
  instante que recebeu.
- A saída e o acréscimo de tempo usam o mesmo bloqueio de linha. Quem chega depois
  encontra o resultado do primeiro.
- A auditoria da entrada inclui `exitDeadlineAtUtc`. A do acréscimo guarda somente o
  prazo anterior e o novo, com a autoria e a hora. Os minutos são a diferença entre
  instantes e não têm coluna própria.
- Corrigir categoria ou objetivo não cria, altera nem remove o prazo. Ele foi combinado
  com a pessoa na entrada, e a correção descreve o acesso.
- Linhas digitadas do papel nunca têm prazo. O campo não existe na importação, e a
  assinatura das linhas já enviadas não mudou.
- A entrada geral não tem chave de repetição. Um envio repetido encontra o acesso aberto
  e recebe 409, como antes.

## Migration

`20261227210242_AddAccessExitDeadline` acrescenta `prazo_saida`, opcional, em
`dbo.registros_acesso`, com a restrição `ck_registros_acesso_prazo_saida`: o prazo é
posterior à entrada. Mototáxis abertos, exceto os do papel, recebem o prazo de dez
minutos contado da entrada. Esse preenchimento não gera auditoria.

A versão anterior funciona com a coluna, porque não a lê nem a exige. Ela não preenche o
prazo. O roteiro de promoção para a API antes da migration, então não há entradas nesse
intervalo. Se a versão anterior voltar a operar e a nova for instalada depois, os
mototáxis abertos nesse período ficam sem prazo. Nesse caso, revise e execute de novo o
`UPDATE` da migration acrescentando `AND access.prazo_saida IS NULL`, antes de abrir a
operação.

O downgrade remove a coluna e perde os prazos. Os acessos e a auditoria permanecem. Para
voltar a versão da aplicação, mantenha a coluna.
