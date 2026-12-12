# Cobertura de testes

## Objetivo e estado

Cobertura mede quais instruções e decisões foram exercitadas durante os testes. Ela
ajuda a encontrar lacunas, mas não comprova sozinha a correção, a segurança ou a
qualidade dos cenários. A meta oficial da Unidade 2 é demonstrar pelo menos 90% no
recorte crítico aprovado, sem excluir código relevante apenas para elevar o número.

Em 26/10/2026, a medição inicial confirmou que o projeto ainda não pode declarar
essa meta como concluída. Este documento estabelece uma linha de base reproduzível;
o limiar de 90% somente será ativado depois que o recorte crítico for aprovado e as
lacunas correspondentes receberem testes significativos.

## Recorte crítico do frontend verificado em 12/12/2026

A [CI da main em `b30297d`](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/48971945659)
publicou o resumo após os merges de cobertura. Todos os grupos documentados
atingiram pelo menos 90% nas duas métricas.

| Família                    |               Linhas |       Ramificações |
| -------------------------- | -------------------: | -----------------: |
| Autenticação e sessão      |     721/755 (95,50%) |   530/584 (90,75%) |
| Autorização e contas       |     755/772 (97,80%) |   618/682 (90,62%) |
| Entrada, saída e histórico | 1.165/1.213 (96,04%) | 926/1.024 (90,43%) |
| Frota e motoristas         |     646/661 (97,73%) |   543/603 (90,05%) |
| Cadastro e eventos         |     641/667 (96,10%) |   493/544 (90,62%) |
| Relatórios e auditoria     |     406/424 (95,75%) |   322/356 (90,45%) |

Para repetir o gate na raiz do repositório após gerar a cobertura com
`npm run test:coverage` em `src/frontend`:

```bash
python3 infrastructure/ci/assert_frontend_critical_coverage.py src/frontend/coverage/coverage-summary.json
```

A verificação compara numeradores e denominadores antes de arredondar, inclui
arquivos medidos com zero cobertura e falha quando faltam as entradas ou
pastas esperadas. Os pisos globais do Vitest e os gates do backend continuam
aplicáveis.

## Evidência de 06/12/2026

