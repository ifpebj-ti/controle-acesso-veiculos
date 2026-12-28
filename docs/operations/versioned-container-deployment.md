# Implantação com imagens versionadas

## Objetivo e limite

O Nginx preserva apenas `http` ou `https` quando a borda informa o protocolo e
usa o esquema da conexão como fallback. O Load Balancer/Caddy deve sobrescrever
esse cabeçalho; valores arbitrários enviados pelo cliente não são repassados.

O backend não publica porta no host. Apenas o proxy na rede privada `edge` o
alcança e sobrescreve os cabeçalhos encaminhados. Por isso, a configuração de
produção habilita o processamento de `X-Forwarded-For` e
`X-Forwarded-Proto`: a API recupera o esquema HTTPS original e pode emitir os
cookies `Secure` do ciclo de sessão. Não reutilize essa configuração com a porta
do backend exposta diretamente.

O arquivo `infrastructure/docker/docker-compose.production.yml` executa a mesma
versão publicada do frontend e do backend no GitHub Container Registry (GHCR).
Ele não contém `build`: o host de destino baixa os artefatos que a CI já
construiu, analisou e associou a uma release.

Essa configuração torna a implantação repetível, mas não significa que exista
um ambiente institucional de produção aprovado. Antes de uso real ainda são
obrigatórios servidor administrado, DNS, terminação HTTPS, gestão externa de
segredos, firewall, backup protegido, monitoramento e autorização institucional.

## Estado observado na homologação

### Atualização de 28/12/2026 — Issue #1145

A homologação usa a `v0.9.0`, com 34 migrations. Consulte o
[registro da promoção](../validation/release-090-rollout-2026-12-28.md).

### Atualização de 26/12/2026 — Issue #1099

A homologação passou para a `v0.8.0`, com 31 migrations. Consulte o
[registro da promoção](../validation/release-080-rollout-2026-12-26.md). O roteiro
repetível está na skill `promover-homologacao`, em `.claude/skills/`.

### Atualização de 18/11/2026

A release `0.5.0` está publicada e instalada na homologação, fonte `eaccd72`,
frontend/backend GHCR fixados por digest e 23 migrations. Backup restaurado,
SQL transacional/idempotente, 46 verificações HTTPS e controles HTTP do
frontend passaram. Google e dados foram preservados. A autenticação Google
pelo titular após a promoção e as demais evidências operacionais mantêm seus
limites próprios. Consulte o [registro da promoção](../validation/release-050-rollout-2026-11-18.md).

### Atualização de 11/11/2026 — Issue #677

Backend promovido à main `812b71e`, runtime 10.0.15 confirmado no container,
frontend `7dd02a6` e PostgreSQL preservados. Backup restaurado em banco temporário,
rollback e configuração conferidos; 162/162 testes HTTPS passaram nos três perfis
locais disponíveis. Não foi nova release GHCR nem aplicação de migrations.
José confirmou a continuidade como Porteiro após login Google e uma recarga;
é relato do titular, separado da descoberta do provedor e dos ensaios do agente.
Consulte [identidades, verificações e limites](../validation/backend-runtime-rollout-2026-11-11.md).

A release `0.5.0` está somente em draft, acompanhada na #686. A promoção urgente
não autoriza substituir o frontend candidato pela main sem composição revisada.

### Atualização de 10/11/2026 — Issue #657

O backend foi promovido à fonte `2689402`, com artefato AMD64 identificado,
scan/SBOM, backup restaurado em banco temporário e rollback preparado. O frontend
permaneceu `7dd02a6`; configuração e banco foram preservados. Passaram 162
verificações HTTPS nos três perfis locais disponíveis. José também relatou
login Google autorizado e continuidade como Porteiro após uma recarga, sem
observação independente do agente. A conta fictícia de Porteiro com senha já
estava indisponível antes da promoção.

Não houve nova release estável, migration ou movimentação da tag `0.4.0`. A
promoção usa imagem candidata explícita e overlay operacional; não se deve
confundi-la com as imagens da release descritas abaixo. A fonte do código não
atualiza automaticamente a VM. Identidades, resultados e limites estão na
[evidência da promoção](../validation/backend-security-rollout-2026-11-10.md).

