<div align="center">

# Controle de Acesso de Veículos

Sistema web para registrar, consultar e auditar a movimentação de veículos no
IFPE — Campus Belo Jardim.

[![CI Backend](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-backend.yml/badge.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-backend.yml)
[![Backend coverage-lines](https://raw.githubusercontent.com/ifpebj-ti/controle-acesso-veiculos/coverage-badges/coverage-lines.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-backend.yml)
[![Backend coverage-branches](https://raw.githubusercontent.com/ifpebj-ti/controle-acesso-veiculos/coverage-badges/coverage-branches.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-backend.yml)
[![CI Frontend](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-frontend.yml/badge.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-frontend.yml)
[![CI Containers](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-containers.yml/badge.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-containers.yml)
[![Code Quality](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/dynamic/github-code-quality/codeql/badge.svg?branch=main)](https://github.com/ifpebj-ti/controle-acesso-veiculos/security/quality)
[![Code Scanning](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/dynamic/github-code-scanning/codeql/badge.svg?branch=main)](https://github.com/ifpebj-ti/controle-acesso-veiculos/security/code-scanning)
[![Release](https://img.shields.io/github/v/release/ifpebj-ti/controle-acesso-veiculos?display_name=tag)](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

[Homologação](https://dat.ernandescosta.me/login) ·
[Executar com Docker](#início-rápido-com-docker) ·
[Releases](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/latest) ·
[Evidências acadêmicas](docs/validation/academic-delivery-index.md) ·
[Wiki](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki) ·
[Equipe](#equipe-do-projeto)

<img src="src/frontend/public/brand/campus-gatehouse.jpg" alt="Entrada do IFPE Campus Belo Jardim" width="800">

</div>

> [!IMPORTANT]
> A homologação técnica na OCI está disponível para demonstrações e testes com
> dados fictícios. O aceite institucional e a liberação para operação no campus
> continuam pendentes.

Os badges de Code Quality e Code Scanning mostram o resultado da última
execução na `main`. Os painéis registram a classificação e os alertas;
os alertas de dependências ficam no [Dependabot](https://github.com/ifpebj-ti/controle-acesso-veiculos/security/dependabot).

## Visão geral

O projeto substitui formulários repetitivos e consultas manuais por um fluxo
rastreável de entrada e saída de veículos. O MVP atende quatro perfis:

| Perfil              | Responsabilidade atual                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| Porteiro            | opera entradas, saídas e consultas necessárias à portaria                                       |
| Vigilante           | assume o mesmo fluxo do Porteiro durante a substituição                                         |
| Setor de Transporte | consulta e encerra acessos gerais e gerencia cadastros, frota, motoristas, eventos e relatórios |
| Administrador       | reúne as funções de negócio e gerencia contas e permissões                                      |

O sistema reúne acessos gerais, histórico, frota institucional, motoristas
autorizados, eventos, resumo diário, gestão de contas, relatórios e auditoria
com escopo por perfil. A evolução da revisão de correções e da contingência
em papel é acompanhada nas issues [#610](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/610)
e [#712](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/712).

O estado confirmado, as hipóteses e as pendências estão na página
[Status do Projeto](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Status-do-Projeto).

## Código, release e homologação

| Etapa             | Referência                                                                                                                                                                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Código integrado  | A [main](https://github.com/ifpebj-ti/controle-acesso-veiculos/commits/main/) inclui a referência de recuperação (#929) e novos testes do cadastro de condutores (#930), incorporados após a v0.7.2.                                                                                            |
| Release publicada | A [v0.7.2](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.7.2), fonte `29043cf`, é a release mais recente verificada. Consulte as [notas da versão](docs/releases/0.7.2.md) e o [histórico de releases](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases). |
| Homologação       | A última implantação identificada na VM é a v0.6.1, fonte `2d2cd0b`. Veja o [guia rápido da versão](docs/validation/homologation-v061-quick-guide.md).                                                                                                                                          |

A atualização da VM segue um [processo de implantação explícito](docs/operations/versioned-container-deployment.md).
O [índice acadêmico](docs/validation/academic-delivery-index.md) reúne as
evidências da Unidade 1 e os critérios ainda abertos da Unidade 2.

## Arquitetura

```text
Navegador
   │
React + TypeScript + Nginx
   │ HTTP/API
ASP.NET Core (.NET 10)
   │
Application → Domain
   │
Infrastructure → EF Core → PostgreSQL 16
```

O monorepo usa um monólito modular com Clean Architecture adaptada. O domínio
não depende de ASP.NET Core, Entity Framework Core ou PostgreSQL; persistência e
migrations ficam em `Infrastructure`, e a API concentra o transporte HTTP e a
composição da aplicação.

| Área           | Tecnologias principais                                                                 |
| -------------- | -------------------------------------------------------------------------------------- |
| Frontend       | React 19, TypeScript, Vite, Tailwind CSS, React Router e Zod                           |
| Backend        | .NET 10 LTS, ASP.NET Core Minimal APIs e C#                                            |
| Dados          | Entity Framework Core 10, Npgsql e PostgreSQL 16                                       |
| Qualidade      | xUnit, Vitest, Testing Library, Testcontainers e axe-core                              |
| Infraestrutura | Docker, Compose, Nginx, GitHub Actions e GHCR                                          |
| Segurança      | RBAC no servidor, sessão renovável, auditoria, CodeQL, Trivy, SBOM, proveniência e ZAP |

Consulte o [contrato do pré-cadastro](docs/development/campus-driver-registry-contract.md)
e a [matriz de permissões](docs/architecture/transport-authorization-matrix.md)
para os fluxos por perfil e as regras aplicadas pela API.

## Início rápido com Docker

### 1. Pré-requisitos

- [Git](https://git-scm.com/downloads);
- [Docker Desktop](https://docs.docker.com/get-started/get-docker/) no Windows e
  macOS, ou Docker Engine com o plugin Compose no Linux;
- .NET SDK 10 e Node.js 24 LTS apenas para desenvolvimento fora dos containers.

Confirme a instalação:

```bash
docker --version
docker compose version
```

### 2. Preparar o ambiente local

Linux ou macOS com PowerShell 7 (`pwsh`):

```bash
cd infrastructure/docker
cp .env.example .env
pwsh -NoProfile -File ./New-DataProtectionCertificate.ps1
```

PowerShell:

```powershell
Set-Location infrastructure/docker
Copy-Item .env.example .env
./New-DataProtectionCertificate.ps1
```

O `.env` é ignorado pelo Git. Os valores do exemplo são fictícios e exclusivos
para loopback; altere as senhas antes de compartilhar o ambiente. O gerador
grava o PFX e sua senha como dois arquivos em `secrets/`, diretório ignorado
pelo Git. Não envie nenhum deles por chat, issue ou commit.

Execute o gerador antes da primeira subida do Compose. Se o Docker Desktop tiver
sido iniciado sem os secrets e criado diretórios vazios nos caminhos esperados,
pare a stack sem remover volumes e execute a recuperação explícita:

```powershell
docker compose down
./New-DataProtectionCertificate.ps1 -Force
```

Nesse caso, `-Force` substitui somente os dois marcadores vazios. O comando
recusa diretórios com conteúdo. Quando os arquivos já existem, `-Force` representa
uma rotação local intencional; não o utilize apenas para reiniciar a aplicação.
Produção segue a rotação controlada da ADR 0003 e um secret manager aprovado.

### 3. Construir e iniciar

```bash
docker compose config --quiet
docker compose up --build --detach --wait
docker compose ps
```

| Serviço      | Endereço local                       |
| ------------ | ------------------------------------ |
| Frontend     | <http://localhost:3000>              |
| API          | <http://localhost:8080>              |
| Saúde da API | <http://localhost:8080/health/ready> |
| PostgreSQL   | `localhost:5432`                     |

O Compose não aplica migrations automaticamente. Na primeira execução, siga
[Migrations](#migrations) antes de usar os fluxos da aplicação. Para criar contas
e cenários exclusivamente fictícios, use o
[inicializador de demonstração](infrastructure/demo/README.md).

Para encerrar sem apagar o volume do banco:

```bash
docker compose down
```

> [!CAUTION]
> Não execute `docker compose down --volumes` se os dados locais precisarem ser
> preservados.

## Imagens versionadas

Para obter as imagens da [última release publicada](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases/tag/v0.7.2):

```bash
docker pull ghcr.io/ifpebj-ti/controle-acesso-veiculos-backend:0.7.2
docker pull ghcr.io/ifpebj-ti/controle-acesso-veiculos-frontend:0.7.2
```

Os dois manifests incluem `linux/amd64` e `linux/arm64` e correspondem
à fonte `29043cf`. A release inclui a correção da glibc do backend (#923). O deploy segue o [runbook](docs/operations/versioned-container-deployment.md)
e as verificações da versão que será efetivamente implantada.

| Componente | Digest verificado da release `0.7.2`                                      |
| ---------- | ------------------------------------------------------------------------- |
| Backend    | `sha256:60148026261b2aac632d9b46443bb7ac633023f4c6f014838dcbdc3da1c4e671` |
| Frontend   | `sha256:3c287966d645b82ed5a325b085e15e1287427e9fc4709a81a2a94e6604882dce` |

### Qual referência usar

| Referência       | Uso                                 | Exemplo            |
| ---------------- | ----------------------------------- | ------------------ |
| versão semântica | implantação de uma release revisada | `:0.7.2`           |
| commit           | rastreabilidade técnica da CI       | `:sha-<commit>`    |
| digest           | fixação criptográfica exata         | `@sha256:<digest>` |

Atestações assinadas de proveniência e SBOM são mantidas no serviço GitHub
Artifact Attestations, sem criar versões OCI `sha256-...` nos packages. Quando
for necessário fixar uma imagem por digest, a sintaxe correta usa `@sha256:`, e
não `:sha256-`.

Os packages principais recebem novas imagens somente em tags Git revisadas no
formato `vMAJOR.MINOR.PATCH`. Pushes comuns na `main` continuam sendo validados,
mas não substituem a versão exibida no GHCR. Cada nova entrega recebe uma nova
versão conforme Semantic Versioning; uma versão publicada nunca é movida para
outro conteúdo.

O Compose de produção não contém `build` e exige a mesma versão para frontend e
backend:

```bash
cd infrastructure/docker
cp .env.production.example .env.production

docker compose \
  --env-file .env.production \
  --file docker-compose.production.yml \
  config --quiet

docker compose \
  --env-file .env.production \
  --file docker-compose.production.yml \
  pull
```

Antes de executar `up`, leia o
[guia de implantação versionada](docs/operations/versioned-container-deployment.md).
Esse arquivo é uma base reproduzível; não representa uma produção institucional
já provisionada.

## Versões e releases

O projeto segue [Versionamento Semântico](https://semver.org/lang/pt-BR/) a
partir da primeira release publicada:

- `MAJOR`: mudança incompatível;
- `MINOR`: funcionalidade compatível adicionada;
- `PATCH`: correção compatível.

As tags Git de release e as tags semânticas das imagens são imutáveis por política. Mudanças posteriores
ficam em [`Unreleased`](CHANGELOG.md#unreleased) até um Pull Request próprio de
release revisar o changelog, escolher a versão e criar a tag Git. Releases
anteriores, incluindo `v0.2.0`, permanecem disponíveis como histórico imutável.

Não confunda versões diferentes:

- a versão da release identifica o produto integrado;
- versões NuGet e npm identificam dependências;
- `version: 0.0.0` no `package.json` é metadado privado do pacote frontend e não
  identifica a release implantável;
- tags e digests das imagens identificam artefatos OCI.

Consulte o [`CHANGELOG.md`](CHANGELOG.md) e o
[processo de CI/CD](docs/development/ci-cd.md) antes de criar uma release.

## Desenvolvimento local

### Banco e configuração

Suba apenas o PostgreSQL:

```bash
cd infrastructure/docker
docker compose up --detach postgresql
```

Configure `ConnectionStrings__DefaultConnection` e
`Authentication__Jwt__SigningKey` somente no ambiente local. Não versione
credenciais nem reutilize os valores fictícios em ambiente compartilhado.

### Backend

```bash
dotnet restore src/backend/ControleAcessoVeiculos.slnx
dotnet build src/backend/ControleAcessoVeiculos.slnx --no-restore
dotnet run --project src/backend/ControleAcessoVeiculos.API --launch-profile http
```

A API de desenvolvimento usa <http://localhost:5118>. O documento OpenAPI fica
disponível em <http://localhost:5118/openapi/v1.json> e a interface interativa
Swagger UI em <http://localhost:5118/swagger>, ambos somente no ambiente
`Development`. A interface ajuda a consultar contratos e executar verificações
manuais com dados fictícios; ela não substitui testes automatizados, homologação
nem os controles de autorização aplicados pela API.

Para testar um endpoint protegido, execute `POST /auth/login` com uma conta
fictícia local, copie apenas o campo `accessToken`, selecione **Authorize** e
informe o token. Não registre nem compartilhe tokens, senhas ou cookies. Os
fluxos de renovação e logout também exigem cookie protegido e token CSRF e devem
ser validados pelo frontend ou pelos testes de integração próprios.

### Frontend

```bash
cd src/frontend
npm ci
npm run dev
```

O Vite informa o endereço, normalmente <http://localhost:5173>, e encaminha
`/api` para a API local. Consulte o [guia do frontend](src/frontend/README.md)
para a estrutura, os fluxos e as validações específicas.

### Migrations

Instale ou atualize a ferramenta compatível com EF Core 10:

```bash
dotnet tool update --global dotnet-ef --version 10.*
```

Com a connection string local configurada, execute da raiz:

```bash
dotnet ef database update \
  --project src/backend/ControleAcessoVeiculos.Infrastructure \
  --startup-project src/backend/ControleAcessoVeiculos.API
```

Não use `EnsureCreated` e não aplique migrations automaticamente no startup da
API. Produção exige backup verificado, revisão da migration e execução única por
um operador autorizado.

## Validação

Backend:

```bash
dotnet restore src/backend/ControleAcessoVeiculos.slnx
dotnet build src/backend/ControleAcessoVeiculos.slnx --no-restore
dotnet test src/backend/ControleAcessoVeiculos.slnx --no-build --no-restore
dotnet format src/backend/ControleAcessoVeiculos.slnx --no-restore --verify-no-changes
```

Frontend:

```bash
cd src/frontend
npm ci
npm test
npm run lint
npm run build
npx prettier --check .
```

Containers:

```bash
docker compose -f infrastructure/docker/docker-compose.yml config --quiet
docker buildx imagetools inspect \
  ghcr.io/ifpebj-ti/controle-acesso-veiculos-backend:0.7.2
docker buildx imagetools inspect \
  ghcr.io/ifpebj-ti/controle-acesso-veiculos-frontend:0.7.2
```

## Estrutura do repositório

```text
controle-acesso-veiculos/
├── .github/          # workflows, templates e instruções
├── docs/             # arquitetura, segurança, operação e validação
├── infrastructure/   # banco, dados fictícios, Dockerfiles e Compose
├── src/backend/      # API, Application, Domain, Infrastructure e testes
└── src/frontend/     # aplicação React e testes
```

## Segurança e operação

- não versione `.env`, tokens, chaves, senhas, dumps ou dados pessoais;
- use somente dados fictícios em demonstrações e evidências;
- autorização efetiva pertence à API, não à visibilidade de controles no frontend;
- JWT não é persistido no armazenamento web; a renovação usa cookie protegido,
  rotação, revogação e CSRF;
- imagens são analisadas com Trivy e publicadas com SBOM e proveniência;
- ZAP executa baseline passiva contra uma stack descartável;
- a homologação técnica na OCI mantém a VM privada atrás de Load Balancer e WAF;
  isso não substitui domínio e certificado confiáveis, observabilidade operada,
  backup protegido nem o exercício de restauração na tenancy.

Leia a [central de segurança](docs/security/README.md), a
[modelagem de ameaças](docs/security/threat-model.md) e o
[guia de desenvolvimento seguro](docs/security/secure-development-guide.md).

## Documentação

| Documento                                                                       | Finalidade                                          |
| ------------------------------------------------------------------------------- | --------------------------------------------------- |
| [Wiki](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki)              | visão completa, requisitos, arc42, produto e status |
| [Prontidão da Unidade 1](docs/validation/unit-1-readiness.md)                   | requisito acadêmico ligado à evidência              |
| [Preparação da Unidade 2](docs/validation/unit-2-readiness.md)                  | matriz de entregas, evidências e pendências         |
| [Homologação integrada](docs/validation/backend-mvp-homologation.md)            | roteiro dos quatro perfis                           |
| [Piloto operacional acompanhado](docs/validation/guided-operational-pilot.md)   | fases, gates, observação e resposta a ocorrências   |
| [CI/CD e containers](docs/development/ci-cd.md)                                 | workflows, tags, scans, SBOM e proveniência         |
| [Implantação versionada](docs/operations/versioned-container-deployment.md)     | pull, Compose, promoção e rollback                  |
| [Preflight da OCI](docs/operations/oci-homologation-preflight.md)               | conta, custo, limites e gates antes do Terraform    |
| [Borda HTTPS da homologação](infrastructure/oci/homologation/edge/README.md)    | proxy seguro, certificado e operação no host        |
| [Terraform da homologação](infrastructure/oci/homologation/terraform/README.md) | compartment, rede, VM, Bastion e orçamento          |
| [Continuidade](docs/operations/data-retention-and-continuity.md)                | retenção, backup, RPO/RTO e contingência            |
| [Observabilidade](docs/operations/observability.md)                             | logs, métricas e traces                             |
| [Convenções de commit](docs/development/commit-conventions.md)                  | branches, commits e Pull Requests                   |

Materiais acadêmicos complementares:

- [protótipo no Figma](https://www.figma.com/design/N6EOkXw8Ex7cZayyh4MJfY/Propotipagem?node-id=56-64&t=xA090z9jSE17HXUq-1);
- [slides semanais](https://canva.link/tjsp5iu5c5iwbdp).

## Contribuição

1. Abra ou confirme uma Issue com escopo e critérios de aceite.
2. Crie uma branch a partir da `main` atualizada.
3. Faça commits pequenos em inglês seguindo Conventional Commits.
4. Execute as validações proporcionais ao risco.
5. Abra um Pull Request com evidências, riscos e vínculo à Issue.
6. Aguarde revisão e checks obrigatórios antes do merge.

## Equipe do projeto

| Responsável                                                            | Área principal                   | Apoio                       |
| ---------------------------------------------------------------------- | -------------------------------- | --------------------------- |
| [Raíssa Beatriz Marinho dos Santos](https://github.com/Raissa-Beatriz) | frontend, UX/UI e acessibilidade | DevOps, infraestrutura e QA |
| [José Ernandes Gonçalves Costa](https://github.com/ErnandesCosta)      | backend e banco de dados         | DevOps, infraestrutura e QA |

## Licença

Distribuído sob a [Apache License 2.0](LICENSE).
