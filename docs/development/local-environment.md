# Ambiente local

Guia completo para executar, desenvolver e validar o DAT na própria máquina. O
[README](../../README.md) traz o caminho curto.

## Executar com Docker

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
[inicializador de demonstração](../../infrastructure/demo/README.md).

Para encerrar sem apagar o volume do banco:

```bash
docker compose down
```

> [!CAUTION]
> Não execute `docker compose down --volumes` se os dados locais precisarem ser
> preservados.

## Desenvolver fora dos contêineres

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
`/api` para a API local. Consulte o [guia do frontend](../../src/frontend/README.md)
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
```

### Percursos no navegador

Os testes de `tests/browser` percorrem as telas no Chromium com o frontend, a API
e o PostgreSQL reais. Precisam de Docker em execução e Node.js 24:

```bash
cd tests/browser
npm ci
npm test
```

O `npm test` baixa o Chromium do Playwright na primeira vez, sobe um conjunto só
dele, aplica as migrations, cria contas fictícias, percorre as telas e remove o
que criou. O projeto do Compose se chama `cav-browser-<código>`, usa portas livres
e só atende nesta máquina, então não interfere no ambiente de desenvolvimento. As
senhas são sorteadas a cada execução e não aparecem na saída. O que vem depois de
`--` vai para o Playwright:

```bash
npm test -- --grep "Porteiro"
```

- Quando um percurso falha, `artifacts/browser` guarda as mensagens e as capturas.
- Não publique um trace do Playwright. Ele guarda senha, cookie e token.
- Todos os perfis entram pelo formulário de e-mail e senha, que a API aceita. Em
  produção, Porteiro e Setor de Transporte usam o Google, que fica fora do teste.
- O Compose local usa o ambiente `LocalContainer`, em que os cookies não levam
  `Secure`. O teste confere a sessão e o Web Locks, que `localhost` permite, mas não
  o atributo `Secure`.
- Se a execução for encerrada à força, remova o que sobrou pelo nome mostrado no início:

  ```bash
  docker rm --force cav-browser-<código>-migrations
  docker image rm --force cav-browser-<código>-migrations
  docker compose -p cav-browser-<código> down --volumes --rmi local
  ```

## Números de versão

Não confunda versões diferentes:

- a versão da release identifica o produto integrado;
- versões NuGet e npm identificam dependências;
- `version: 0.0.0` no `package.json` é metadado privado do pacote frontend e não
  identifica a release implantável;
- tags e digests das imagens identificam artefatos OCI.
