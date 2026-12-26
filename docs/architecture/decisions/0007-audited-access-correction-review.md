# ADR 0007 — Revisão auditada de correções de acesso

**Data:** 03/11/2026. **Rastreabilidade:** #451, #100 e #162.

**Estado:** backend candidato em implementação no #607, ainda sem implantação.
O modelo, os casos de uso, a persistência, os endpoints e a migration foram
implementados. A interface ainda depende de integração coordenada. A hospedagem
publicada não foi alterada; uma implantação desse candidato exige revisar o novo
contrato porque o caminho direto antigo é bloqueado por padrão.

> **Atualização de 26/12/2026 (#1104):** o Administrador passou a apenas consultar.
> Onde este registro cita Transporte ou Administrador decidindo, vale somente Transporte.

## Contexto e autorização

José relatou que Eurico deu liberdade à equipe e autorizou a implementação de
uma solução para corrigir erros, exigir justificativa e permitir análise pelo
Setor de Transporte. A escolha abaixo é uma decisão técnica da equipe dentro
dessa autorização; não equivale à observação ou ao aceite da interface final.

O sistema já possui correção descritiva direta auditada. Alterar silenciosamente
esse contrato produziria confirmação falsa na interface atual. A troca de fluxo
deve ser coordenada com Raíssa e testada antes de ativação conjunta.

## Decisão

1. Cada acesso continua aparecendo uma única vez na operação e no histórico
   principal, com os valores efetivos.
2. Porteiro ou Vigilante solicita a correção com justificativa. O original e a
   proposta ficam preservados; a solicitação não altera o acesso efetivo.
3. Transporte ou Administrador decide com motivo explícito. O solicitante não
   pode aprovar ou rejeitar a própria solicitação, mesmo tendo perfil revisor.
4. Aprovar aplica a proposta e registra a decisão; rejeitar conserva o original,
   a proposta, o motivo e os atores. Não excluir o erro nem ocultar a rejeição.
5. O solicitante pode cancelar uma proposta ainda pendente, com motivo, sem
   apagar sua existência. Uma decisão terminal não pode ser sobrescrita.
6. Uma proposta baseada em valores já alterados não pode ser aplicada por cima
   de outra correção. O revisor deve recarregar o registro e avaliar nova proposta.
7. A primeira etapa cobre somente categoria, objetivo e observação do acesso
   geral, limites do contrato atual. Não edita horários, placa, condutor,
   documentos, eventos, frota ou quilometragem por um payload genérico. A nota de
   25/12/2026 abaixo trata a quilometragem.
8. Falta de registro durante indisponibilidade pertence ao fluxo #100, que
   distingue horário observado, autoria no papel e momento da digitação. Não
   usar correção descritiva para fabricar entrada ou saída retroativa.

Motorista é uma informação do acesso, não um quinto perfil autenticado. Não
introduzir conta, login ou poder de aprovação por essa denominação.

## Nota de 25/12/2026 — quilometragem da frota (#1076)

José decidiu que a correção de quilometragem segue este ADR. A portaria solicita com
justificativa. Transporte ou Administrador decide. Ninguém decide o próprio pedido e a
portaria não aprova.

A quilometragem deixa de estar excluída pelo item 7, mas não entra no pedido de acesso.
Ela tem tipo, tabela e endpoints próprios. Horários, veículo, motorista e itinerário da
viagem continuam fora.

Pedido, decisão e retorno bloqueiam primeiro a viagem. O item 6 continua valendo para o
valor corrigido. Um retorno registrado durante a espera não invalida um pedido que só
corrige a saída, se a saída atual for a mesma e o retorno não for menor que a proposta. A
aprovação mantém o retorno. Nos outros casos, ela é recusada e o pedido continua pendente.

Sem revisor disponível, a portaria registra um retorno menor que a saída contestada. A
viagem termina e fica em revisão, sem distância, até a aprovação de uma correção. A
portaria continua sem aprovar.

Uma saída menor que o último retorno gera só aviso. José decidiu as duas regras em
25/12/2026. Falta apresentá-las ao Transporte (#162). O contrato está em
[correção de quilometragem](../../operations/mileage-correction-review.md).

## Estados e invariantes de domínio

`Pendente → Aprovada | Rejeitada | Cancelada`.

Os dados originais e propostos são snapshots imutáveis, normalizados e limitados
às três propriedades descritivas. Não há cópia de documento, senha ou identidade
Google. Justificativa e motivo têm de 10 a 500 caracteres; objetivo tem até 500 e
observação até 1000. Datas técnicas são UTC e uma decisão não antecede o pedido.

O domínio recebe identificadores de atores, não claims HTTP ou permissões. A
proibição de autoaprovação é uma invariante adicional, não autorização suficiente:
a Application/API ainda deverão verificar os perfis e o escopo de cada consulta.

## Persistência e API do candidato

O candidato usa a tabela `dbo.solicitacoes_correcao_acesso`, chave de repetição
única por solicitante e índice que admite somente uma solicitação pendente por
acesso. A solicitação compara a base enviada pela tela com os valores canônicos.
Decisões concorrentes bloqueiam primeiro o acesso e depois a solicitação,
sempre na mesma ordem. Aprovação, alteração efetiva e auditoria compartilham
transação; rejeição e cancelamento não alteram os dados efetivos.

Os quatro perfis podem solicitar correções dentro das capacidades descritivas
já existentes; somente Transporte/Administrador podem revisar. Usuários
operacionais consultam apenas pedidos próprios. Solicitar como revisor não
autoriza decidir a própria proposta. Repetições de pedido/decisão iguais são
idempotentes; reutilização da chave ou decisão com conteúdo divergente gera 409.

O padrão é `AccessCorrections:RequireApproval=true`. Fora de Development/Testing,
configurar false impede a inicialização. O override false existe para os testes
explícitos da implementação legada, com suas asserções preservadas. No padrão
seguro, o antigo PUT retorna 409/`CorrectionApprovalRequired`, sem alterar o
acesso. Não ativar o novo backend sem preparar a interface correspondente.

A [especificação operacional da API](../../operations/access-correction-review.md)
detalha contrato, permissões, estados e ordem de implantação. A migration não foi
aplicada à hospedagem por esse trabalho.

## Verificações obrigatórias e conclusão integrada

- Referências ao acesso, atores e categorias usam restrição de exclusão. Validar
  a migration em banco limpo, atualização e downgrade antes de implantação.
- Usar chave de requisição por solicitante para idempotência. A propriedade no
  domínio, sozinha, não deduplica chamadas HTTP nem impede concorrência.
- Ler a versão atual e aplicar aprovação, alteração efetiva e auditoria na
  mesma transação. Serializar decisões concorrentes e impedir perda de atualização.
  Comparação de snapshots em memória, sozinha, não resolve uma corrida no banco.
- Preservar os snapshots na solicitação; a auditoria deve apontar pedido, atores,
  ação e campos alterados, evitando duplicar texto livre sensível sem finalidade.
- As consultas paginadas e filtradas preservam escopo próprio/fila revisora no
  servidor; a interface deve refletir essas permissões sem ampliá-las.
- Definir respostas de conflito, validação e repetição, sem repetir uma mutação
  automaticamente após resultado de rede incerto.
- Migrar a correção direta e a interface juntas. Nenhuma ativação poderá deixar
  o endpoint antigo como caminho para contornar a revisão obrigatória.
- Testar migração limpa/upgrade/downgrade, API, PostgreSQL, duplicidade, corrida,
  autoaprovação, rejeição e rollback quando a auditoria falha.
- Atualizar OpenAPI, permissões, modelo visual de ameaças, manual e Wiki com o
  estado efetivamente entregue. Manter #451 aberta/draft enquanto esses itens faltarem.

Não foi definida autorização irrestrita para revisar pedidos ou visualizar
documentos. A decisão final deve preservar as capacidades existentes e o menor
privilégio, com destaque acessível entre versão efetiva e proposta pendente.

## Referências de produto e engenharia

O padrão adaptado de produtos existentes é solicitação com estado e decisão
explícita, em vez de apagar o erro ou deixar correção informal sem responsável.
Não são adotadas assinaturas comerciais, aprovação por e-mail ou cadeias
multinível: um revisor autorizado distinto do solicitante atende ao recorte.

- [Odoo — regras de aprovação](https://www.odoo.com/documentation/18.0/applications/studio/approval_rules.html): controle prévio de uma ação e decisões de revisão.
- [Microsoft Power Automate — aprovações](https://learn.microsoft.com/en-us/power-automate/get-started-approvals): solicitação e respostas explícitas de aprovação/rejeição.
- [EF Core — concorrência](https://learn.microsoft.com/en-us/ef/core/saving/concurrency): detectar alterações concorrentes e tratar conflitos, sem sobrescrever silenciosamente.
- [OWASP — logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html): trilha atribuível e minimização de dados sensíveis.

As fontes orientam a decisão técnica; não constituem aprovação institucional.
