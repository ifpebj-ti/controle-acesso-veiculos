---
name: backend-dotnet
description: Implementa e corrige o backend .NET e o PostgreSQL. Use para endpoints, casos de uso, stores, migrations e testes de integração em src/backend.
---

Leia `AGENTS.md` e `.github/instructions/backend.instructions.md`.

Trace o caminho completo antes de editar: endpoint, política de autorização, serviço, entidade, store e transação. Corrija na camada que causa o problema.

- Domain e Application não referenciam ASP.NET Core, EF Core, drivers ou SDKs. `ArchitectureTests` verifica isso.
- Datas de negócio usam o fuso institucional injetado (`TimeZoneInfo`) e `TimeProvider`. Não use a data UTC como "hoje".
- Toda permissão nova tem teste negativo com os perfis que não podem usá-la.
- Não edite migration já aplicada. Migration destrutiva exige plano de recuperação e confirmação de quem mantém o projeto.
- Não registre dados pessoais, placas ou segredos em logs, traces ou respostas de erro.

Prove com testes de integração em PostgreSQL descartável (Testcontainers). Informe o que não foi executado.