### Registro histórico de 25–28/10/2026

Em 25 de outubro de 2026, a homologação técnica executava frontend, API e
PostgreSQL saudáveis com a release `v0.4.0`, atrás de Load Balancer e OCI WAF. A
promoção é deliberadamente manual: alterações na `main` não atualizam a VM até que
uma nova release revisada seja publicada e `DEPLOYMENT_VERSION` seja alterada.

O hostname temporário `dat.ernandescosta.me` resolve para a borda protegida e usa
certificado público confiável; o TLS termina no Load Balancer e HSTS é entregue
pela borda. Ele não é o domínio institucional definitivo. A renovação automática
do certificado, o backup protegido, a observabilidade operada e a homologação
institucional continuam pendentes;
portanto, o ambiente permanece classificado como homologação, não produção.

### Código incorporado e configuração implantada

A fotografia de 28/10/2026 distingue três estados verificáveis:

| Estado                     | Evidência                                                                                                        | Limite                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Release implantada         | Imagens frontend e backend `0.4.0`                                                                               | Não contém automaticamente commits posteriores da `main`                   |
| Correção operacional na VM | `AllowedHosts` explícito, processamento do protocolo encaminhado e configuração de Nginx montada somente leitura | Ajuste controlado e temporário para restaurar o ciclo de sessão HTTPS      |
| Implementação na `main`    | PR #518: segredos por arquivo; #520: hostname; #524: HTTPS encaminhado; #521: callback dedicado                  | Precisa de nova release e promoção para integrar a configuração definitiva |

Após a correção operacional, readiness, login administrativo fictício, CSRF e
refresh responderam HTTP 200; logout respondeu HTTP 204. O refresh manteve
cookie `Secure` e `HttpOnly`. Esse ensaio não habilitou Google OIDC e não
comprovou a migração dos segredos de runtime para arquivos na VM.

O encaminhamento de `/signin-google` está incorporado ao código do Nginx na
`main`. Ele deve ser confirmado novamente na imagem da próxima release; não se
deve inferir sua implantação a partir do merge do PR. A autenticação Google
depende também do cliente OAuth externo, segredo protegido e teste com o
provedor. O WAF possui base provisionada, com validação operacional completa
pendente na Issue #468.

## Seleção da release