A baseline do frontend na `main` `5646987` é de 1.009 testes em 85 arquivos,
92,43% de linhas e 82,89% de ramificações. As mesmas métricas apareceram na
validação do #854, que atualiza uma dependência de desenvolvimento. O
[candidato da #499](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/499)
acrescenta sete cenários de continuidade de sessão, falha de armazenamento,
retorno à aba e recusa de uma resposta de renovação fora do contrato. A suíte
passou com 1.016 testes em 85 arquivos.

| Escopo                                             | Linhas |         Ramificações |
| -------------------------------------------------- | -----: | -------------------: |
| Frontend global                                    | 92,55% | 3.553/4.279 (83,03%) |
| Provedor de sessão (`SessionProvider.tsx`)         | 83,33% |     103/147 (70,06%) |
| Metadados de continuidade (`sessionContinuity.ts`) |   100% |       24/25 (96,00%) |
| Atividade e retomada (`humanActivity.ts`)          |   100% |       10/11 (90,90%) |

A edição altera somente testes e esta evidência. A cobertura de ramificações
do provedor de sessão subiu de 68,70% para 70,06%. A documentação e os
resultados por módulo orientam a escolha dos próximos cenários. A régua
de 90% da Unidade 2 exige comprovar o recorte crítico completo, com
autenticação, autorização e fluxos operacionais.

## Recorte crítico proposto para a Segunda Unidade

A evidência da main `13a654a` foi baixada da CI. No backend, o relatório
consolidado registra 10.132/10.632 linhas (95,30%). O código de backend é o
mesmo do [ensaio em `51604f3`](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/47546903179).
As suítes unitárias mediram Domain 94,62% de linhas e 91,77% de ramificações,
e Application 91,85% de linhas e 90,65% de ramificações.

No frontend, a [CI da main](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/47734541593)
emite `coverage-summary.json`. Somam-se os numeradores e denominadores por
arquivo em cada família de risco. A taxa é a razão dessas somas. Incluem-se
as páginas de entrada do fluxo e as pastas inteiras, incluindo arquivos
medidos com zero cobertura. A seleção abaixo precisa de revisão da equipe
antes de virar um novo gate.

| Família                    | Pastas em `features/` e entradas em `src/`                                                                                              | Linhas | Ramificações |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -----: | -----------: |
| Autenticação e sessão      | `authentication`; LoginPage, PasswordChangePage, `services/api.ts`, `routes/loginDestination.ts`                                        | 91,52% |       85,79% |
| Autorização e contas       | `user-accounts`; AdminPage, ProfileRoute, ProtectedRoute                                                                                | 94,17% |       84,90% |
| Entrada, saída e histórico | `access-records`, `operational-summary`, `vehicle-plates`; NewAccessPage, OpenAccessPage, HistoryPage, DashboardPage                    | 92,73% |       82,57% |
| Frota e motoristas         | `institutional-drivers`, `institutional-usages`, `institutional-vehicles`; FleetPage, InstitutionalDriversPage, InstitutionalUsagesPage | 90,83% |       76,45% |
| Cadastro e eventos         | `person-preregistration`, `event-authorizations`; CampusDriversPage, EventsPage                                                         | 89,66% |       82,17% |
| Relatórios e auditoria     | `administrative-reports`, `audit-trail`; ReportsPage, AuditPage                                                                         | 89,15% |       72,75% |

No candidato com os sete testes adicionais de sessão, a família de
autenticação atingiu 86,82% de ramificações. O piso existente permanece
ativo. Priorize relatórios e auditoria, frota, gestão de contas e as
transições de renovação do provedor de sessão.

Com o teste do relatório de frota, o candidato passou em 1.017 testes de
85 arquivos e atingiu 92,81% de linhas e 83,59% de ramificações no frontend.
A família de relatórios e auditoria passou de 89,15% para 92,22% de linhas
(391/424) e de 72,75% para 79,49% de ramificações (283/356). O teste verifica
quatro situações do relatório, dados ausentes e a exibição de zero quilômetro
na tabela e nos cartões. Cadastro e eventos ainda medem 89,66% de linhas e
nenhuma das seis famílias atinge 90% de ramificações neste candidato.

Em 07/12, três cenários do pré-cadastro foram acrescentados. Eles exercitam
vínculo de veículo após validação do formulário e cancelamento ou
confirmação explícita da desativação. Passaram 1.020 testes em 85 arquivos.
A cobertura global passou a 93,50% de linhas e 84,22% de ramificações.
Cadastro e eventos passaram para 94,90% de linhas (633/667) e 86,95% de
ramificações (473/544). A medição é do candidato local.

## Evidência do candidato em 08/12/2026

Com a base `fdaa9f9` e quatro novos cenários do hook de auditoria, passaram
1.028 testes em 86 arquivos, lint e build. Os testes cobrem consultas
desativadas, recuperação após corrigir filtros inválidos, tratamento dos
erros de campo da API e uma falha em resposta antiga após a resposta atual.

| Escopo                 |               Linhas |         Ramificações |
| ---------------------- | -------------------: | -------------------: |
| Frontend global        | 93,69% (4.752/5.072) | 84,61% (3.652/4.316) |
| Relatórios e auditoria |     94,34% (400/424) |     83,99% (299/356) |
| Hook `useAuditTrail`   |      95,19% (99/104) |       92,18% (59/64) |

As seis famílias de risco superaram 90% de linhas neste candidato. As
ramificações por família variaram de 76,45% (frota e motoristas) a 86,95%
(cadastro e eventos). A meta da #499 continua em acompanhamento e os
limites atuais do pipeline foram preservados.

## Histórico da frota: candidato sobre a main 6928ef5

Os nove novos cenários testam período inválido, recusa, recuperação, erro
por campo e concorrência de consultas. Passaram 1.037 testes em 87 arquivos,
lint e build. A cobertura global do frontend mediu 93,86% de linhas e
84,70% de ramificações. Frota e motoristas atingiram 92,20% de linhas
(603/654) e 77,45% de ramificações (467/603). No hook do histórico da frota,
a cobertura foi de 96,94% de linhas (95/98) e 84,78% de ramificações
(39/46). A meta do recorte crítico completo segue na #499.

## Concorrência no histórico de acessos

Na base `c647271`, quatro regressões confirmaram que respostas defasadas
de contagem e paginação, bem-sucedidas ou com erro, não substituem o
resultado atual. Passaram 1.041 testes em 88 arquivos, lint e build.
O frontend alcançou 93,86% de linhas e 84,82% de ramificações. No recorte
de entrada, saída e histórico, foram 92,78% de linhas (1.130/1.218) e
82,91% de ramificações (839/1.012). O hook de histórico atingiu 76,19%
de ramificações (32/42). A meta geral segue na #499.

## Falhas e cancelamento na operação da frota

Na base `06ce4aa`, seis novos cenários cobriram bloqueio da consulta,
cancelamento do retorno, recusa após envio e recuperação de formulário
em falhas transitórias. Passaram 1.049 testes em 90 arquivos, lint e build.
O frontend mediu 93,90% de linhas (4.763/5.072) e 85,03% de ramificações
(3.670/4.316) no relatório do Vitest. Em frota e motoristas, foram
92,51% de linhas (605/654) e 78,77% de ramificações (475/603). A cobertura
do recorte completo de 90% segue em #499.

## Alteração de perfil e reconciliação

Na base `f863a66`, cinco regressões verificaram conta inexistente,
negação ou fim de sessão, nova tentativa explícita após conflito e
bloqueio de entradas inválidas. Passaram 1.054 testes em 91 arquivos,
lint e build. O hook de mudança de perfil atingiu 41/41 linhas (100%)
e 35/38 ramificações (92,1%). Autorização e contas mediram 727/772 linhas
(94,17%) e 581/682 ramificações (85,19%). O Vitest registrou 93,90% de
linhas e 85,07% de ramificações no frontend. A meta geral segue na #499.

## Frontend

Execute a partir de `src/frontend`:

```bash
npm ci
npm run test:coverage
```

O Vitest mede os arquivos TypeScript e TSX em `src/`, excetuando apenas os próprios
testes, a configuração compartilhada de teste, a declaração de tipos do Vite e o
ponto de montagem `main.tsx`. Componentes, páginas, hooks, serviços, schemas e regras
de autorização permanecem incluídos.

Linha de base local de 26/10/2026, com 554 testes:

| Métrica      | Cobertos | Total | Percentual |
| ------------ | -------: | ----: | ---------: |
| Linhas       |    3.431 | 3.843 |     89,27% |
| Instruções   |    3.592 | 4.164 |     86,26% |
| Funções      |      951 | 1.073 |     88,63% |
| Ramificações |    2.486 | 3.120 |     79,67% |

Após os incrementos da Issue #499 e a sincronização com a `main` em 28/10/2026,
585 testes elevaram o resultado para:

| Métrica      | Cobertos | Total | Percentual |
| ------------ | -------: | ----: | ---------: |
| Linhas       |    3.501 | 3.858 |     90,74% |
| Instruções   |    3.665 | 4.180 |     87,67% |
| Funções      |      982 | 1.079 |     91,01% |
| Ramificações |    2.509 | 3.130 |     80,15% |

A CI aplica um piso global de 90% para linhas e funções, 87% para instruções e 79%
para ramificações. Esses valores impedem regressão imediata sem declarar que todas as
métricas já atingiram a meta final. Os pisos devem subir junto com testes novos; não
devem ser reduzidos para acomodar uma mudança.

Em 01/11/2026, após sincronizar o candidato #507 com a main `6a787c3`, a execução
completa sequencial passou com **585 testes em 57 arquivos**. A remoção já
incorporada do código de demonstração alterou o denominador, sem retirar código
adicional do conjunto medido neste incremento:

| Métrica      | Cobertos | Total | Percentual |
| ------------ | -------: | ----: | ---------: |
| Linhas       |    3.501 | 3.829 |     91,43% |
| Instruções   |    3.665 | 4.150 |     88,31% |
| Funções      |      982 | 1.067 |     92,03% |
| Ramificações |    2.509 | 3.125 |     80,28% |

O ganho desta medição não deve ser atribuído a novos testes de interface: os
numeradores permaneceram iguais aos da fotografia anterior. Instruções e
ramificações continuam abaixo de 90%; a Issue #499 permanece aberta.

## Backend

### Nova medição após sincronização — 01/11/2026

O candidato #507 foi sincronizado com a main `6a787c3`. A primeira medição
encontrou regressão de ramificações: domínio 89,71% e aplicação 89,38%. Os pisos
de 90% foram preservados. Testes adicionais cobrem validação de cotas e limites
de autorizações de veículos em eventos, recusa de alteração do próprio perfil,
validação antes de persistência e emissão de credencial temporária apenas para
Administrador Local. Os testes anteriores foram preservados.

| Camada      | Testes aprovados | Linhas | Ramificações |
| ----------- | ---------------: | -----: | -----------: |
| Domain      |              128 | 92,35% |       90,88% |
| Application |              167 | 93,47% |       90,25% |

Esses valores são medições independentes das duas suítes unitárias no candidato,
não cobertura consolidada da API, infraestrutura ou fluxos com PostgreSQL.

O verificador de Cobertura agora rejeita valores não finitos, taxas fora de
0–1, separadores decimais incompatíveis, pacotes duplicados e ausência ou
ambiguidade de relatórios. Dezesseis cenários de regressão offline exercitam
aceitação do piso exato e rejeições; seis deles reproduziram aceitação incorreta
antes da correção. A CI executa o teste do verificador antes de aplicar os pisos.
Não houve exclusão de código, redução de limite ou alteração funcional.

Execute na raiz do repositório, com o Docker disponível para a suíte de integração:

```bash
dotnet restore src/backend/ControleAcessoVeiculos.slnx --locked-mode
dotnet build src/backend/ControleAcessoVeiculos.slnx --configuration Release --no-restore
dotnet test src/backend/ControleAcessoVeiculos.slnx \
  --configuration Release \
  --no-build \
  --no-restore \
  --coverage \
  --coverage-output-format cobertura \
  --report-trx \
  --results-directory artifacts/test-results
```

A execução oficial da CI na `main` em 26/10/2026 registrou os seguintes valores por
suíte e assembly. Eles não devem ser somados nem tratados como um único percentual,
pois as suítes medem conjuntos sobrepostos em processos diferentes.

| Suíte      | Assembly crítico | Linhas | Ramificações |
| ---------- | ---------------- | -----: | -----------: |
| Domínio    | Domain           | 85,23% |       74,71% |
| Aplicação  | Application      | 79,26% |       76,17% |
| Integração | Domain           | 84,42% |       61,47% |
| Integração | Application      | 86,70% |       66,30% |
| Integração | API              | 82,81% |       60,96% |
| Integração | Infrastructure   | 97,52% |       94,37% |

Após os incrementos de segurança da Issue #499, a suíte de Application passou de 90
para 157 testes e elevou a cobertura do assembly `Application` para 93,42% de linhas
e 90,25% de ramificações. O serviço de renovação e encerramento de sessão, as
políticas de sessão e credencial temporária, a geração de relatórios administrativos
e o bootstrap do primeiro administrador atingiram 100% de linhas e ramificações em
testes unitários diretos. Isso cobre rotação, reutilização de token, inatividade,
credencial expirada, perfil inativo, logout, confirmação de exportação, falhas de PDF
e inicialização segura sem representar 100% do backend inteiro. Os testes de eventos
também cobrem busca e paginação inválidas, limites de campos e regras, normalização e
mapeamento dos resultados de criação, atualização e cancelamento. O registro de
acessos cobre ainda conflitos de evento/candidato, campos opcionais, filtros e
correções; o login cobre conta ausente/inativa, bloqueio, rehash e auditoria.

Na suíte de Domain, 45 cenários adicionais elevaram o total de 78 para 123 testes e a
cobertura do assembly de 85,23% para 93,63% de linhas e de 74,71% para 90,59% de
ramificações. O incremento verifica invariantes de categorias, perfis, vínculo entre
pessoa e veículo, ciclo de vida da sessão, autenticação local/Google e eventos. Os
caminhos negativos cobrem limites, autoria, períodos, bloqueio, credencial temporária
e transição de método de autenticação, sem alterar o código de produção.

A CI mede `Domain` e `Application` novamente em diretórios isolados e bloqueia
regressões abaixo de 90% tanto em linhas quanto em ramificações. O verificador exige
exatamente um relatório e o assembly esperado, evitando aprovação acidental com
artefato ausente ou pertencente a outra suíte.

## Evidência na CI

As esteiras de backend e frontend publicam relatórios por 14 dias. Os artefatos
contêm resultados de teste e cobertura, mas não credenciais nem dados de produção.
O frontend publica somente o resumo JSON e o relatório Cobertura XML; relatórios HTML
com cópias navegáveis do código não são anexados.

## Evolução até o limiar

1. Aprovar com equipe e orientadores quais módulos e fluxos formam o recorte crítico.
2. Priorizar autenticação, autorização, sessão, acessos, eventos, relatórios e
   persistência antes de código puramente apresentacional.
3. Acrescentar testes de comportamento e integração para decisões ainda não
   exercitadas; não substituir cenários reais por mocks somente para elevar cobertura.
4. Repetir e registrar a medição após cada incremento.
5. Elevar progressivamente os pisos da CI até que cada métrica aprovada alcance 90%.

Migrations, código gerado e pontos de inicialização podem ser avaliados separadamente,
mas toda exclusão precisa de justificativa técnica registrada. Não é permitido reduzir
o conjunto medido, remover testes ou ignorar falhas para produzir cobertura fictícia.
