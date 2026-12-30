# Mapa do projeto

Visão curta para localizar uma mudança. O código e as issues prevalecem quando houver divergência.

## Componentes

```mermaid
flowchart LR
  U[Porteiro, Vigilante, Transporte, Administrador] --> W[OCI WAF e HTTPS]
  W --> F[Frontend React<br/>src/frontend]
  F -->|/api| A[API<br/>endpoints e políticas]
  A --> P[Application<br/>casos de uso]
  P --> D[Domain<br/>entidades e regras]
  I[Infrastructure<br/>EF Core e stores] -->|implementa interfaces| P
  A -->|injeção de dependência| I
  I --> B[(PostgreSQL)]
  B --> K[Backup e WAL<br/>OCI Object Storage]
  R[research/<br/>TCC isolado] -.->|sem ligação com a operação| P
```

`ArchitectureTests` impede que Domain e Application dependam de camadas externas.

## Registro de entrada

```mermaid
sequenceDiagram
  actor O as Operador
  participant T as NewAccessPage
  participant A as API
  participant S as VehicleAccessStore
  O->>T: placa ou nome (3 caracteres)
  T->>A: GET /access-records/entry-suggestions
  A-->>T: pré-cadastro ou retorno do dia
  O->>T: escolhe, confirma quem dirige e o objetivo
  T->>A: POST /access-records/entries
  A->>S: transação com autorização e auditoria
  A-->>T: criado, conflito ou erro de campo
```

A sugestão preenche campos. Autorização, unicidade de acesso aberto e horário são do servidor.

## Onde mexer

| Assunto | Frontend (`src/frontend/src`) | Backend (`src/backend`) |
| --- | --- | --- |
| Entrada e saída | `pages/NewAccessPage.tsx`, `features/access-records` | `VehicleAccessEndpoints`, `AccessRecords` |
| Pré-cadastro e sugestões | `features/person-preregistration` | `CampusDriverEndpoints`, `CampusDrivers` |
| Eventos | `features/event-authorizations` | `EventAuthorizationEndpoints` |
| Frota | `features/institutional-*` | `InstitutionalVehicle*Endpoints`, `MileageCorrectionEndpoints` |
| Indicadores | `features/operational-summary` | `OperationalSummaryEndpoints` |
| Correções e papel | `features/access-records` | `AccessCorrectionReviewEndpoints`, `PaperReconciliationEndpoints` |
| Relatórios e auditoria | `features/administrative-reports`, `features/audit-trail` | `AdministrativeReportEndpoints`, `AuditTrailEndpoints` |
| Sessão e contas | `features/authentication`, `features/user-accounts` | autenticação na API, `UserAccountEndpoints` |

## Teste da tela com a API e o banco

`tests/browser` percorre as telas no Chromium com o conjunto real. É um projeto Node separado, fora das imagens.

| Assunto | Onde |
| --- | --- |
| Percursos da portaria e da conexão que cai | `tests/gatehouse.spec.ts` |
| Evento enviado de novo sem resposta | `tests/events.spec.ts` |
| Percursos do Transporte e do Administrador | `tests/profiles.spec.ts` |
| Login, axe, sobra lateral e consulta direta à API | `tests/support.ts` |
| Conjunto isolado, migrations, contas e ocultação de senhas | `scripts/` |

## Gates

O merge exige `Quality Gate`, branch atualizada e uma aprovação. O gate agrega os workflows que se aplicam aos arquivos do PR.

| Gate | Limite | Como conferir localmente |
| --- | --- | --- |
| Frontend crítico | 90% de linhas e branches por família | `infrastructure/ci/assert_frontend_critical_coverage.py` |
| Backend | limites em `backend-coverage-gate.md` | testes com Docker em execução |
| Percursos no navegador | todos passam, sem nova tentativa | `npm test` em `tests/browser`, com Docker em execução |
| Formatação | sem diferença | `dotnet format --verify-no-changes`, `npm run lint` |
| Segurança | CodeQL, revisão de dependências, varredura de imagens | somente no GitHub |

## Decisões e limites

- Decisões de arquitetura: `docs/architecture/decisions/`.
- Matriz de permissões do Transporte: `docs/architecture/transport-authorization-matrix.md`. Transporte não registra entradas gerais.
- Modelo de ameaças: `docs/security/threat-model.md`.
- Infraestrutura compartilhada, dados reais, segredos e merges exigem ação ou confirmação da pessoa responsável.
