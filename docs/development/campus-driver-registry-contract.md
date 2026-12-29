# Pré-cadastro veicular e sugestões de retorno — #690/#695

## Decisão e escopo

José autorizou em 12/11/2026 os campos e o fluxo ligados à #689. Federal significa
**servidor federal**, preservando a chave canônica `Federal`; outros vínculos são
`Aluno` e `Terceirizado`. Não é criação de conta Google/local, matrícula no campus,
cadastro de pedestre ou autorização de motorista da frota institucional.

O backend reutiliza `Pessoa`, `Veiculo` e `PessoaVeiculo`. Acrescenta à pessoa
nascimento, estado do pré-cadastro, responsável e instante da conferência; os
campos novos são opcionais para dados antigos e o estado inicial é falso. Não
transformar automaticamente todo visitante histórico em pessoa vinculada.

## Campos e maioridade

Nome completo, vínculo, nascimento confirmado, placa completa e tipo do veículo
são obrigatórios. Não exigir CPF, CNH, foto, e-mail, telefone ou consulta externa.
O responsável confere a informação com a pessoa/documento apropriado e confirma
`birthDateConfirmed`; isso é uma declaração auditável do responsável, não uma
verificação documental automática. Não registrar cópia do documento neste recorte.

O pré-cadastro **como condutor de veículo automotor** exige 18 anos completos no
dia de `Institution:TimeZoneId` (atualmente America/Recife). Data futura, ausente
ou insuficiente é rejeitada antes de persistir. O corte por aniversário trata
29/02 como 01/03 em ano não bissexto; é a regra técnica conservadora testada, não
uma declaração de interpretação jurídica para todos os casos.

Um aluno menor pode entrar como passageiro. O sistema não está proibindo sua
presença no campus. Maioridade **não comprova habilitação**, posse do veículo ou
autorização de entrada; não verificar CNH automaticamente não autoriza ignorar
uma irregularidade conhecida. A portaria continua conferindo a pessoa real.

## Contrato incorporado na main, com promoção pendente

### `POST /campus-drivers`

