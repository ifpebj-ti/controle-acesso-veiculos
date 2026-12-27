<div align="center">

<img src="docs/assets/readme/banner.svg" alt="DAT, controle de acesso de veículos do IFPE Campus Belo Jardim" width="100%">

Registra quem entra e quem sai do campus de carro, acompanha a frota oficial e
gera as fichas de controle que antes eram preenchidas à mão.

**[Abrir a homologação](https://dat.ernandescosta.me/login)** ·
[Executar na sua máquina](#início-rápido-com-docker) ·
[Manual de uso](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Manual-de-Uso) ·
[Wiki](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki)

[![Release](https://img.shields.io/github/v/release/ifpebj-ti/controle-acesso-veiculos?display_name=tag)](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases)
[![CI Backend](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-backend.yml/badge.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-backend.yml)
[![CI Frontend](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-frontend.yml/badge.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-frontend.yml)
[![CI Containers](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-containers.yml/badge.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-containers.yml)
[![Code Quality](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/dynamic/github-code-quality/codeql/badge.svg?branch=main)](https://github.com/ifpebj-ti/controle-acesso-veiculos/security/quality)
[![Code Scanning](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/dynamic/github-code-scanning/codeql/badge.svg?branch=main)](https://github.com/ifpebj-ti/controle-acesso-veiculos/security/code-scanning)
[![Backend coverage-lines](https://raw.githubusercontent.com/ifpebj-ti/controle-acesso-veiculos/coverage-badges/coverage-lines.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-backend.yml)
[![Backend coverage-branches](https://raw.githubusercontent.com/ifpebj-ti/controle-acesso-veiculos/coverage-badges/coverage-branches.svg)](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/workflows/ci-backend.yml)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

</div>

> [!IMPORTANT]
> A homologação serve para demonstração e testes com dados fictícios. O uso
> oficial no campus ainda depende do aceite da portaria e do Setor de Transporte.

## Conheça o sistema

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/readme/tour.png">
  <img src="docs/assets/readme/tour.gif" alt="Telas do DAT com dados fictícios: resumo do dia, registro de entrada, veículos no campus, relatórios e tema escuro" width="100%">
</picture>

<table>
<tr>
<td width="50%" valign="top">

**Na portaria**

Busca por placa ou nome, dados já conhecidos preenchidos e registro de entrada
em poucos toques. Funciona em computador, tablet e celular.

</td>
<td width="50%" valign="top">

**No Setor de Transporte**

Frota, motoristas, eventos com vagas, quilometragem e pedidos de correção
reunidos em uma lista do que falta decidir.

</td>
</tr>
<tr>
<td valign="top">

**Quando o sistema cai**

A portaria anota em papel. Depois, uma pessoa digita as linhas com o horário
real e outra confere.

</td>
<td valign="top">

**Na prestação de contas**

PDF no modelo das fichas oficiais, histórico pesquisável e auditoria que mostra
quem fez cada alteração.

</td>
</tr>
</table>

## Como funciona

```mermaid
flowchart LR
  A([Veículo chega]) --> B{Já veio antes?}
  B -- Sim --> C[Confirma quem dirige]
  B -- Não --> D[Informa placa e condutor]
  C --> E[Entrada registrada]
  D --> E
  E --> F[Aparece em Acessos em aberto]
  F --> G[Saída registrada]
  G --> H[(Histórico, relatório e auditoria)]
```

| Perfil | O que faz | Como entra |
| --- | --- | --- |
| Porteiro e Vigilante | Registram entradas, saídas e viagens da frota | Google |
| Setor de Transporte | Cuida dos cadastros, dos eventos, das correções e dos relatórios | Google |
| Administrador | Gerencia contas e consulta a operação, sem alterar registros | E-mail e senha |

O servidor confere a permissão em cada operação. Veja a
[matriz completa](docs/architecture/transport-authorization-matrix.md).

## Início rápido com Docker

Você precisa do Git, do Docker com Compose, do PowerShell e do .NET SDK 10, que
aplica o esquema do banco.

```powershell
git clone https://github.com/ifpebj-ti/controle-acesso-veiculos.git
Set-Location controle-acesso-veiculos/infrastructure/docker
Copy-Item .env.example .env
./New-DataProtectionCertificate.ps1
docker compose up --build --detach --wait
```

Depois, [aplique as migrations](docs/development/local-environment.md#migrations) e
crie as [contas fictícias](infrastructure/demo/README.md). A tela abre em
<http://localhost:3000> e a API em <http://localhost:8080/health/ready>.

Linux, macOS, desenvolvimento sem contêiner e solução de problemas estão no
[guia do ambiente local](docs/development/local-environment.md).

> [!CAUTION]
> `docker compose down --volumes` apaga o banco local. Para só parar, use
> `docker compose down`.

## Arquitetura

```mermaid
flowchart LR
  U([Navegador]) -->|HTTPS| N[Nginx e React]
  N -->|"/api"| API
  subgraph B [Backend .NET 10]
    API[API] --> APP[Application] --> DOM[Domain]
    INF[Infrastructure] --> APP
    API --> INF
  end
  INF --> DB[(PostgreSQL 16)]
  API -.-> G([Google OIDC])
```

Um repositório e um monólito modular. O domínio não conhece banco nem HTTP.

| Área | Tecnologias |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS e Zod |
| Backend | .NET 10, Minimal APIs, Entity Framework Core e QuestPDF |
| Testes | xUnit, Testcontainers, Vitest, Testing Library, axe-core e k6 |
| Entrega | Docker, GitHub Actions, GHCR e Oracle Cloud |
| Segurança | CodeQL, Trivy, ZAP, SBOM e proveniência assinada |

```text
src/frontend/     aplicação React
src/backend/      API, Application, Domain, Infrastructure e testes
infrastructure/   Docker, banco, borda, backup e verificações da CI
docs/             contratos, decisões, operação, segurança e evidências
.claude/          agentes e rotinas usados no desenvolvimento
```

## Encontre o que precisa

| Quero | Vá para |
| --- | --- |
| Usar o sistema | [Manual de uso](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Manual-de-Uso) |
| Saber o que está pronto | [Status do projeto](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Status-do-Projeto) e [changelog](CHANGELOG.md) |
| Desenvolver | [Ambiente local](docs/development/local-environment.md), [mapa do projeto](docs/development/project-map.md) e [guia do frontend](src/frontend/README.md) |
| Contribuir | [Como contribuir](CONTRIBUTING.md) e [convenção de commits](docs/development/commit-conventions.md) |
| Publicar ou voltar uma versão | [Implantação versionada](docs/operations/versioned-container-deployment.md) e [CI/CD](docs/development/ci-cd.md) |
| Recuperar o sistema | [Retenção e continuidade](docs/operations/data-retention-and-continuity.md) |
| Avaliar a segurança | [Central de segurança](docs/security/README.md) e [modelo de ameaças](docs/security/threat-model.md) |
| Conferir as entregas acadêmicas | [Índice acadêmico](docs/validation/academic-delivery-index.md) |
| Ver todos os documentos | [Índice da documentação](docs/README.md) |

Materiais de apoio: [protótipo no Figma](https://www.figma.com/design/N6EOkXw8Ex7cZayyh4MJfY/Propotipagem?node-id=56-64&t=xA090z9jSE17HXUq-1)
e [slides semanais](https://canva.link/tjsp5iu5c5iwbdp).

## Segurança e dados

- Use apenas dados fictícios em testes, imagens e issues.
- Nunca envie senha, chave, token, `.env` ou cópia do banco ao repositório.
- Encontrou uma falha? Siga a [política de segurança](SECURITY.md), sem abrir uma issue pública.

## Equipe

| Pessoa | Área principal |
| --- | --- |
| [Raíssa Beatriz Marinho dos Santos](https://github.com/Raissa-Beatriz) | Frontend, experiência de uso e acessibilidade |
| [José Ernandes Gonçalves Costa](https://github.com/ErnandesCosta) | Backend e banco de dados |

DevOps, infraestrutura e qualidade são compartilhados. Projeto Integrador do
IFPE Campus Belo Jardim, com o Setor de Transporte do campus.

## Licença

[Apache License 2.0](LICENSE).
