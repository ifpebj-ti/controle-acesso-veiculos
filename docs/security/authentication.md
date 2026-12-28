# Autenticação e autorização

## Estado

### Proxy reverso e origem HTTPS

O Nginx aceita somente os valores exatos `http` e `https` recebidos da borda e
usa o esquema da conexão como fallback. Outros valores de
`X-Forwarded-Proto` não são propagados.

Na implantação versionada, o TLS termina no proxy reverso e o backend permanece
sem porta publicada, acessível apenas pelo proxy na rede privada `edge`. O
contêiner da API processa um salto dos cabeçalhos encaminhados pelo proxy, que
sobrescreve `X-Forwarded-For` e `X-Forwarded-Proto`. O endereço enviado é o último
endereço público informado pela borda, e o limite de login vale por origem. O proxy
confia nesse cabeçalho somente quando a conexão vem de rede privada. Por isso, não
publique o frontend direto em uma rede interna sem um balanceador à frente: um
cliente dessa rede poderia inventar a própria origem. Assim, o ASP.NET Core
reconhece a origem HTTPS antes de emitir cookies `Secure`; essa confiança não
deve ser habilitada se o backend for exposto diretamente.

A fundação técnica da Issue #29 implementa login individual, provisionamento inicial controlado, criação, consulta, desativação e reativação administrativas de contas, hash de senha, bloqueio temporário, access token JWT, negação por padrão e políticas preliminares. A Issue #190 acrescenta o ciclo de vida de sessão controlado pelo servidor, a Issue #251 acrescenta a troca autenticada de senha e a Issue #258 acrescenta credencial temporária, troca obrigatória e redefinição administrativa. A Issue #220 consolida a decisão institucional do MVP: dois Administradores funcionais podem provisionar ou redefinir contas e entregam a credencial temporária diretamente ao titular. A observação do procedimento no ambiente real e a matriz final permanecem na Issue #162.

Em 14/10/2026 foi aceita a substituição do login cotidiano por Google OIDC,
registrada na [ADR 0005](../architecture/decisions/0005-google-oidc-and-emergency-access.md)
e na Issue #448. A transição está em uso na homologação: Porteiro, Vigilante e Setor de
Transporte entram pelo Google, e a senha existe só para contas locais do perfil
Administrador. Perfis, autorização, sessão da aplicação e auditoria continuam locais. O
texto abaixo descreve o contrato local, que vale para o Administrador, e a sessão, que vale
para todos.

## Decisões implementadas

- A base Google OIDC usa Authorization Code Flow com PKCE no backend, `state` e
  `nonce` validados pelo middleware, escopos mínimos `openid email profile` e
  cookie externo efêmero. O provedor permanece desabilitado por padrão e falha
  no startup quando habilitado sem Client ID/secret ou com caminho de retorno
  externo.
- O primeiro login Google aceita somente e-mail verificado que corresponda
  exatamente a uma conta local ativa previamente criada. O vínculo persiste o
  `sub` estável e único; logins posteriores usam esse identificador, não o
  e-mail mutável. Conflito entre proprietário do `sub` e proprietário do e-mail
  falha sem criar sessão.
- Quando o provedor está habilitado, contas operacionais novas são criadas com
  método `Google`, sem hash ou credencial temporária local. Porteiro, Vigilante
  e Setor de Transporte não podem usar `POST /auth/login`; o perfil Administrador
  não pode usar o callback Google. Uma conta operacional local preexistente é
  convertida atomicamente para Google no primeiro vínculo autorizado, removendo
  seu hash e revogando sessões anteriores. Com o provedor desabilitado, o modo
  local legado permanece disponível somente para desenvolvimento e migração
  controlada.
- Tokens, authorization code e segredos do Google não são persistidos nem
  enviados ao frontend. O callback cria a sessão local renovável, descarta o
  cookie externo e redireciona para um caminho local fixo com apenas o estado
  genérico `success` ou `denied`.