Somente Transporte. O Administrador consulta a lista e recebe 403 nas alterações (#1104):

```json
{
  "name": "Pessoa Fictícia",
  "affiliation": "Federal",
  "birthDate": "1990-01-01",
  "birthDateConfirmed": true,
  "plate": "ABC1D23",
  "vehicleType": "Automóvel",
  "confirmPossibleDuplicate": false
}
```

201 devolve `personId`, `vehicleId`, `name`, `affiliation`, `plate`, `vehicleType`,
`active` e `verifiedAtUtc`. Não devolve nascimento/documento. 400 identifica o
campo inválido; 409 indica possível duplicidade, veículo incompatível ou conflito
concorrente. Ausência de sessão é 401; perfil sem permissão é 403.

Nome e nascimento coincidentes não são identidade comprovada: o servidor não
mescla pessoas por esses campos. Diante de possível duplicidade, consultar a
pessoa existente. Somente após conferência consciente, o responsável pode
confirmar que se trata de homônimo por `confirmPossibleDuplicate=true`.
O vínculo adicional deve usar o ID existente, não repetir o cadastro da pessoa.
O campo opcional `requestKey` impede que o mesmo pedido confirmado, enviado de novo, crie
duas pessoas (#1160). Veja a [repetição do mesmo pedido](conflict-codes.md#repetição-do-mesmo-pedido).

Uma placa pode estar ligada a mais de um condutor. Veículo particular existente
é reutilizado se estiver ativo e seu tipo for compatível; não sobrescrever o
veículo nem alterar a frota institucional. Cadastro, vínculo e auditoria são
transacionais. A auditoria não guarda nascimento, documento ou corpo da requisição.

### Tipo de um veículo já conhecido

Vale para o pré-cadastro, para o vínculo de outro veículo e para
`POST /access-records/entries` (#1079):

- **Tipo vazio:** recebe o valor informado, com auditoria do campo alterado.
  Um veículo da frota é exceção: a entrada pela portaria não altera o catálogo.
- **Tipo gravado:** nunca é trocado. O pré-cadastro responde 409 em
  `errors.vehicle`, com o tipo gravado no texto. A entrada é registrada e devolve
  o tipo gravado em `vehicleType`; se ele for diferente do informado, a tela avisa
  o operador na mensagem de sucesso, sem bloquear. As sugestões de retorno já trazem esse tipo antes do envio.
- **Cota de evento por tipo:** usa o tipo gravado. Sem tipo gravado, usa o tipo
  informado, que passa a valer nas próximas viagens.

### Correção de um tipo gravado errado (proposta)

> **Proposta da equipe (#1079).** Falta a confirmação do responsável pelo produto e
> do Transporte. A portaria mantém o comportamento descrito acima.

`PUT /vehicles/{vehicleId}/type`, exclusivo de Transporte:

```json
{
  "currentVehicleType": "Van",
  "vehicleType": "Automóvel",
  "reason": "Tipo informado errado na entrada"
}
```

`currentVehicleType` é o tipo exibido na tela, ou `null` se estiver vazio. O motivo
é obrigatório, de 10 a 500 caracteres, e não deve trazer dados pessoais.

| Resposta | Chave em `errors`       | Situação                                                              |
| -------- | ----------------------- | --------------------------------------------------------------------- |
| 200      | —                       | Devolve `vehicleId` e `vehicleType`                                   |
| 400      | `vehicleType`, `reason` | Tipo inválido ou igual ao atual; motivo inválido                      |
| 404      | —                       | Veículo inexistente                                                   |
| 409      | `currentVehicleType`    | O tipo mudou depois da consulta                                       |
| 409      | `vehicle`               | Veículo da frota, que tem edição própria                              |
| 409      | `vehicle`               | Acesso aberto ocupa a vaga de evento de outro tipo; registrar a saída |

O campo `code` do 409 separa essas causas: veja os
[códigos de conflito](conflict-codes.md#tipo-de-veículo).

- **Vaga de evento:** o acesso fica ligado à regra escolhida na entrada. Por isso a
  correção é recusada enquanto o veículo ocupa uma vaga por tipo que não combina
  com o tipo novo. Acesso sem evento ou por placa autorizada não impede a correção.
- **Próximas viagens:** usam a vaga do tipo corrigido e podem ser recusadas se o
  evento não o autorizar. Entradas anteriores não mudam de regra.
- **Telas e relatórios:** o tipo não é copiado para cada acesso. Acessos antigos
  passam a mostrar o tipo corrigido.
- **Auditoria:** registra o tipo anterior, o novo e o motivo, sem placa ou nome.
- **Identificador:** `vehicleId` vem em `GET /access-records/open`,
  `GET /access-records/history` e `GET /campus-drivers`. O histórico sem datas
  cobre apenas os últimos 30 dias.

### Gestão do cadastro

- `GET /campus-drivers?query=...&page=1&pageSize=25&includeInactive=false`:
  consulta paginada por nome/placa, máximo 100 por página, resposta no-store.
  Cada linha representa um vínculo pessoa–veículo; totalCount é de vínculos.
- `POST /campus-drivers/{personId}/vehicles`: corpo `plate`/`vehicleType`, 201.
  Acrescenta veículo à mesma pessoa, sem criar outra identidade.
- `POST /campus-drivers/{personId}/deactivate`: 204. Retira o pré-cadastro das
  sugestões, sem apagar pessoa, usuário, veículo, auditoria ou histórico.
  Não desativa uma eventual conta de login da pessoa.

A consulta é de Transporte e Administrador. As alterações são exclusivas de Transporte.
A alteração de dados de nascimento, reativação e importação em massa não têm
endpoint neste recorte: exigem política e auditoria próprias.

### `GET /access-records/entry-suggestions?query=ABC`

Operadores autorizados, busca de 3 a 80 caracteres, no máximo dez itens:

- `CampusRegistration`: vínculo previamente conferido, ativo e adulto, sem
  depender de visita anterior. Pode sugerir pessoas em dias seguintes.
- `SameDayVisit`: pessoa/veículo de acesso registrado **pelo próprio operador no
  dia institucional atual**, com expiração na próxima meia-noite local. Não é
  janela móvel de 24 horas, cache de navegador ou compartilhamento entre contas.

Itens devolvem IDs, placa, nome, tipo do veículo, fonte, vínculo quando existente,
objetivo anterior do próprio operador naquele dia, aviso de acesso já aberto e
expiração da sugestão diária. Não expõem nascimento, CPF, documento, telefone,
e-mail ou autorização de evento. Banco e histórico continuam preservados após a
expiração; apenas a conveniência de reutilização diária deixa de aparecer.

Dois cadastros simultâneos sem relação são gravados. Se o PostgreSQL recusar a
transação por concorrência, a API repete a operação inteira, até três tentativas.
Cadastros iguais: um recebe 201 e o outro 409. Se as tentativas acabarem, a
resposta é 409 com a chave `registration`. O vínculo de veículo segue a mesma regra.

`GET /access-records/entry-suggestions` é a única busca que preenche a entrada. A
busca recorrente antiga, `/access-records/entry-candidates`, foi retirada na #1115
e responde 404. Cadastros conferidos e depois desativados são excluídos também da
seleção por IDs, que o servidor continua revalidando na gravação. A data
de início de novos vínculos passa a usar o dia institucional, não o dia UTC.

## Fluxo esperado na interface de Raíssa

1. Digitar placa/nome e exibir a fonte da sugestão e pessoas possíveis.
2. Confirmar **quem está dirigindo agora**; placa igual não comprova condutor.
3. Mostrar o objetivo anterior como sugestão editável: confirmar ou trocar.
4. Registrar nova entrada com confirmação explícita e horário novo. Não copiar
   evento anterior, criar movimento ao selecionar item ou autorizar cancela.
5. Se já houver acesso aberto, orientar sua conferência; o servidor mantém a
   proteção contra duplicação de acesso aberto.
6. Limpar formulário/resultados ao sair, trocar conta ou ultrapassar o dia local;
   descartar respostas antigas de buscas concorrentes. Sem dados pessoais em
   localStorage/sessionStorage. O backend reavalia estado ao confirmar.

Categoria de acesso continua independente do vínculo. O #696 ampliou seu
catálogo, mas não obriga uma nova pergunta Sim/Não nem libera entrada por perfil.

## Migração, proteção e limites

Migrations aditivas, restrição de completude do cadastro ativo e índice para
busca diária. Não aplicar automaticamente na hospedagem. Testes usam banco
PostgreSQL descartável com migrations reais. Uma falha na gravação da auditoria
foi injetada e a transação preservou o banco sem pessoa/veículo órfãos.

API e contratos candidatos não significam tela integrada, deploy ou novo aceite
institucional. Antes de dados reais, atualizar aviso de privacidade e revisar
finalidade, base legal e retenção do nascimento com o responsável institucional;
a retenção do histórico operacional não define automaticamente a retenção de
todos os campos do cadastro. Dados pessoais não entram em logs/artefatos.

Referências: [CTB](https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm),
[princípio da necessidade](https://www2.cnmp.mp.br/portal/transparencia/lei-geral-de-protecao-de-dados-pessoais-lgpd/a-lgpd/fundamentos-e-principios),
[ANPD — dados de crianças/adolescentes](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-divulga-enunciado-sobre-o-tratamento-de-dados-pessoais-de-criancas-e-adolescentes),
[Envoy — visitantes recorrentes](https://envoy.help/en/articles/5670344-returning-visitors)
e [Verkada — controle veicular](https://www.verkada.com/solutions/vehicle-access-control/).
As referências de produto inspiram pré-preenchimento e conferência, não comprovam
os controles deste projeto nem justificam biometria/abertura automática.
