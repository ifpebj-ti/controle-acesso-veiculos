---
applyTo: "src/backend/**"
---

# Diretrizes do backend

.NET 10 (`net10.0`), Minimal APIs, EF Core e PostgreSQL. Solução: `src/backend/ControleAcessoVeiculos.slnx`.

## Camadas

| Projeto | Contém | Não contém |
| --- | --- | --- |
| Domain | Entidades, políticas e regras | ASP.NET Core, EF Core, PostgreSQL |
| Application | Casos de uso, comandos, resultados e interfaces | Drivers, SDKs, HTTP |
| Infrastructure | `DbContext`, mapeamentos, stores e migrations | Regra de negócio no `DbContext` |
| API | Endpoints, políticas de autorização, middlewares e injeção | Regra de negócio no endpoint |

`ArchitectureTests` verifica as dependências de Domain e Application.

## Endpoint

- Toda rota restrita a perfis declara sua política de `AuthorizationPolicies`. Sem política, vale a `FallbackPolicy`, que exige sessão. `AllowAnonymous` é exceção justificada no PR. O usuário vem de `AuthenticatedUser`, nunca do corpo da requisição.
- Valide tamanho, intervalo, caractere de controle e enumeração. Erro de campo responde `ValidationProblem`.
- Conflito responde 409 com um código estável, que a tela possa reconhecer. A lista está em `docs/development/conflict-codes.md`.
- Resposta com dado pessoal ou operacional leva `Cache-Control: no-store`. Devolva só os campos usados.
- Contrato alterado é compatível com a tela publicada ou tem ordem de implantação escrita no PR.

## Persistência

- Mapeamento com Fluent API na Infrastructure.
- Regra que não pode falhar com pedidos simultâneos vive no banco: índice único, bloqueio de linha ou versão esperada. Trate a violação como conflito, não como erro 500.
- Mudança e auditoria ficam na mesma transação.
- Migration é versionada e revisada. Não edite migration já aplicada em banco compartilhado, não use `EnsureCreated` e não aplique migrations no início da API.
- Migration destrutiva exige plano de recuperação e aprovação.
- Busca por texto escapa `%` e `_`. SQL cru é sempre parametrizado.

## Tempo

- Use `TimeProvider` e o fuso institucional injetado. A data UTC não é "hoje" no campus.

## Logs e erros

- Não registre placa, nome, documento, token, senha ou detalhe do banco em log, trace ou resposta.

## Testes

- Regra em teste de unidade. Banco, autorização e concorrência em teste de integração com PostgreSQL descartável, que exige Docker em execução.
- Toda permissão tem teste negativo com cada perfil que não pode usá-la e com a chamada sem sessão.

```sh
dotnet build src/backend/ControleAcessoVeiculos.slnx -c Release
dotnet test --project src/backend/ControleAcessoVeiculos.Domain.Tests -c Release --no-build
dotnet test --project src/backend/ControleAcessoVeiculos.Application.Tests -c Release --no-build
dotnet test --project src/backend/ControleAcessoVeiculos.IntegrationTests -c Release --no-build
dotnet format src/backend/ControleAcessoVeiculos.slnx --verify-no-changes
```

Durante o trabalho, acrescente `--filter-class '*NomeDaClasse'`. Antes do PR, use a skill `validar-mudanca`.