- Senhas usam `PasswordHasher` do ASP.NET Core Identity no formato V3, PBKDF2-HMAC-SHA512, salt aleatório por senha e 210.000 iterações.
- Quando um login válido usa um hash compatível, porém abaixo da configuração vigente, a API recalcula e persiste o hash antes de emitir a sessão. A atualização, a sessão e a auditoria compartilham a mesma unidade de trabalho; uma falha impede a emissão da credencial e desfaz todas as mudanças.
- A API nunca recebe nem persiste senha em texto simples fora da duração da requisição de login.
- Usuário desconhecido, inativo, bloqueado, perfil inativo e senha incorreta recebem a mesma resposta HTTP 401.
- Cinco senhas incorretas bloqueiam a conta por 15 minutos.
- O login também possui limite padrão de 30 requisições por minuto por endereço da conexão, sem fila; excesso retorna HTTP 429 sem revelar a existência da conta.
- A renovação de sessão não consome a cota do login. Por endereço da conexão, são 120 pedidos por minuto com cookie de sessão e 30 sem ele, em cotas separadas e sem fila; excesso retorna HTTP 429 com `Retry-After`.
- O login válido zera as tentativas anteriores.
- A resposta de login válido expõe somente JWT, expiração, identificador, e-mail normalizado, perfil ativo e o indicador `requiresPasswordChange`; nome, hash, bloqueio e demais estados internos da conta não fazem parte do contrato.
- O access token é assinado com HMAC-SHA256 e expira em 15 minutos.
- O login também cria uma família de sessão com duração absoluta de 12 horas e inatividade máxima de 15 minutos. Os valores são configuráveis, mas esses padrões refletem a decisão institucional registrada na Issue #268.
- Login e renovação informam a referência temporal e os prazos calculados pelo servidor nos cabeçalhos `X-Session-Server-Time`, `X-Session-Inactivity-Expires-At` e `X-Session-Absolute-Expires-At`, sem colocar credenciais no corpo ou nos cabeçalhos. O cliente calcula durações a partir da mesma referência para não depender de o relógio do tablet estar perfeitamente sincronizado.
- O token de renovação possui 256 bits gerados pelo gerador criptográfico do sistema, é opaco e é entregue somente em cookie `HttpOnly`, `SameSite=Strict` e de caminho restrito.
- Somente o SHA-256 do token de renovação é persistido. O valor bruto não integra DTO, banco, auditoria nem log.
- `POST /auth/refresh` rotaciona o token em uma transação, preserva a expiração absoluta e rejeita reutilização. A reutilização revoga toda a família conhecida. Um token trocado há no máximo 30 segundos ainda renova a sessão ativa, para quem recarrega a página antes de receber o novo cookie; só um token fica válido (#1131, [ADR 0001](../architecture/decisions/0001-secure-session-lifecycle.md)).
- `POST /auth/logout` revoga a família no servidor e expira o cookie. A desativação da conta também revoga suas sessões na mesma transação.
- `POST /auth/password` exige JWT válido, senha atual e uma nova senha de 12 a 128 caracteres. A nova senha não pode reutilizar a credencial atual.
- Cinco senhas atuais incorretas em 15 minutos, somando `POST /auth/password` e exportações PDF, pausam essas duas operações por cinco minutos com HTTP 429 e `Retry-After`. O login não é afetado. Consulte [limites e recuperação](local-auth-throttling.md).
- Cada conta possui uma versão de credencial incluída no JWT. A troca incrementa essa versão, portanto access tokens anteriores falham já na próxima requisição, sem aguardar os 15 minutos de validade.
- Troca do hash, incremento da versão, revogação de todas as sessões renováveis e auditoria ocorrem na mesma transação com bloqueio da conta no PostgreSQL. Duas requisições concorrentes não podem aceitar a mesma senha atual.
- A auditoria da troca registra somente as versões anterior e nova da credencial. Senha atual, senha nova, hashes, e-mail, JWT e refresh token não são copiados.
- A migration atribui versão `1` às contas existentes. JWTs emitidos por versões anteriores da API não possuem essa claim e são rejeitados após o deploy, exigindo novo login; essa invalidação conservadora é intencional.
- Renovação e logout exigem o par de tokens antifalsificação emitido por `GET /auth/csrf`; ausência ou inconsistência retorna HTTP 400 antes de acessar a sessão.
- O ASP.NET Core Data Protection usa um key ring durável compartilhado entre
  réplicas e protegido por certificado X.509 externo ao repositório. Produção e
  containers locais falham ao iniciar se volume, certificado ou senha não forem
  configurados, evitando fallback silencioso para chaves efêmeras.
- O token contém identificador do usuário, e-mail, perfil, versão da credencial,
  exigência de troca de senha, identificador único do token e família de sessão.
- A política global exige autenticação. Login, health checks e OpenAPI em desenvolvimento são exceções explícitas.
- OpenAPI não é publicado fora do ambiente `Development`.
- O primeiro administrador é criado somente por comando explícito, fora da superfície HTTP.
- Depois do bootstrap, somente `users:manage` pode criar uma conta individual em `POST /users`.
- A criação administrativa exige que `password` seja omitido; qualquer valor enviado é rejeitado. Com Google habilitado, contas operacionais são pré-autorizadas sem senha local. Contas Administrador locais e o modo legado de desenvolvimento recebem credencial temporária com 144 bits de entropia, devolvida uma única vez com `Cache-Control: no-store`.
- Credenciais temporárias expiram em 30 minutos por padrão e são consumidas atomicamente no primeiro login. Tentativas posteriores recebem o mesmo HTTP 401 genérico; a sessão restrita criada no primeiro uso continua válida apenas para troca de senha, renovação e logout. Somente o hash e os estados técnicos mínimos são persistidos, e a conta não acessa operações de negócio antes de concluir `POST /auth/password`.
- `POST /users/{id}/temporary-credential` permite somente ao Administrador redefinir outra conta local ativa com motivo categorizado. Contas Google, vinculadas ou pendentes, são rejeitadas. A operação incrementa a versão, revoga sessões, registra auditoria transacional e retorna a nova credencial uma única vez.
- `PUT /users/{id}/profile` permite somente ao Administrador alterar o perfil de outra conta ativa mediante justificativa. A autoalteração e a remoção do último Administrador ativo são rejeitadas. A operação é serializada, revoga todas as sessões e registra em auditoria os perfis, métodos de autenticação e versões de credencial anterior e nova, sem copiar senha, hash ou identificador externo.
- Os quatro perfis permanecem únicos, sem variante de "Administrador mestre". Ao promover uma conta operacional para Administrador, a identidade Google é desvinculada e o servidor emite uma credencial local temporária de uso único. Ao retirar o perfil Administrador, a credencial local é apagada e a conta passa ao método Google pendente de vínculo. Trocas entre Porteiro, Vigilante e Setor de Transporte preservam o vínculo Google existente.
- Dois Administradores funcionais são os responsáveis institucionais pelo provisionamento e pela recuperação de acesso no MVP. A credencial temporária gerada pelo servidor deve ser entregue diretamente ao titular, sem planilha, issue, log ou mensageria não aprovada. Porteiro, Vigilante e Setor de Transporte não recebem poder de redefinição; recuperação automática por e-mail, SMS, MFA ou SSO não foi adotada neste recorte.
- Login bem-sucedido e o momento do bloqueio temporário geram auditoria `Login` associada ao usuário, na mesma unidade de trabalho da mudança de estado.
- Somente `users:manage` consulta, desativa ou reativa contas; auto-desativação e remoção do último Administrador ativo são rejeitadas.
- A API confirma a cada requisição autenticada que a conta e o perfil do JWT permanecem ativos.
- Desativação e reativação são auditadas atomicamente sem duplicar nome ou e-mail.
- Criação administrativa registra o Administrador como ator; o bootstrap registra origem `Bootstrap` com ator nulo, pois ainda não existe usuário autenticado.

O access token continua curto e inclui `sid`, o identificador estável da família
de sessão. A API confirma conta, perfil, versão da credencial e sucessor ativo
daquela família em cada requisição. Logout e revogação por reuso impedem também
o uso dos access tokens da família, sem aguardar seu TTL. Rotação normal mantém
a família válida; sessões independentes são preservadas. A versão da credencial
continua invalidando todas as famílias após uma troca de senha. Tokens legados
sem `sid` são recusados; consultar a [ADR 0001](../architecture/decisions/0001-secure-session-lifecycle.md)
para compatibilidade e implantação.

Não armazenar JWT ou refresh token em `localStorage`, `sessionStorage`, logs ou
mensagens de erro. A identidade retornada ajuda a montar a interface, mas o
frontend não decide autorização. A auditoria não guarda e-mail, senha, JWT,
refresh token, hash, cookie, IP ou tentativas de usuário inexistente. Falha na
persistência obrigatória de sessão e auditoria impede emitir a credencial.

O procedimento de armazenamento, rotação, resposta a comprometimento, backup e
restauração do key ring está registrado na
[ADR 0003](../architecture/decisions/0003-protected-data-protection-key-ring.md).

A homologação completa do Google mantém os critérios e as fontes dos ensaios
registrados, sem confundir configuração com aceite. A
[promoção de 11/11](../validation/backend-runtime-rollout-2026-11-11.md)
identifica frontend `7dd02a6` e backend `812b71e`, com sucesso e uma recarga
relatados por José como Porteiro; não é observação independente do agente nem
validação de todos os cenários. Enquanto `Authentication:Google:Enabled` for
`false`, os endpoints de início e conclusão respondem como indisponíveis e o
frontend mantém a ação Google visível e desabilitada.

O procedimento planejado para indisponibilidade do provedor, uso individual de
contas de emergência, retorno ao serviço e preservação de evidências está no
[runbook de contingência de identidade Google](../operations/google-identity-contingency.md).
Ele só se torna executável depois da implementação e homologação da Issue #449.

### Rotas públicas do Google OIDC

Na topologia conteinerizada, o navegador inicia o fluxo por
`/api/auth/google/start`. O prefixo `/api` é removido pelo proxy antes de a
requisição chegar à API. O retorno do provedor usa a rota pública exata
`/signin-google`, encaminhada diretamente ao mesmo caminho no backend, sem passar
pelo fallback da SPA. Portanto, o cliente OAuth do ambiente deve cadastrar como
redirect URI `https://<host-da-aplicação>/signin-google`.

Não configure `/api/signin-google`: isso faria o caminho público divergir do
`Authentication:Google:CallbackPath` validado pelo middleware. A rota de callback
não é uma tela, não deve ser aberta manualmente e continua protegida por `state`,
nonce, cookie de correlação de curta duração e HTTPS. Cada ambiente usa host,
cliente e segredo próprios.

O [roteiro de configuração Google em homologação](../operations/google-oidc-setup.md)
descreve o cliente web, o segredo por arquivo, o override Compose opcional e o
ensaio necessário para distinguir configuração pronta de login homologado.

## Integração do frontend

A Issue #461 integra a decisão no frontend React. A tela consulta
`GET /auth/providers` sem cache. “Continuar com Google” só permite iniciar o
acesso quando a resposta validada informa `googleEnabled: true`. Com `false`,
o botão permanece visível e desabilitado, com mensagem de indisponibilidade.
A ausência de contas autorizadas não controla a exibição; a API verifica o
acesso após a autenticação. Falha na descoberta mantém o estado de erro e não
habilita o botão. O início usa navegação completa
para `/auth/google/start`, sem `fetch`, popup ou SDK Google. O formulário de
e-mail e senha só aparece depois da ação “Entrar com usuário e senha”, indicada
como “Acesso administrativo”, em uma visualização exclusiva na mesma rota. A
ação “Voltar” apaga o formulário e restaura o foco ao acionador. O acesso permanece
exclusivo do perfil Administrador; o backend continua impondo o método aceito.

No retorno `/login?status=success`, o frontend remove o parâmetro e restaura a
sessão local pelo ciclo CSRF e refresh existente. `status=denied`, descoberta
indisponível e retorno sem sessão válida produzem mensagens genéricas e
acessíveis. Nenhum parâmetro concede perfil, e-mail e domínio não são usados
para inferir autorização. HTTPS, domínio e cliente OAuth são configuração externa;
sua disponibilidade já registrada não encerra os critérios pendentes. A correlação
do cenário de conta não pré-autorizada continua limitada pelas evidências existentes:
uma mensagem genérica não comprova retrospectivamente o ramo interno da negação.

O access token fica em uma variável de módulo e no contexto React apenas durante
a aba aberta. Ele é anexado pelo interceptor do Axios, nunca é colocado em URL,
estado de rota, log, mensagem de erro, `localStorage` ou `sessionStorage`.
`GET /auth/csrf`, `POST /auth/refresh` e `POST /auth/logout` já estão integrados,
e múltiplas abas coordenam a renovação sem ler o cookie `HttpOnly`. A Issue #268
acrescenta o encerramento coordenado após 15 minutos sem atividade humana; uma
renovação automática em segundo plano não pode reiniciar esse prazo.

A interface filtra rotas e navegação usando exclusivamente `profileName`
devolvido pela API. A filtragem reduz confusão, mas não é autorização. A matriz
do servidor continua prevalecendo, inclusive no acesso operacional excepcional
do Administrador. Essas ações ficam fora de seu menu rotineiro, mas uma rota
compatível não contradiz a política do backend.

Foram consideradas e rejeitadas neste incremento as seguintes alternativas:

- `localStorage`, por manter o JWT disponível a scripts após recarregamentos e
  ampliar a janela de exposição em um incidente de XSS;
- `sessionStorage`, por continuar disponível a scripts durante toda a aba;
- um refresh token retornado em JSON ou persistido pelo JavaScript, por ampliar a
  exposição em um incidente de XSS;
- aumentar isoladamente a duração do JWT, porque amplia a janela de abuso e não
  oferece rotação, detecção de reutilização nem revogação no servidor.

Credencial incorreta, conta inativa e bloqueio temporário permanecem
indistinguíveis na interface porque a API retorna o mesmo 401 por segurança. O
frontend não tenta inferir o motivo. Respostas 403 exibem acesso negado sem dados
do recurso, e indisponibilidade não gera confirmação falsa de login.

## Configuração

Os valores públicos de emissor, audiência e validade ficam em `appsettings.json`.
A chave de assinatura é obrigatória e deve possuir pelo menos 32 caracteres. Em
produção, forneça um caminho absoluto para o arquivo protegido:

```text
Authentication__Jwt__SigningKeyFile=/run/secrets/jwt-signing-key
```

O valor direto `Authentication__Jwt__SigningKey` permanece compatível com testes
e desenvolvimento local, mas a API rejeita a configuração ambígua dos dois
mecanismos. O mesmo carregador aceita
`ConnectionStrings__DefaultConnectionFile` e
`Authentication__Google__ClientSecretFile`. Arquivos ausentes, vazios, relativos
ou acima de 16 KiB fazem o startup falhar sem incluir o conteúdo na mensagem.

Nunca versionar a chave real. Ambientes diferentes devem usar chaves diferentes.
Uma troca de chave invalida os tokens emitidos anteriormente.

O ciclo de sessão aceita as configurações públicas abaixo:

```text
Authentication__Session__InactivityTimeoutMinutes
Authentication__Session__AbsoluteLifetimeHours
Authentication__Session__RefreshCookieName
```

Os limites aceitos no startup são, respectivamente, 5–240 minutos e 1–24 horas,
com duração absoluta obrigatoriamente superior à inatividade. Em produção, os
cookies usam `Secure`; por isso, a aplicação publicada precisa de HTTPS. No
Compose, o Nginx mantém a arquitetura same-origin e reescreve o caminho externo
de `/auth` para `/api/auth`. Outros proxies devem fazer adaptação equivalente sem
ampliar o cookie para todo o site.

O Compose identifica explicitamente a API como `LocalContainer`. Nesse ambiente
de desenvolvimento, e somente nele, os cookies não usam `Secure` porque a stack
é servida por HTTP local. `Development` e `Testing` possuem o mesmo tratamento;
qualquer outro ambiente exige cookie `Secure` e HTTPS. `LocalContainer` não deve
ser usado em implantação institucional.

O Compose local persiste o key ring em volume e protege os XMLs com o certificado
X.509 gerado fora do Git por `New-DataProtectionCertificate.ps1`. Recriar somente
o container não deve perder as chaves; remover o volume, o PFX ou sua senha
invalida o material protegido e exige recuperação controlada. Múltiplas réplicas
ou produção precisam de armazenamento durável compartilhado e secret manager
aprovados. Essa dependência não deve ser simulada por chave versionada.

Os limites de login são configuráveis por `RateLimiting__LoginPermitLimit` e
`RateLimiting__LoginWindowSeconds`. Alterações para produção devem considerar
NAT compartilhado, observabilidade e teste de carga. A API não
publica porta no host e aceita um único salto encaminhado pelo Nginx, que informa o
endereço do cliente.

As cotas de renovação são configuráveis por `RateLimiting__SessionRefreshPermitLimit`,
`RateLimiting__SessionRefreshWindowSeconds`, `RateLimiting__AnonymousRefreshPermitLimit`
e `RateLimiting__AnonymousRefreshWindowSeconds`. A renovação fica fora da cota global
por endereço, para que pedidos anônimos não consumam a cota do login. O cookie só
escolhe entre as duas cotas: o valor não é conferido nesse ponto nem vira chave.
Quem inventar um cookie disputa a cota de quem tem sessão no mesmo endereço, mas não a
do login. As cotas valem por endereço de origem. Pessoas na mesma rede, como a do
campus, dividem a mesma cota.

A troca de senha possui limite próprio por usuário autenticado, configurável por
`RateLimiting__PasswordChangePermitLimit` e
`RateLimiting__PasswordChangeWindowSeconds`. Os valores iniciais permitem cinco
tentativas por minuto, sem fila.

A validade da credencial temporária é configurável por
`TemporaryCredential__LifetimeMinutes`. O startup aceita de 5 minutos a 24
horas; o valor padrão de 30 minutos é hipótese operacional do MVP. Alterar essa
configuração não substitui a observação do procedimento no ambiente real.

## Provisionamento inicial

Depois de aplicar as migrations, configure temporariamente `BootstrapAdmin__Name`, `BootstrapAdmin__Email` e `BootstrapAdmin__Password` e execute:

```bash
dotnet run --project src/backend/ControleAcessoVeiculos.API -- --bootstrap-admin
```

O comando cria uma pessoa, o perfil `Administrador` e a primeira conta somente quando a tabela de usuários está vazia. Pessoa, conta e auditoria são persistidas na mesma transação. A auditoria usa ator nulo e origem explícita de sistema, sem nome, e-mail, senha ou hash. O comando não abre endpoint anônimo nem imprime credenciais. Remova as três variáveis logo após o uso.

Administradores autenticados podem criar outras contas pelo endpoint `POST /users`. Nome, e-mail e perfil preliminar são obrigatórios, e `password` deve ser omitido para que a API gere a credencial temporária. A resposta é o único momento em que o valor bruto aparece, e o Administrador deve entregá-lo diretamente ao titular sem copiar para planilhas, issues, logs ou mensageria não aprovada. Esse procedimento e a existência de dois Administradores funcionais foram validados institucionalmente em 21 de setembro de 2026. O titular usa essa credencial uma vez, fica restrito ao fluxo de troca e define sua senha permanente. Se perder a sessão antes de concluir, precisa solicitar nova redefinição; reabrir o uso do mesmo segredo enfraqueceria o controle contra reutilização. `GET /users` pesquisa nome ou e-mail, informa o estado da credencial sem expor segredo e limita cada página a 100 itens. `DELETE /users/{id}` desativa sem apagar o histórico; `POST /users/{id}/reactivation` reativa e limpa tentativas e bloqueio temporário anteriores. Uma credencial temporária vencida exige nova redefinição administrativa.

## Políticas preliminares

| Política                             | Perfis                                                   |
| ------------------------------------ | -------------------------------------------------------- |
| `operations:read`                    | Porteiro, Vigilante, Setor de Transporte e Administrador |
| `transportation-registry:read`       | Setor de Transporte e Administrador                      |
| `access:operate`                     | Porteiro, Vigilante e Setor de Transporte                |
| `access-records:register-entry`      | Porteiro e Vigilante                                     |
| `access-records:review`              | Porteiro, Vigilante, Setor de Transporte e Administrador |
| `access-records:correct`             | Porteiro, Vigilante e Setor de Transporte                |
| `access-corrections:review`          | Setor de Transporte                                      |
| `access-records:exceptionally-close` | Porteiro, Vigilante e Setor de Transporte                |
| `transportation:review`              | Setor de Transporte e Administrador                      |
| `operations:summary:read`            | Porteiro, Vigilante, Setor de Transporte e Administrador |
| `event-authorizations:read`          | Porteiro, Vigilante, Setor de Transporte e Administrador |
| `event-authorizations:manage`        | Setor de Transporte                                      |
| `institutional-vehicles:read`        | Porteiro, Vigilante, Setor de Transporte e Administrador |
| `institutional-vehicles:manage`      | Setor de Transporte                                      |
| `vehicles:correct-type`              | Setor de Transporte                                      |
| `institutional-drivers:read`         | Porteiro, Vigilante, Setor de Transporte e Administrador |
| `institutional-drivers:manage`       | Setor de Transporte                                      |
| `campus-drivers:manage`              | Setor de Transporte                                      |
| `paper-reconciliation:manage`        | Setor de Transporte                                      |
| `audits:read`                        | Setor de Transporte e Administrador                      |
| `reports:read`                       | Setor de Transporte e Administrador                      |
| `users:manage`                       | Administrador                                            |

Esses nomes estão centralizados e não pertencem ao Domain. A matriz do MVP foi
registrada na Issue #75 e continua revisável durante a homologação. O Setor de
Transporte mantém os cadastros e decide as correções; a entrada geral fica com Porteiro
e Vigilante. O Vigilante possui as mesmas permissões do Porteiro porque apenas o
substitui quando necessário. Desde 26/12/2026 (#1104) o Administrador gerencia contas
e perfis e consulta a operação, sem alterá-la. As políticas de leitura são separadas
das de escrita para que a consulta não conceda uma mudança. A lista completa por
função está na [matriz de autorização](../architecture/transport-authorization-matrix.md).

## Evoluções após a Issue #29

- validar ajustes solicitados durante a homologação da matriz da Issue #75;
- validar o resumo operacional diário durante a homologação e definir se haverá conferência formal ou exportação;
- observar a entrega direta da credencial temporária e calibrar sua validade durante a homologação da Issue #162;
- decidir se haverá integração com identidade institucional;
- validar no tablet da portaria a política de inatividade da Issue #268, já implementada;
- definir retenção e limpeza operacional das sessões revogadas e expiradas;
- validar com o provedor real a promoção, a remoção de perfil e o novo vínculo Google depois de uma mudança administrativa;
- proteger os endpoints de negócio com as políticas validadas.

## Validação automatizada

Os testes cobrem login válido e seu contrato mínimo de identidade, credenciais inválidas, usuário inativo, bloqueio após cinco tentativas, atualização progressiva de hash sem regravação desnecessária, atomicidade da atualização, auditoria mínima sem dados sensíveis, rollback quando a auditoria falha, limite de requisições correlacionado, acesso sem token, acesso permitido, acesso negado por perfil, criação e pesquisa administrativas, revogação imediata por desativação, reativação, auto-desativação, concorrência entre administradores, ator de sistema e upgrade/downgrade seguro da auditoria. O ciclo de sessão acrescenta testes de cookie, ausência de segredo no corpo e no banco, CSRF, rotação, replay, concorrência, inatividade, duração absoluta, logout, perfil inativo, revogação por desativação e rollback. A troca autenticada acrescenta testes de senha atual incorreta, reutilização, validação, revogação, invalidação imediata do JWT, concorrência, rate limiting, auditoria mínima e rollback. Credenciais temporárias acrescentam geração pelo servidor, expiração, restrição operacional, troca obrigatória, autorização administrativa, revogação, concorrência, auditoria sem segredo e rollback transacional. Os testes de persistência usam PostgreSQL real e dados, senhas e chaves fictícios exclusivos do ambiente temporário.

## Evidência automatizada do protocolo Google — Issue #448

`GoogleOidcProtocolTests` exercita o middleware real com metadados fictícios
estáticos e backchannel bloqueado. Os cenários verificam code flow com PKCE
S256, escopos mínimos, emissão de state/nonce e cookies Secure/HttpOnly restritos
ao callback, negação de state ausente/adulterado, ausência do cookie de correlação,
recusa do provedor e repetição dessa recusa, além de conclusão sem identidade
externa. Nenhum desses caminhos deve criar sessão da aplicação ou consultar o
provedor; os testes verificam a ausência dessas requisições.

`GoogleOidcSignedTokenTests` complementa essa evidência na Issue #561: um
backchannel em memória devolve um ID token fictício assinado com RSA efêmero.
O callback real aceita o caso válido e rejeita assinatura, emissor, audiência,
expiração ou nonce inválidos e e-mail não verificado. A troca verifica que o
verificador PKCE corresponde ao desafio enviado. O caso válido emite somente
o cookie de identidade externa temporária, sem concluir a autorização da conta
ou criar a sessão operacional. Não há chamadas externas nem acesso ao banco.

Esses cenários não comprovam troca de código com um provedor real,
replay de código bem-sucedido ou interoperabilidade com o Google.
O login real em HTTPS com contas autorizadas foi relatado pelo titular em 26/12/2026 na
Issue #448. Esse relato não substitui o ensaio do cancelamento no Google (#593).
As falhas retornam mensagem genérica em português, sem incluir state, código ou
segredo. O acesso administrativo local e as regras de perfil não são alterados.

Referência do middleware:
[OpenIdConnectOptions — Microsoft](https://learn.microsoft.com/en-us/dotnet/api/microsoft.aspnetcore.authentication.openidconnect.openidconnectoptions).

## Contrato HTTP do método de autenticação nas contas

A listagem administrativa `GET /users`, a criação `POST /users` e a alteração
`PUT /users/{id}/profile` representam `authenticationMethod` como texto `Local`
ou `Google`. A API mapeia o enum interno para o DTO HTTP; valores numéricos do
domínio não compõem esse contrato público. `externalIdentityLinked` é booleano
e informa somente a existência do vínculo, nunca o `subject` ou um token Google.
Paginação, filtros e demais campos públicos da listagem são preservados.

A Issue #542 corrige a serialização numérica identificada no ensaio real do
candidato frontend #530, que valida esse campo estritamente. A regressão integrada
verifica o JSON de contas Local e Google e o conjunto de propriedades expostas.
Não há mudança de perfil, persistência ou regra de autenticação nesta correção.

## Recuperação na reativação — candidato #663

A reativação simples `POST /users/{id}/reactivation` permanece disponível para
contas Google e preserva seu vínculo. Para uma conta Local suspensa, o candidato
retorna HTTP 409 com `local_reactivation_requires_credential_reset`, sem ativá-la.
Isso evita restabelecer uma senha possivelmente comprometida.

O novo `POST /users/{id}/reactivation-with-reset` exige `users:manage` e corpo
`{ "reason": "SuspeitaComprometimento" }`, ou outro motivo do catálogo de
redefinição já existente. Em conta Local inativa, reativação, nova credencial,
incremento de versão, revogação de sessões e auditoria são gravados na mesma
transação, sob bloqueio da conta. A resposta 200 usa o contrato
`{ temporaryCredential, temporaryCredentialExpiresAtUtc }`, entregue uma vez,
com `no-store`; a senha anterior não autentica. O primeiro uso consome a
credencial e restringe a sessão à troca obrigatória conforme a política existente.

Conta já ativa ou Google e auto-operação retornam conflito; motivo inválido
retorna 400; conta inexistente retorna 404. A operação usa o limitador de troca
de senha já adotado. Não é recuperação automática por e-mail nem redefinição
da senha do provedor. O fluxo de conta ativa em `temporary-credential` mantém
seu contrato. A auditoria não contém a nova credencial, hash ou identificador Google.

Se a resposta se perder após o commit, não repetir a reativação automaticamente:
ela já pode ter concluído. Conferir o estado; um Administrador pode emitir outra
credencial pelo fluxo de redefinição de conta ativa, com nova justificativa.
Concorrentes não recebem duas credenciais pela reativação: só uma transação
pode converter o estado inativo em ativo.

A interface precisa distinguir Local/Google, exibir a credencial nova uma única
vez e orientar sua entrega protegida. **Este contrato é candidato, não está
implantado e depende de integração com o frontend antes da liberação.** O botão
antigo não deve ser apresentado como capaz de concluir uma reativação Local.
A validação local inclui falha de auditoria injetada, verificando rollback do
estado, hash e versão; o ensaio integrado com a interface permanece pendente.

Referências: [OWASP — recuperação de conta](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
e [OWASP — autenticação](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).
