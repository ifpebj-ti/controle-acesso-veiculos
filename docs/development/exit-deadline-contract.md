# Prazo de saída da entrada rápida (#1129)

Quem só vai deixar ou buscar alguém pode entrar com um prazo curto. O prazo serve
para avisar a portaria. Ele nunca registra a saída, bloqueia o veículo ou classifica
o acesso como irregular.

O backend e a tela estão implementados. O aviso substitui o de Mototáxi, que era
calculado no navegador, e está descrito em `src/frontend/README.md`. Os tempos sugeridos
são **hipótese a validar** com porteiros e vigilantes.

A tela nova com a API antiga não avisa nada, nem mototáxi, porque o prazo vem da API.

## Entrada

`POST /access-records/entries` aceita o campo opcional `exitDeadlineMinutes`.

| Valor enviado               | Resultado                                                  |
| --------------------------- | ---------------------------------------------------------- |
| Inteiro de 1 a 120          | Prazo contado da hora oficial da entrada                   |
| `null`                      | Sem prazo, inclusive para Mototáxi                         |
| Campo ausente               | Sem prazo. Em Mototáxi, 10 minutos, como no aviso anterior |
| Inteiro fora do limite      | 400 com `errors.exitDeadlineMinutes`                       |
| Valor que não pode ser lido | 400 sem campo                                              |

Não podem ser lidos: fração, texto não numérico e inteiro fora da faixa de 32 bits, como
`3000000000`.

A tela deve sempre enviar o campo. A ausência só atende clientes antigos.

## Consulta

Os registros de acesso trazem `exitDeadlineAtUtc`, um instante UTC ou `null`, na
entrada, em `/open`, em `/history`, na saída e na correção.

`GET /access-records/open` continua devolvendo uma lista. A hora do servidor vem no
cabeçalho `X-Server-Time`, em UTC. O prazo passou quando `exitDeadlineAtUtc` é menor ou
igual a essa hora. Em `/history`, um acesso encerrado conserva o prazo que tinha: ele só
gera aviso enquanto o acesso está aberto.

## Quando o aviso para

O aviso só existe com uma sessão aberta de Porteiro ou Vigilante. Depois de 15 minutos
sem toque ou tecla, a sessão termina e aquele aparelho deixa de avisar até um porteiro
ou vigilante entrar. Transporte e Administrador não recebem o aviso.

A tela de login só diz isso quando a própria tela, ou outra aba do mesmo navegador,
encerrou a sessão pelo relógio local. O limite de 12 horas, quando é a tela que o
percebe, usa o mesmo motivo e também mostra o texto de inatividade. Nos outros casos,
como sair, recarregar depois do prazo ou ter a sessão recusada pelo servidor, os avisos
também param, sem esse texto.

O prazo continua gravado no servidor. O porteiro ou vigilante que entrar vê os
veículos com prazo vencido. Outro aparelho com a sessão aberta continua avisando.

Mudar os 15 minutos ou criar um painel sem login pede decisão e análise de risco.

## Dar mais tempo

`POST /access-records/{id}/exit-deadline/extension`, para Porteiro e Vigilante.

```json
{ "minutes": 5, "expectedExitDeadlineAtUtc": "2026-12-27T13:10:00.123Z" }
```

`expectedExitDeadlineAtUtc` é o prazo que a pessoa viu. `minutes` vai de 1 a 120 e soma
ao prazo atual. Se ele já passou, soma à hora do servidor. Os dois campos são
obrigatórios. Não há limite de vezes. Um valor que não pode ser lido, pela mesma regra da
entrada ou por não ser uma data, devolve 400 sem campo.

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
  e recebe 409 com `code` igual a `vehicle_has_open_access`. Se os dois chegarem quase
  juntos, com placa nova, o segundo pode receber `entry_concurrent_conflict`.

## Migration

`20261227210242_AddAccessExitDeadline` acrescenta `prazo_saida`, opcional, em
`dbo.registros_acesso`, com a restrição `ck_registros_acesso_prazo_saida`: o prazo é
posterior à entrada. Mototáxis abertos, exceto os do papel, recebem o prazo de dez
minutos contado da entrada. Esse preenchimento não gera auditoria.

A versão anterior funciona com a coluna, porque não a lê nem a exige. Ela não preenche o
prazo. O roteiro de promoção para a API antes da migration, então não há entradas nesse
intervalo. Se a versão anterior voltar a operar e a nova for instalada depois, os
mototáxis abertos nesse período ficam sem prazo.

Nesse caso, revise e execute o comando abaixo antes de abrir a operação. A versão nova
sempre grava `exitDeadlineAtUtc` na auditoria da entrada, mesmo quando o valor é nulo. A
falta da chave mostra que a entrada veio da versão anterior. Assim, quem escolheu "sem
prazo" continua sem prazo. Executar de novo não altera nada.

```sql
UPDATE dbo.registros_acesso AS access
SET prazo_saida = date_trunc('milliseconds', access.data_hora_entrada) + interval '10 minutes'
FROM dbo.categorias_acesso AS category
WHERE category.id = access.categoria_acesso_id
    AND category.nome = 'Mototáxi'
    AND access.status = 'Aberto'
    AND access.prazo_saida IS NULL
    AND NOT EXISTS (
        SELECT 1
        FROM dbo.reconciliacoes_contingencia AS paper
        WHERE paper.registro_acesso_id = access.id)
    AND NOT EXISTS (
        SELECT 1
        FROM dbo.auditorias AS audit
        WHERE audit.entidade = 'RegistroAcesso'
            AND audit.registro_id = access.id
            AND audit.tipo_acao = 'Inclusao'
            AND audit.dados_novos ? 'exitDeadlineAtUtc');
```

O downgrade remove a coluna e perde os prazos. Os acessos e a auditoria permanecem. Para
voltar a versão da aplicação, mantenha a coluna.