Escolha uma versão publicada na
[página de releases](https://github.com/ifpebj-ti/controle-acesso-veiculos/releases).
Use a versão sem o prefixo `v` em `DEPLOYMENT_VERSION`. As notas da release
registram os digests dos manifests de frontend e backend. Confirme ambas as
imagens e a arquitetura da VM antes de alterar a configuração implantada.

Com `DEPLOYMENT_VERSION` preenchida na sessão para a versão escolhida, confira
os manifests sem alterar a stack:

```bash
docker buildx imagetools inspect "ghcr.io/ifpebj-ti/controle-acesso-veiculos-backend:${DEPLOYMENT_VERSION}"
docker buildx imagetools inspect "ghcr.io/ifpebj-ti/controle-acesso-veiculos-frontend:${DEPLOYMENT_VERSION}"
```

Os digests devem corresponder às notas e os manifests devem conter
`linux/amd64` e `linux/arm64`. A presença de uma tag Git, por si só, apenas
identifica a fonte. A etapa de publicação valida as duas imagens antes de
publicar as notas com os digests.

O GHCR armazena as imagens. Proveniência e SBOM assinados permanecem no
GitHub Artifact Attestations. Use `imagem@sha256:<digest>` quando precisar
fixar o conteúdo exato. Uma versão publicada deve preservar seus digests.

Os packages principais são canais de release. Pushes comuns na `main` executam
as validações, mas não publicam uma nova versão. Em uma tag Git revisada, a CI
publica as variantes e o manifesto por commit, registra as atestações no GitHub
e então aplica a tag `MAJOR.MINOR.PATCH` ao mesmo digest. Não são criadas tags
`latest` ou `main`, nem versões OCI auxiliares para as atestações.

## Pré-requisitos

- Docker Engine com o plugin Compose;
- acesso de leitura aos packages do GHCR, caso não sejam públicos;
- versão semântica já publicada para as duas imagens;
- banco com backup verificado e migrations compatíveis com a versão escolhida;
- proxy reverso com HTTPS no mesmo host ou em uma rede de confiança.

O Compose não publica portas do backend ou do PostgreSQL. O frontend fica, por
padrão, disponível somente em `127.0.0.1:8080`, para que um proxy HTTPS no host
seja o único ponto de entrada. Cookies de sessão são `Secure` no ambiente
`Production`; portanto, abrir essa porta diretamente por HTTP serve apenas para
diagnóstico de disponibilidade e não para autenticação.

## Preparação segura

Na pasta `infrastructure/docker`, crie um arquivo local a partir do exemplo:

```bash
cp .env.production.example .env.production
chmod 600 .env.production
```

No PowerShell:

```powershell
Set-Location infrastructure/docker
Copy-Item .env.production.example .env.production
```

Defina no arquivo local:

- `DEPLOYMENT_VERSION`: a mesma versão publicada de frontend e backend, sem o prefixo `v`;
- `ALLOWED_HOSTS`: a lista explícita do domínio público esperado pela API e
  `localhost`, usado somente pela verificação de saúde interna. Não use `*`;
- caminhos absolutos para três arquivos protegidos: senha do PostgreSQL,
  connection string do backend e chave JWT;
- certificado PFX de Data Protection fornecido pelo secret manager, sua senha e o
  nome de um volume externo compartilhado pelas réplicas;
- endereço e porta de loopback que o proxy HTTPS acessará.

O `.env.production` é ignorado pelo Git e contém somente caminhos e configuração
não secreta. O Compose monta os arquivos como secrets somente leitura, evitando
que os valores apareçam nas variáveis retornadas por `docker inspect`. Essa
proteção local não substitui um secret manager: restrinja os arquivos ao
operador e nunca envie seu conteúdo por issue, Pull Request, chat ou log.

Em 27 de outubro de 2026, uma stack descartável construída a partir do PR da
Issue #516 comprovou que backend e PostgreSQL iniciam lendo esses arquivos, que
os valores não aparecem em `docker inspect` nem nos logs e que a recriação do
backend aceita rotação e rollback da chave JWT. O ensaio usou somente valores
aleatórios efêmeros, removeu contêineres, redes, volumes e arquivos ao terminar e
não acessou a homologação.

Prepare os arquivos fora do repositório. A senha usada na connection string deve
ser exatamente a mesma do arquivo do PostgreSQL; prefira base64url ou hexadecimal
aleatório para não introduzir delimitadores na connection string:

```text
# postgresql-password.txt
VALOR_ALEATORIO

# database-connection.txt (uma única linha)
Host=postgresql;Port=5432;Database=controle_acesso;Username=controle_acesso_app;Password=VALOR_ALEATORIO;GSS Encryption Mode=Disable

# jwt-signing-key.txt (ao menos 32 bytes aleatórios)
CHAVE_ALEATORIA
```

No Linux, aplique `chmod 600` e mantenha o diretório inacessível para outros
usuários. O proprietário dos arquivos lidos pelo backend deve permitir acesso
ao UID efetivo da imagem não root. Um arquivo `root:root` em modo `0600` não
fica legível para a aplicação apenas por ser declarado como secret no Compose.
Confira o UID da imagem escolhida e ajuste somente os arquivos destinados a
esse serviço, sem trocar o conteúdo nem conceder leitura a todos.

Exemplo para **um arquivo do backend**, com imagem já obtida e caminho absoluto
protegido; repita a verificação para connection string, chave JWT, PFX, senha do
PFX e, quando habilitado, segredo Google:

```bash
candidate_image=ghcr.io/ifpebj-ti/controle-acesso-veiculos-backend:VERSAO_REVISADA
runtime_uid=$(docker run --rm --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --entrypoint /bin/sh "$candidate_image" -ec 'id -u')
case "$runtime_uid" in ''|*[!0-9]*|0) exit 1 ;; esac
sudo chown "$runtime_uid" /CAMINHO_ABSOLUTO/segredo-do-backend
sudo chmod 600 /CAMINHO_ABSOLUTO/segredo-do-backend
docker run --rm --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges \
  --mount type=bind,source=/CAMINHO_ABSOLUTO/segredo-do-backend,target=/run/secrets/probe,readonly \
  --entrypoint /bin/sh "$candidate_image" -ec 'test -r /run/secrets/probe'
```

O comando verifica permissão sem imprimir o conteúdo e não inicia a API. Não
use esse exemplo para alterar indiscriminadamente arquivos de PostgreSQL ou de
outros serviços: cada imagem tem seu próprio processo de inicialização.
Preserve o acesso do operador pela administração do host. `config --quiet`
valida o modelo, mas não comprova que o usuário do contêiner consegue ler cada
arquivo. Em secrets locais por arquivo, não presuma remapeamento de proprietário
por `uid`, `gid` ou `mode`; confira a [documentação do Compose](https://docs.docker.com/reference/compose-file/services/#secrets)
e teste o acesso efetivo. Rastreabilidade: #583, reprodução com conteúdo fictício.

O backend falha no startup quando um caminho é relativo, o arquivo não
existe, está vazio, excede 16 KiB ou quando valor direto e arquivo são fornecidos
ao mesmo tempo. O conteúdo nunca integra a mensagem de erro.

Crie o volume externo antes da primeira implantação. Em um host único ele pode
ser um volume Docker; em topologia distribuída deve apontar para armazenamento
durável compartilhado, como um mount privado do OCI File Storage:

```bash
docker volume create controle-acesso-veiculos-data-protection
```

O caminho informado em `DATA_PROTECTION_CERTIFICATE_FILE` deve existir no host,
permitir leitura pelo processo backend e administração somente pelos operadores
autorizados, sem leitura pública, e conter um PFX com chave privada.
O Compose o monta como secret somente leitura. Não coloque PFX, senha ou XML do
key ring junto das imagens, do repositório ou dos artefatos de CI.

Se os packages forem privados, autentique o Docker com uma credencial pessoal
de escopo mínimo `read:packages`. Não armazene o token em arquivo do projeto:

```bash
gh auth token | docker login ghcr.io --username SEU_USUARIO --password-stdin
```

## Rotação dos segredos de execução

Faça uma rotação por vez, em janela autorizada. Preserve temporariamente a versão
anterior em armazenamento protegido para rollback e nunca imprima o conteúdo:

1. gere o novo valor por fonte criptograficamente segura;
2. grave-o em um arquivo novo com proprietário e modo restritos;
3. quando for a senha do banco, atualize primeiro a credencial no PostgreSQL e a
   connection string correspondente de forma coordenada;
4. altere somente o caminho local aplicável no `.env.production`;
5. valide `docker compose config --quiet` e recrie apenas o serviço consumidor;
6. confirme readiness, login, renovação de sessão e ausência do valor em
   `docker inspect` e logs;
7. após a janela de observação, descarte a versão anterior pelo procedimento
   aprovado.

Se a validação falhar, restaure o caminho anterior, recrie somente o serviço
afetado e repita os testes. A rotação da chave JWT encerra a validade dos access
tokens existentes. A troca do certificado de Data Protection ou do key ring tem
impacto adicional em antifalsificação e deve seguir a ADR 0003, não este fluxo
simples.

## Implantação

Os exemplos seguintes devem ser executados em `infrastructure/docker`:

```bash
docker compose \
  --env-file .env.production \
  --file docker-compose.production.yml \
  config --quiet

docker compose \
  --env-file .env.production \
  --file docker-compose.production.yml \
  pull
```

O `pull` deve resolver duas imagens com a mesma versão:

```text
ghcr.io/ifpebj-ti/controle-acesso-veiculos-backend:<versão>
ghcr.io/ifpebj-ti/controle-acesso-veiculos-frontend:<versão>
```

Registre os digests resolvidos no histórico da implantação. Para uma implantação
institucional, verifique também as atestações conforme
[`docs/development/ci-cd.md`](../development/ci-cd.md).

O Compose não aplica migrations automaticamente. Isso evita que toda réplica da
API altere o schema ao iniciar. Antes da promoção, um operador autorizado deve:

1. criar e testar a leitura de um backup recente, incluindo a estratégia de
   restauração em destino isolado;
2. comparar a lista de migrations da tag Git com todos os IDs em
   `__EFMigrationsHistory` no banco de destino;
3. revisar o SQL idempotente completo quando houver migrations faltantes.
   Algumas podem ter identificador anterior ao último registrado no banco;
4. ensaiar a aplicação em uma cópia descartável com schema compatível, verificar
   as migrations esperadas e repetir o SQL para confirmar idempotência;
5. confirmar o caminho de rollback. O retorno das imagens depende de
   compatibilidade com o schema atualizado. Se o rollback exigir restauração,
   prepare o destino separado e o ponto verificado antes da promoção;
6. aplicar o SQL aprovado por um caminho administrativo protegido e conferir
   novamente o histórico antes de iniciar as imagens candidatas.

No ensaio de preparação da v0.6.0, a base fictícia v0.5.1 passou de 23 para
25 migrations, mantendo 25 na segunda aplicação. As duas faltantes tinham
IDs anteriores ao último registrado. A Issue #382 reúne as evidências a
conferir na VM antes da promoção.

### Verificação prévia: motorista com uso aberto duplicado

A migration `20261225162115_PreventDuplicateOpenInstitutionalDriverUsage` cria o
índice único parcial `ux_usos_institucionais_motorista_aberto`, que permite um só
uso institucional aberto por motorista. Antes de aplicá-la, execute a consulta de
leitura abaixo no banco de destino. Ela retorna somente identificadores:

```sql
SELECT motorista_id, count(*) AS usos_abertos, array_agg(id ORDER BY id) AS usos
FROM dbo.usos_veiculos_institucionais
WHERE status IN ('EmUso', 'PendenteRetorno')
GROUP BY motorista_id
HAVING count(*) > 1
ORDER BY motorista_id;
```

- Sem linhas: siga com o plano de promoção.
- Com linhas: confirme cada viagem com o setor de Transporte e registre os
  retornos pendentes pela aplicação, para manter a auditoria. Não altere nem
  apague os registros por SQL. Repita a consulta até não haver linhas.

Se ainda houver duplicidade, a migration para com uma mensagem própria, sem
alterar registros e sem entrar em `__EFMigrationsHistory`. A tabela fica
bloqueada para escrita durante a verificação e a criação do índice; aplique em
janela controlada.

O rollback da migration remove apenas o índice e preserva os registros. Uma
imagem anterior funciona com o índice presente, mas responde com erro interno,
sem gravar a saída, quando o motorista já tem uso aberto. Se for preciso manter a
imagem anterior, reverta também esta migration, com SQL revisado e gerado por
`dotnet ef migrations script` da migration atual para a anterior.

Depois dessa etapa controlada, inicie os serviços:

```bash
docker compose \
  --env-file .env.production \
  --file docker-compose.production.yml \
  up --detach --remove-orphans --wait

docker compose \
  --env-file .env.production \
  --file docker-compose.production.yml \
  ps
```

O resultado esperado é PostgreSQL, backend e frontend saudáveis. A validação
funcional deve usar o domínio HTTPS, não a porta HTTP de loopback.

Antes de liberar o ambiente aos testadores, confirme que a interface e a API
aceitam o mesmo hostname público:

```bash
curl --fail --show-error --silent \
  --output /dev/null \
  --write-out '%{http_code}\n' \
  "https://${APP_HOSTNAME}/login"

curl --fail --show-error --silent \
  "https://${APP_HOSTNAME}/api/health/ready"
```

As duas chamadas devem responder HTTP 200. Uma resposta `400 Invalid Hostname`
na API indica divergência entre o hostname publicado e `ALLOWED_HOSTS`; corrija
a lista explícita e recrie somente o backend. Não use `AllowedHosts=*` como
atalho, pois isso remove uma defesa contra cabeçalhos `Host` forjados.

Um operador autorizado pode executar a alteração transacional pela sessão
temporária do OCI Bastion, sem imprimir o arquivo de ambiente:

```bash
sudo infrastructure/oci/homologation/scripts/Update-AllowedHosts.sh \
  --deployment-directory /opt/controle-acesso-veiculos \
  --environment-file /etc/controle-acesso-veiculos/.env.production \
  --project-name cav-hml \
  --hostname dat.ernandescosta.me
```

O script aceita somente hostname DNS minúsculo e explícito, exige exatamente
uma entrada `ALLOWED_HOSTS` no arquivo protegido informado por caminho absoluto,
exige o nome explícito do projeto Compose existente, valida o modelo e recria
apenas o backend desse projeto. Informar o projeto evita criar redes, volumes ou
contêineres paralelos por diferença no diretório de execução. O arquivo de
ambiente fica separado dos artefatos implantados e não deve ser movido, ligado
simbolicamente ou impresso. Se a validação ou a substituição falhar, o script
restaura o arquivo anterior e tenta recolocar o backend conhecido. O operador
ainda deve executar os testes públicos de readiness, login e renovação de sessão
antes de encerrar a mudança.

Depois de substituir o backend, obtenha um token antifalsificação, substitua a
instância e valide o mesmo par em uma operação protegida. HTTP 400 nesse ensaio
indica `ApplicationName`, volume ou certificado divergente entre réplicas.

Inclua o key ring no plano de backup, mas mantenha o PFX e sua senha no cofre de
segredos. Restaure os dois componentes por canais separados e teste em ambiente
isolado. Em caso de comprometimento da chave privada, substitua certificado e key
ring de forma controlada e encerre as sessões de maneira conservadora.

## Atualização e rollback

### Pacotes da imagem e atualização do runtime

Fixar o runtime .NET não atualiza, por si só, os pacotes Ubuntu de uma imagem
armazenada em cache. A correção da Issue #626 trata separadamente `apt` e
`libapt-pkg6.0t64`, conforme o
[USN-8996-1 da Canonical](https://ubuntu.com/security/notices/USN-8996-1).
No Ubuntu 24.04, ambos devem estar em `2.8.4ubuntu0.1` ou versão posterior.
O Dockerfile usa HTTPS nos arquivos oficiais de repositório, desabilita novas
tentativas no bootstrap e valida as versões instaladas antes de concluir a
camada. Assinaturas de pacotes e validação TLS permanecem habilitadas.

Reconstrua com `--pull` e confira as versões com `dpkg-query`, o inventário SBOM
e os scans de ambas as arquiteturas na imagem final. Os gates CRITICAL e HIGH
corrigível permanecem ativos; não crie exceção de CVE para fazer o CI passar.
O resultado pertence ao digest e à base do scanner daquela execução.

Um PR corrigido não atualiza a VM. A promoção exige imagem identificada, backup
e rollback compatíveis, preservando os arquivos externos, a configuração
Google, a janela explícita de testes locais e o banco. A checagem da imagem
hospedada é uma evidência separada; não declare que ela foi corrigida apenas
porque o Dockerfile ou uma execução de CI mudou.

### Primeira promoção após os ajustes de HTTPS

Se o destino ainda executar a versão histórica `0.4.0`, antes de atualizar:

1. publicar uma nova release revisada que inclua os PRs #518, #520, #524 e #521,
   após concluir o incremento funcional escolhido;
2. preservar os arquivos de configuração anteriores em armazenamento restrito,
   registrar a versão e os digests e verificar backup e compatibilidade do banco;
3. preparar os arquivos externos de senha do PostgreSQL, connection string e
   chave JWT com os valores de runtime vigentes, sem imprimi-los ou fazer rotação
   incidental; montar apenas o Compose novo sobre a configuração antiga falha
   por ausência das novas variáveis de caminho;
4. confirmar que a imagem backend escolhida implementa a leitura por arquivo
   e definir os caminhos no ambiente protegido, retirando os valores diretos;
5. usar explicitamente o projeto `cav-hml`, o diretório implantado e o arquivo
   de ambiente protegido em todos os comandos Compose;
6. retirar a montagem temporária `nginx.issue-523.conf` no Compose candidato
   para carregar a configuração embutida na imagem nova, mantendo a cópia
   anterior disponível até validar o resultado;
7. renderizar e validar o candidato com `config --quiet`, promover e verificar
   saúde, login, CSRF, refresh, logout e caminho do callback pela borda HTTPS;
8. confirmar, sem publicar os valores, que os segredos deixaram o ambiente dos
   contêineres e que somente os caminhos dos arquivos estão configurados;
9. registrar a versão aplicada e remover o ajuste temporário somente após a
   validação completa; se falhar, restaurar conjuntamente Compose, ambiente,
   montagem Nginx e imagens anteriores, preservando os volumes.

Não remova o arquivo Nginx enquanto houver contêiner usando sua montagem. O
rollback exige o conjunto de configurações compatível com a imagem antiga,
não apenas a alteração de `DEPLOYMENT_VERSION`. Não publique a configuração
renderizada, pois versões anteriores ainda podem conter valores sensíveis.

Para atualizar, altere somente `DEPLOYMENT_VERSION` para uma release revisada,
faça backup, aplique as migrations controladas e execute novamente `pull` e
`up --detach --wait`. Não use `main` ou `latest` como versão de implantação.

Para rollback da aplicação, restaure a versão anterior no arquivo local e
execute novamente os mesmos comandos. Se a release nova alterou o schema, não
faça downgrade no escuro: siga a estratégia revisada para aquela migration ou
restaure banco e aplicação a partir do mesmo ponto de recuperação.

Para parar a aplicação sem apagar os dados:

```bash
docker compose \
  --env-file .env.production \
  --file docker-compose.production.yml \
  down
```

Não acrescente `--volumes` em ambiente com dados que precisem ser preservados.
Consulte também o
[`procedimento de continuidade`](data-retention-and-continuity.md).

## Falha transitória de rede no refresh APT (#673)

O build mantém HTTPS e `Acquire::Retries=0` durante o bootstrap protegido do
cliente APT. O refresh usa `--error-on=any`: falha ao baixar qualquer índice,
inclusive por DNS, impede avançar para a instalação. São feitas no máximo três
invocações explícitas, com esperas de um e dois segundos e timeout HTTPS de 15
segundos. Não é garantia de sucesso em indisponibilidade prolongada.

O padrão anterior do APT podia emitir warnings e terminar `update` sem falha,
mesmo sem índices novos. A comparação mínima de versões já recusava o pacote
vulnerável; a mudança torna a causa explícita e evita a tentativa de instalação
com metadados incompletos. Versões mínimas, assinaturas, TLS e gates Trivy não
foram reduzidos, nem foi adotado fallback HTTP ou outro mirror.

Quando o CI falhar com DNS comprovado, pode-se repetir uma vez o job falho no
mesmo SHA. Esse resultado não deve ser atribuído a outro commit e não substitui
a revisão de uma falha persistente ou de scanner. O log não precisa expor
configuração ou credenciais para distinguir a etapa de build da aplicação.

Referência: [APT — error-on=any](https://manpages.ubuntu.com/manpages/noble/man8/apt-get.8.html).

## Metadados da aplicação — Issue #761

As próximas imagens recebem version/revision/source OCI explícitos no estágio
final. A CI calcula o SHA do checkout real; uma tag vX.Y.Z gera versão X.Y.Z,
enquanto PR/main recebem dev-SHA. O build local sem argumentos declara dev e
unknown, em vez de herdar a versão Ubuntu/Nginx. A CI confere os rótulos por
image inspect nas duas arquiteturas, antes de prosseguir aos scanners.

Rótulos auxiliam identificação, mas não substituem digest ou proveniência
assinada. Nenhuma imagem 0.5.0 será sobrescrita. A mudança exige revisão e uma
próxima versão para chegar à hospedagem. ARG contém somente metadados públicos,
nunca segredos. Referência: [escopo de argumentos Docker](https://docs.docker.com/build/building/variables/).
