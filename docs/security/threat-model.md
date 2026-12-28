# Modelagem de ameaças

## Identificação

**Sistema:** Controle de Acesso de Veículos do IFPE — Campus Belo Jardim

**Método:** diagrama de fluxo de dados e classificação STRIDE

**Versão:** 3.10

**Data de referência:** 3 de novembro de 2026

**Rastreabilidade:** Issues #550, #537, #540 e #26, #67, #69, #71, #73, #76, #78, #90, #102, #104, #106, #190, #191, #196, #210, #213, #214, #218, #220, #227, #251, #258, #355, #441, #448, #469 e #1032

## Objetivo e limites

Esta modelagem identifica riscos de segurança e privacidade no desenho atual e
planejado do sistema. Ela cobre frontend, API, PostgreSQL, containers, GitHub,
CI/CD, operação local, homologação técnica na OCI e backups.

Permanecem fora da comprovação de prontidão institucional:

- matriz definitiva de autorização;
- auditoria transversal e imutável;
- homologação institucional dos fluxos integrados, incluindo contas, eventos, auditoria e relatórios; a existência de endpoints e testes não equivale ao aceite observado;
- ambiente institucional de produção;
- renovação automática do certificado da homologação e domínio institucional definitivo;
- backup protegido de produção, política de recuperação e contingência;
- collector, armazenamento, painéis, alertas e resposta operacional de observabilidade.

O documento deve ser atualizado quando esses componentes forem projetados ou
implementados.

## Metodologia

STRIDE organiza ameaças em falsificação de identidade, adulteração, repúdio,
divulgação de informação, negação de serviço e elevação de privilégio. O processo
adotado é: desenhar o fluxo, identificar fronteiras de confiança, enumerar riscos,
definir mitigações e validar sua implementação.

Essa abordagem segue o processo do
[Microsoft Threat Modeling Tool](https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-getting-started).
Os controles são complementados pelo
[OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/)
e pelo
[NIST SSDF SP 800-218](https://csrc.nist.gov/pubs/sp/800/218/final).

## Modelo visual no OWASP Threat Dragon

O arquivo
[`controle-acesso-veiculos-threat-model.json`](controle-acesso-veiculos-threat-model.json)
é a representação visual versionada deste documento para OWASP Threat Dragon
2.x. Ele contém o fluxo principal, a cadeia de entrega, as fronteiras de
confiança e as ameaças `TM-01` a `TM-28` associadas aos elementos relevantes.

O JSON não substitui esta fonte textual: probabilidades, impactos, riscos
residuais e decisões institucionais continuam detalhados aqui. Mudanças de
arquitetura devem atualizar os dois artefatos na mesma revisão.

## Escala de risco

| Valor | Probabilidade                      | Impacto                                                                |
| ----: | ---------------------------------- | ---------------------------------------------------------------------- |
|     1 | Improvável no desenho atual        | Efeito localizado e recuperável                                        |
|     2 | Possível ou dependente de condição | Interrupção ou exposição limitada                                      |
|     3 | Provável sem controle              | Exposição pessoal, perda de integridade ou indisponibilidade relevante |

O nível é `probabilidade × impacto`:

- 1–2: baixo;
- 3–4: médio;
- 6–9: alto.

A classificação orienta prioridade, mas não substitui decisão institucional.

## Ativos

| Ativo                                                             | Necessidade de proteção                     |
| ----------------------------------------------------------------- | ------------------------------------------- |
| Dados de pessoas e documentos opcionais                           | Confidencialidade, finalidade e minimização |
| Placas, vínculos e histórico de acesso                            | Confidencialidade e integridade             |
| Itinerários e quilometragens                                      | Integridade e acesso restrito               |
| Eventos, responsáveis, áreas, períodos e autorizações de veículos | Confidencialidade, integridade e finalidade |
| Credenciais, sessões e hashes                                     | Confidencialidade e resistência a fraude    |
| Perfis e permissões                                               | Integridade e menor privilégio              |
| Auditoria                                                         | Integridade, disponibilidade e não repúdio  |
| Banco e migrations                                                | Integridade, disponibilidade e recuperação  |
| Código, workflows e dependências                                  | Integridade da cadeia de suprimentos        |
| Configurações e segredos                                          | Confidencialidade e rotação                 |
| Continuidade da portaria                                          | Disponibilidade e reconciliação confiável   |

## Atores

- porteiro e vigilante;
- Setor de Transporte;
- administrador autorizado;
- equipe de desenvolvimento e operação;
- GitHub Actions e serviços de dependências;
- Google como provedor externo de identidade;
- pessoa externa sem autenticação;
- usuário autenticado mal-intencionado;
- atacante com acesso à rede, dispositivo ou credencial;
- fornecedor ou dependência comprometida.

## Fluxo de dados

```mermaid
flowchart LR
    User[Usuário da portaria ou transporte]
    Browser[Navegador]
    Frontend[Frontend React e Nginx]
    Api[API ASP.NET Core]
    Db[(PostgreSQL)]
    Logs[Logs e auditoria]
    Backup[(Backup local verificável)]
    GitHub[GitHub e Actions]
    Registry[GitHub Container Registry]
    Google[Google OpenID Connect]
    Oci[Homologação OCI]

    User --> Browser
    Browser -->|B9 Authorization Code + PKCE| Google
    Google -->|B9 callback OIDC| Api
    Browser -->|B1 HTTP/HTTPS| Frontend
    Frontend -->|B2 API HTTP/HTTPS| Api
    Api -->|B3 Npgsql| Db
    Api -->|B4 eventos técnicos e de negócio| Logs
    Db -->|B5 cópia protegida| Backup
    GitHub -->|B6 build, scan e publicação| Registry
    Registry -->|B7 deploy| Oci
    Oci --> Frontend
    Oci --> Api
    Oci --> Db
```

## Fronteiras de confiança

| Fronteira | Mudança de confiança                      | Estado                                                                                                                                                                                                                                             |
| --------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1        | Dispositivo/rede do usuário para frontend | Homologação técnica atrás de Load Balancer HTTPS e WAF, com hostname temporário controlado, certificado público confiável e HSTS; domínio institucional definitivo e renovação automática permanecem pendentes — #509                              |
| B2        | Código executado no navegador para API    | Sessão renovável integrada: access token somente em memória, refresh token opaco em cookie `HttpOnly`, rotação, revogação, CSRF, repetição limitada e coordenação entre abas; lista explícita de hosts deve acompanhar o hostname publicado — #519 |
| B3        | API para PostgreSQL                       | Implementado localmente                                                                                                                                                                                                                            |
| B4        | Aplicação para logs e auditoria           | Logging HTTP estruturado e correlacionado; auditoria transacional implementada na autenticação, ciclo de contas, fluxos geral, correção descritiva, institucional e catálogos, incluindo eventos; consulta da trilha restrita a Administrador      |
| B5        | Banco para backup                         | Dump e restauração isolada na CI; na homologação, bucket privado, Vault, instance principal, IAM, retenção e alerta aplicados e exercitados com dados fictícios. Produção institucional ainda não existe — #311 e #312                         |
| B6        | Repositório para runner e registry        | CI valida Pull Requests e `main` sem publicação; uma tag de release revisada reconstrói, analisa e publica imagens no GHCR e registra proveniência e SBOM por digest no GitHub Artifact Attestations com permissão mínima                          |
| B7        | Registry para infraestrutura OCI          | Deploy manual e versionado da release `v0.4.0` implementado na homologação; promoção automática e política de admissão permanecem fora do escopo                                                                                                   |
| B8        | API para collector OTLP                   | Exportação opt-in implementada; endpoint e infraestrutura externa pendentes                                                                                                                                                                        |
| B9        | Navegador/API para Google OIDC            | Code Flow com PKCE, `state`, `nonce`, callback fixo, e-mail verificado e vínculo por `sub`; credenciais Google e homologação do fluxo ainda pendentes — #448                                                                                       |
| B10       | Leitor local de placas para o formulário  | Contrato experimental com dublês; nenhum leitor e nenhuma tela estão ligados a ele — #1032, detalhes no fim do documento                                                                                                                           |

Todo dado vindo do navegador atravessa uma fronteira não confiável. Validação no
frontend melhora usabilidade, mas não é controle de segurança suficiente.

## Ameaças e mitigações

| ID    | STRIDE                             | Cenário                                                                                                            |   P |   I | Nível | Mitigação e rastreabilidade                                                                                                                                                                                                                                                                                               | Estado                                                                                                                                                                                                       |
| ----- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --: | --: | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TM-01 | Spoofing                           | Conta compartilhada, credencial inicial conhecida por terceiro ou credencial roubada impede identificar o operador |   3 |   3 |     9 | Contas individuais, hash de senha, login uniforme, bloqueio, troca autenticada, versão de credencial, credencial temporária de uso único e expiração curta, troca obrigatória, revogação transacional, auditoria mínima, dois Administradores funcionais e entrega direta ao titular — #29, #71, #73, #220, #251 e #258   | Mitigado no recorte do MVP; o procedimento de entrega direta e o prazo da credencial ainda devem ser observados na homologação da #162                                                                       |
| TM-02 | Spoofing                           | Usuário acessa frontend ou API falsos em rede não confiável                                                        |   2 |   3 |     6 | Domínio controlado, HTTPS, certificado público, HSTS e orientação operacional — #25, #468 e #509                                                                                                                                                                                                                          | Mitigado no hostname temporário da homologação; domínio institucional definitivo, renovação automática e orientação aos usuários permanecem pendentes                                                        |
| TM-03 | Tampering                          | Cliente altera IDs, status, horários, quilometragem, evento ou identificação de frota enviados à API               |   3 |   3 |     9 | Políticas por recurso, DTOs, validação, normalização, horário do servidor, FK e unicidade/transação — #29, #31, #47, #53, #55, #61, #65, #82, #271 e #274                                                                                                                                                                 | Associação de evento validada e imutável após a entrada; encerramento excepcional separa saída observada de regularização e não aceita horário futuro; correção supervisionada limitada a campos descritivos |
| TM-04 | Tampering                          | Acesso direto ao banco altera ou remove histórico                                                                  |   2 |   3 |     6 | Rede restrita, menor privilégio, auditoria, backup e separação de usuários — #30 e #67                                                                                                                                                                                                                                    | Ensaio local de recuperação implementado; controles de produção pendentes                                                                                                                                    |
| TM-05 | Tampering                          | Workflow, dependency ou imagem comprometida altera o artefato entregue                                             |   2 |   3 |     6 | Branch protegida, Dependabot, lockfiles, actions fixadas, build e scan por arquitetura antes do push, bloqueio de todo achado crítico, tags por commit, ciclo candidato de release revisável (#698), manifesto multi-plataforma validado, proveniência assinada e SBOM SPDX por arquitetura — #25, #90, #104, #106 e #218 | Parcial; artefatos AMD64/ARM64 verificáveis implementados, mas a política de admissão depende do ambiente de destino                                                                                         |
| TM-06 | Repudiation                        | Operador nega inclusão, correção ou encerramento de registro                                                       |   3 |   3 |     9 | Usuário autenticado, ator persistido, justificativa, correlation ID e auditoria imutável suficiente — #29, #31, #47, #51, #53, #55, #57, #61, #65, #271 e #274                                                                                                                                                            | Correção descritiva e encerramento excepcional auditados; imutabilidade por privilégios de banco permanece pendente                                                                                          |
| TM-07 | Information disclosure             | Stack trace, log, erro ou telemetria expõe documento, token ou configuração                                        |   2 |   3 |     6 | Erros seguros, logs mínimos, OTLP limitado a métricas/traces e testes de não exposição — #31, #49 e #102                                                                                                                                                                                                                  | Parcialmente mitigado; collector, retenção e revisão de atributos pendentes                                                                                                                                  |
| TM-08 | Information disclosure             | Consulta ou exportação expõe histórico além da necessidade                                                         |   2 |   3 |     6 | Menor privilégio, período máximo, paginação, minimização, confirmação por senha ou conta Google em cada exportação, resposta sem cache e auditoria de consulta/exportação — #29, #31, #59, #63, #78, #80, #274, #441 e #496                                                                                                     | Consulta e PDF restritos a Transporte e Administrador, com senha local ou nova passagem pela conta Google (ADR 0015), limitados a 31 dias e 1.000 registros na exportação, com autoria canônica, documento do condutor mascarado no servidor e presente só no PDF, confirmação da senha vigente e auditoria mínima                                  |
| TM-09 | Information disclosure             | Segredo entra no Git, imagem, artefato ou Wiki                                                                     |   2 |   3 |     6 | `.gitignore`, exemplos fictícios, secret scanning e rotação — #25                                                                                                                                                                                                                                                         | Parcial                                                                                                                                                                                                      |
| TM-10 | Information disclosure             | PostgreSQL publicado em interface de rede inadequada                                                               |   2 |   3 |     6 | Não publicar banco, firewall, rede privada e exposição pública exclusiva pelo Load Balancer — #25, #382 e #468                                                                                                                                                                                                            | Mitigado na homologação técnica; produção ainda não implantada                                                                                                                                               |
| TM-11 | Denial of service                  | Payload, consulta cara ou geração de relatório esgota API ou banco                                                 |   2 |   2 |     4 | Limite de payload, período, paginação, volume de exportação, timeout, rate limiting, índices e métricas medidos — #31, #49, #59, #63, #69, #78, #102 e #441                                                                                                                                                               | Limite global de 1 MiB, consultas paginadas, período máximo de 31 dias, exportação limitada a 1.000 registros e rate limit por Administrador; timeout dedicado e calibração com carga permanecem pendentes   |
| TM-12 | Denial of service                  | Falha de rede, API ou PostgreSQL interrompe a portaria                                                             |   3 |   3 |     9 | Readiness, smoke test integrado, telemetria OTLP, monitoramento, backup e contingência reconciliável — #25, #30, #92 e #102                                                                                                                                                                                               | Inicialização integrada verificada e sinais exportáveis configurados; collector, alertas, reconciliação e validação institucional estão pendentes                                                            |
| TM-13 | Elevation of privilege             | Usuário comum executa operação administrativa, corrige registro ou acessa histórico indevido                       |   3 |   3 |     9 | Políticas explícitas, deny-by-default, ciclo de contas, correção, consultas históricas, auditoria e leitura/gestão de catálogos separadas e testes por perfil — #29, #55, #57, #59, #63, #65, #73, #78 e #83                                                                                                              | Administrador somente leitura na operação e gestão com Transporte (#1104); matriz por perfil testada em todos os endpoints; aceite pendente                                                                   |
| TM-14 | Elevation of privilege             | Container executado como root amplia impacto de exploração                                                         |   2 |   3 |     6 | Usuário não privilegiado, filesystem e capabilities restritos — #25                                                                                                                                                                                                                                                       | Planejado                                                                                                                                                                                                    |
| TM-15 | Information disclosure             | Backup desprotegido expõe dados e histórico                                                                        |   2 |   3 |     6 | Manifesto SHA-256 local; configuração reproduzível para OCI Object Storage privado, Vault, instance principal, MFA, separação IAM, retenção e alerta — #30, #67, #308 e #311                                                                                                                                              | Mitigado na homologação acadêmica; descarte real no bucket (#1017), exercício com a portaria e proteção em produção institucional permanecem pendentes                                                         |
| TM-16 | Information disclosure             | Retenção indefinida mantém dados pessoais sem finalidade                                                           |   2 |   3 |     6 | Cinco anos para registros operacionais e papel, 90 dias para logs e 35 dias para backups; descarte rastreável — #30                                                                                                                                                                                                       | Prazo operacional aprovado; revisão arquivística e implementação do expurgo seguro pendentes                                                                                                                 |
| TM-17 | Tampering                          | Migration causa perda ou transformação sem semântica confiável                                                     |   2 |   3 |     6 | Revisão, backup com restauração verificada, upgrade/downgrade e falha explícita — #23, #30 e #67                                                                                                                                                                                                                          | Backup/restauração local e testes de migration implementados; processo de produção pendente                                                                                                                  |
| TM-18 | Repudiation                        | Falha na auditoria permite operação sem trilha                                                                     |   2 |   3 |     6 | Atomicidade, falha fechada, ator humano ou origem de sistema explícita, alerta e monitoramento — #31, #51, #53, #55, #57, #65, #71, #73 e #76                                                                                                                                                                             | Mitigado nos fluxos geral, correção descritiva, institucional, catálogos, autenticação e ciclo de contas; alerta e demais operações pendentes                                                                |
| TM-19 | Information disclosure             | Collector falso ou mal configurado recebe telemetria operacional                                                   |   2 |   3 |     6 | OTLP desabilitado por padrão, endpoint externo ao código, TLS, autenticação, menor privilégio e revisão de atributos — #102                                                                                                                                                                                               | Base técnica implementada; identidade do collector, secret manager e rede de produção pendentes                                                                                                              |
| TM-20 | Spoofing                           | Refresh token roubado, repetido ou usado depois do logout mantém acesso prolongado                                 |   3 |   3 |     9 | Token opaco de 256 bits em cookie `HttpOnly`, hash no banco, rotação atômica, detecção de reutilização, duração absoluta, inatividade e revogação da família — #190 e #191                                                                                                                                                | Mitigado tecnicamente no servidor e cliente; validação autenticada pelo hostname público permanece pendente — #519                                                                                           |
| TM-21 | Spoofing / Tampering               | Site externo induz o navegador autenticado a renovar ou encerrar uma sessão por CSRF                               |   2 |   3 |     6 | `SameSite=Strict`, caminho mínimo, token antifalsificação vinculado ao cookie e arquitetura same-origin — #190 e #191                                                                                                                                                                                                     | Mitigado no fluxo integrado; validação autenticada pelo hostname público permanece pendente — #519                                                                                                           |
| TM-22 | Tampering / Information disclosure | Conteúdo não autorizado é carregado ou a aplicação é incorporada por uma página externa                            |   2 |   3 |     6 | CSP same-origin, bloqueio de frames, MIME sniffing desabilitado, política de referência, permissões mínimas e baseline DAST passiva — #196 e #227                                                                                                                                                                         | HTTPS, HSTS e cabeçalhos foram verificados na superfície pública; fluxos autenticados e nova execução do DAST no hostname permanecem pendentes                                                               |
| TM-23 | Tampering / Information disclosure | Consulta de recorrentes enumera pessoas ou cliente adultera os identificadores e textos do vínculo selecionado     |   2 |   3 |     6 | Política operacional, termo entre 3 e 80 caracteres, limite fixo de 10 resultados, rate limiting global por usuário, resposta sem documento/e-mail/histórico e revalidação canônica do par no servidor — #213 e #1115                                                                                                     | Backend e integração do frontend incorporados (#213/#214); calibração com uso real e homologação permanecem pendentes na #162                                                                                |
| TM-24 | Spoofing / Information disclosure  | Tablet compartilhado permanece autenticado sem operador e permite uso da sessão por outra pessoa                   |   3 |   3 |     9 | Inatividade de 15 minutos, duração absoluta de 12 horas, referência e prazos emitidos pelo servidor, logout explícito, coordenação entre abas e renovação condicionada a atividade humana — #268                                                                                                                          | Política do servidor e integração de inatividade do frontend implementadas; observação no tablet real da portaria e aceite institucional permanecem pendentes                                                |
| TM-25 | Tampering / Denial of service      | Perda, divergência ou exposição do key ring invalida tokens antifalsificação ou expõe material protegido           |   2 |   3 |     6 | Key ring durável compartilhado, `ApplicationName` estável, XML protegido por certificado X.509 externo, falha fechada de configuração e ensaio de substituição — #355                                                                                                                                                     | Mitigado no Compose e na API; provisionamento definitivo em OCI Vault/File Storage e exercício operacional permanecem pendentes                                                                              |
| TM-26 | Spoofing / Elevation of privilege  | Uma conta Google é vinculada ao usuário local errado ou recebe perfil apenas por possuir e-mail válido             |   2 |   3 |     6 | Pré-autorização local exata, `email_verified`, vínculo único pelo `sub`, conflito fechado, perfil exclusivamente local, método explícito por conta, separação entre Google operacional e login local administrativo — #448 e #469                                                                                         | Controles de domínio, persistência e governança no backend implementados; integração administrativa #530 incorporada; o roteiro observado completo continua na #162                                          |
| TM-27 | Spoofing / Tampering / Disclosure  | Callback OIDC sofre replay/CSRF, open redirect ou expõe código, token e segredo no navegador, URL ou log           |   2 |   3 |     6 | Authorization Code + PKCE, `state`, `nonce`, caminhos locais fixos, cookie externo curto, `SaveTokens=false`, callback no backend e ausência de tokens na URL/storage/auditoria — #448                                                                                                                                    | Base implementada e desabilitada por padrão; cliente Google cadastrado e regressões locais no PR #538; callback real, validação de ID token, replay de código e frontend homologado permanecem pendentes     |

## Controles existentes verificados

- operação de contêineres da homologação restrita a sessão individual do
  OCI Bastion e a comandos sudo sem argumentos. Consulta, resumo
  sanitizado e reinício exclusivo de frontend foram verificados. A conta
  operacional não recebe acesso direto ao Docker ou shell privilegiado.
  [Evidência #501](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/501#issuecomment-7711229264).

- separação entre Domain, Application, Infrastructure e API;
- EF Core restrito à Infrastructure/API;
- migrations versionadas e sem execução automática no startup;
- autenticação JWT com validade curta, chave externa e validação de emissor e audiência;
- token de renovação opaco gerado por CSPRNG, armazenado somente como hash e
  entregue em cookie `HttpOnly`, `Secure` em produção e `SameSite=Strict`;
- rotação transacional de refresh token com bloqueio no PostgreSQL, detecção de
  reutilização e revogação de família no replay, logout e desativação da conta;
- tolerância de 30 segundos para resposta perdida ao recarregar a página (#1131), que troca
  a sessão ativa e mantém um só token válido. Uma cópia usada nessa janela deixa de ser
  detectada na hora; a detecção depende de nova renovação ou saída. Cada uso gera aviso no
  log (TM-20, limites na ADR 0001);
- timeout de inatividade e duração absoluta impostos pelo servidor, com valores
  configuráveis, prazos explícitos na resposta e proteção CSRF nos endpoints
  baseados em cookie; a detecção de inatividade humana no cliente pertence à
  Issue #268;
- key ring do ASP.NET Core persistido em volume compartilhado e criptografado por
  certificado externo, com configuração obrigatória em containers e produção;
- frontend valida as respostas de login e renovação, mantém o JWT somente em
  memória, restaura e renova a sessão pelo cookie protegido, limita a uma
  repetição por requisição e coordena renovação e encerramento entre abas sem
  compartilhar tokens;
- rotas do frontend exigem sessão e apresentam acesso negado para perfil
  incompatível, sem substituir a autorização do backend;
- hash de senha com salt e derivação, bloqueio temporário e resposta uniforme de login;
- vínculo Google único por `sub`, e-mail verificado usado apenas no primeiro
  vínculo com conta pré-autorizada, conflito fechado e desativação do login por
  senha após a associação;
- troca autenticada exige a senha atual, incrementa uma versão verificada em cada
  JWT, revoga sessões e audita a operação na mesma transação, sem copiar credenciais;
- login bem-sucedido e bloqueio temporário auditados atomicamente sem credenciais, token, e-mail ou IP, com emissão de token impedida quando a auditoria falha;
- consulta de contas paginada e restrita a Administrador, sem exposição de hash;
- desativação e reativação auditadas atomicamente, com auto-desativação proibida e serialização das mudanças para preservar ao menos um Administrador ativo;
- troca de perfil restrita ao Administrador, com justificativa, auditoria transacional, revogação das sessões, autoalteração proibida e preservação de ao menos um Administrador ativo; a transição também força método Google nos três perfis operacionais e método local no Administrador;
- conta ou perfil inativo rejeitado na validação de toda requisição com JWT, inclusive para token emitido anteriormente;
- criação administrativa e bootstrap auditados atomicamente, distinguindo ator autenticado de origem de sistema sem duplicar dados da conta;
- consulta da trilha restrita a Administrador por política dedicada, com filtros, paginação, janela máxima e distinção entre ator humano e sistema;
- autorização deny-by-default e políticas preliminares testadas;
  o ajuste candidato #823 restringe a entrada geral por rota, conforme a
  [matriz de autorização](../architecture/transport-authorization-matrix.md);
- políticas distintas para consultar e gerenciar a frota institucional;
- políticas distintas para consultar e gerenciar autorizações de eventos, com
  manutenção restrita ao Setor de Transporte e leitura preservada aos quatro perfis;
- Administrador sem nenhuma política que altere a operação (#1104): uma conta
  administrativa comprometida ainda gerencia contas, mas não registra nem corrige
  acessos, viagens ou cadastros com o próprio perfil. Risco residual: ela pode criar uma
  conta operacional ou mudar um perfil, ações auditadas e com sessões revogadas;
- políticas distintas para o histórico geral e o histórico institucional;
- política de correção separada da operação e da consulta, concedida a Porteiro,
  Vigilante e Setor de Transporte, com justificativa e auditoria;
- política de encerramento excepcional separada, limitada a Porteiro, Vigilante e Setor de Transporte;
- contratos operacionais e catálogo inicial protegidos, com validação no servidor e erros previsíveis;
- consulta de veículo e condutor recorrentes restrita à política operacional, que não
  inclui o Administrador, limitada e
  sem documento, e-mail ou histórico; a entrada revalida o vínculo e usa os dados
  canônicos do servidor em vez de confiar nos textos ou identificadores do navegador;
- entrada e saída regular definidas pelo servidor; no encerramento excepcional, o
  horário observado é opcional, validado e separado do momento de regularização
  definido pelo servidor, sempre vinculado ao usuário autenticado;
- transação e índice único parcial impedem dois acessos abertos para o mesmo veículo;
- bloqueio transacional do evento impede ocupação simultânea acima da cota, inclusive em entradas concorrentes, e preserva a associação por FK; a saída libera a vaga (decisão de José de 25/12/2026, a confirmar com o Transporte na #162);
- a edição do evento usa o mesmo bloqueio e recusa remover ou trocar veículo com entrada, reduzir abaixo dos presentes ou excluir entradas do período; e-mail e telefone do organizador ficam fora de auditoria, logs e erros;
- transação e índice único parcial impedem dois usos institucionais abertos para o mesmo veículo;
- correlation ID gerado pelo servidor por requisição, sem usar o valor recebido do cliente;
- logs HTTP estruturados com método projetado por lista permitida e template de
  rota, sem valores livres da URL, query string, corpo ou cabeçalho de autorização;
- métricas HTTP/runtime e traces ASP.NET Core exportáveis por OTLP somente quando habilitados, sem instrumentação de corpo, credenciais, SQL ou logs, com valores de query obrigatoriamente redigidos e health checks excluídos dos traces;
- no piloto #500, a saída opcional de traces e métricas usa HTTPS para o domínio
  OCI APM de São Paulo, com chave de ingestão montada como segredo do backend
  e amostragem configurável de traces; controle IAM, egress, retenção e ensaio
  operacional continuam condicionados ao aceite do ambiente;
- exceções inesperadas retornam `ProblemDetails` sem mensagem interna ou stack trace;
  o campo legado `traceId` referencia a correlação pública, sem expor o identificador do trace interno;
- limite global de 1 MiB para corpos de requisição;
- rate limiting em memória, sem fila, particionado por usuário autenticado ou endereço da conexão, com políticas específicas para login e para renovação de sessão e health checks isentos;
- renovação de sessão com cotas próprias por endereço, uma para pedidos com cookie e outra sem, fora das cotas do login e global; permanece o risco de cookies inventados esgotarem a cota de renovação de quem divide o endereço (#1113, #727);
- consultas históricas com período máximo de 366 dias, paginação limitada e índices orientados aos filtros temporais;
- auditoria dos fluxos geral, institucional e catálogos de frota, motoristas e eventos atômica, associada ao operador e sem duplicação de dados pessoais, placa, identificação patrimonial ou itinerário;
- correção descritiva exige justificativa e audita apenas os nomes dos campos alterados, sem copiar objetivo ou observação;
- encerramento excepcional exige motivo e observação, preserva horário de saída desconhecido, registra a regularização separadamente e audita sem copiar o texto livre;
- placa e identificação institucional normalizadas, com unicidade garantida no PostgreSQL;
- migration de alinhamento falha em vez de inventar dados legados;
- documento pessoal opcional e dados de teste fictícios;
- `.env` ignorado e exemplos sem segredo real;
- backup lógico local em formato custom, fora do Git, acompanhado por manifesto
  SHA-256 e validado por restauração completa em banco temporário isolado; o
  checksum não substitui autenticidade nem proteção do armazenamento;
- branch protegida, Pull Requests e CI;
- variantes `linux/amd64` e `linux/arm64` de backend e frontend reconstruídas e analisadas antes da publicação no GHCR por uma tag de release revisada, com bloqueio de todo achado crítico, tag por commit e arquitetura, credencial efêmera de privilégio mínimo e manifesto validado;
- proveniência assinada associada ao digest do manifesto multi-plataforma e SBOM SPDX 2.3 gerado pelo Trivy, validado por arquitetura e registrado no GitHub Artifact Attestations para o mesmo nome e digest publicado, sem cópia OCI no GHCR;
- stack de PostgreSQL, API e frontend iniciada com credenciais, portas e volume descartáveis na CI, com readiness obrigatório antes da publicação;
- baseline DAST passiva com OWASP ZAP executada somente contra a stack descartável, com imagem fixada por digest, política explícita de alertas e relatórios preservados;
- testes unitários e integração PostgreSQL no PR #28;
- auditoria de vulnerabilidades NuGet executada na #23 e #24.

## Risco residual atual

O provisionamento da homologação reduziu o risco de exposição direta da origem: a
VM está privada, a entrada passa por Load Balancer e WAF e a release versionada
respondeu aos health checks. O risco residual para uso institucional continua
alto porque renovação automática do certificado, observabilidade operada,
calibração de falsos positivos, backup externo e recuperação ainda não foram
comprovados. O hostname temporário e seu certificado público já possuem evidência
datada de funcionamento; isso não comprova continuidade de renovação nem autoriza
o domínio institucional definitivo. A base OTLP não substitui collector protegido, painéis, alertas ou
resposta operacional. O ensaio local de backup não comprova Object Storage, Vault,
PITR, RPO de uma hora, RTO de quatro horas ou contingência institucional. Portanto,
a homologação técnica não deve ser tratada como produção nem receber dados reais.

A alternativa em avaliação na #501 limita os comandos privilegiados sob
Bastion a estado da stack, resumo agregado do log e reinício do frontend.
Autorizações, caminhos protegidos, revogação, ausência de acesso direto
ao Docker para o operador e separação entre ambientes exigem verificação
antes da adoção.

O painel visual da #501 ([ADR 0013](../architecture/decisions/0013-read-only-container-panel.md))
introduz três ameaças. A primeira é o uso do painel para controlar o host: o
proxy aceita somente GET e nega `exec`, `attach` e as ações de ciclo de vida. A
segunda é a leitura de segredos: o proxy nega `archive`, `export`, `..`,
`/images/get` e, por padrão, a inspeção de contêiner. O ensaio de 14/12/2026
comprovou a cópia de um segredo fictício por `GET /archive` antes da regra e o
bloqueio depois dela. A terceira é a exposição de rede: o painel escuta só no
loopback e é alcançado por túnel SSH com identidade individual no Bastion. A
auditoria de ambiente encontrou `POSTGRES_PASSWORD` literal no PostgreSQL em
execução. A inspeção permanece negada até a recriação desse contêiner apenas com
`_FILE`, e a rotação dessa senha é recomendada nessa janela.

Para o backup externo (#311), o descarte após a retenção é atribuído ao serviço
regional de Object Storage, com permissões de inspeção e exclusão restritas ao
bucket de backup. A VM publicadora e o grupo de recuperação seguem separados do
descarte. As políticas estão aplicadas na homologação; o primeiro descarte real no
bucket será observado a partir de 18/01/2027 (#1017).

## Responsabilidades

| Área                        | Responsabilidade                                                       |
| --------------------------- | ---------------------------------------------------------------------- |
| Backend/DB                  | validação, autenticação, autorização, persistência e auditoria         |
| Infra/DevOps                | secrets, rede, containers, CI/CD, backup e observabilidade             |
| Frontend                    | não armazenar segredos; reduzir exposição; tratar sessão com segurança |
| QA                          | testes negativos, autorização, migrations, recuperação e regressão     |
| Responsáveis institucionais | finalidade, perfis, retenção e contingência                            |
| Eurico / Transporte         | fluxo operacional, exceções e fechamento de incidentes                 |
| Orientadores do curso       | acessos privilegiados, custódia IAM e acompanhamento dos exercícios    |
| Equipe técnica do curso     | implantação, monitoramento, backup e runbooks aprovados                |
| Equipe                      | revisão do modelo a cada mudança arquitetural relevante                |

## Gatilhos de revisão

Revisar esta modelagem quando ocorrer:

- novo ator, perfil ou endpoint;
- definição da autenticação;
- mudança no modelo de dados pessoais;
- exportação ou relatório;
- integração externa;
- implantação em homologação/produção;
- mudança de rede, container, CI/CD ou backup;
- incidente ou vulnerabilidade relevante.

## Pendências de validação

- matriz final de permissões;
- necessidade e finalidade de documento pessoal;
- revisão arquivística da retenção e implementação do descarte seguro;
- infraestrutura real da portaria;
- comprovação do RPO de uma hora e do RTO de quatro horas em operação real, além
  da restauração isolada já medida na homologação (#312);
- substituto do responsável pelo processo e referência de proteção de dados;
- renovação automática do certificado público e definição do domínio institucional definitivo;
- calibração do WAF, logs operacionais, rollback e piloto acompanhado;
- descarte real no backup externo (#1017) e exercício de contingência com a portaria.

### Evidências e limites desta revisão — Issue #540

Esta revisão usa a `main` em `5bc08ef` e a verificação pública de 30/10/2026:
HTTPS confiável no hostname temporário, TLS 1.3 e readiness 200. A checagem
pontual não comprova renovação automática, disponibilidade futura ou operação
institucional. A release implantada continua `0.4.0`, com ajuste temporário do
proxy; merges posteriores não alteram automaticamente a VM.

O cadastro externo do cliente Google foi concluído em 30/10/2026, com segredo
fora do Git. Os sete testes incorporados pelo PR #538 verificam PKCE, cookies,
state/correlação inválidos e caminhos de negação com provedor fictício. Eles não
comprovam autenticação real, assinatura/nonce de ID token recebido nem replay de
código bem-sucedido. Essas evidências e os seus limites estão em
[autenticação](authentication.md#evidência-automatizada-do-protocolo-google--issue-448)
e no [roteiro Google](../operations/google-oidc-setup.md).

O [runbook de contingência](../operations/google-identity-contingency.md) acompanha
a decisão dos quatro perfis: Administrador Local e operadores Google, sem quinto
perfil ou conversão emergencial. A reconciliação continua na Issue #100. Nenhuma
pontuação STRIDE foi reduzida nesta revisão documental e nenhum novo pentest ou
aceite institucional foi declarado.

### Consistência com o modelo visual — Issue #550

A conferência de 31/10/2026 identificou que o JSON não associava TM-24 a nenhum
elemento, embora a ameaça já existisse no registro textual. Ela foi associada ao
Navegador, com severidade alta e estado aberto, preservando a pendência de ensaio
no tablet real. O risco 9 do registro não foi reduzido.

TM-23 passou a reconhecer a integração visual já incorporada na #214, mantendo
calibração e homologação na #162. Não foram alterados os escores de nenhuma
ameaça, a topologia ou as posições do diagrama. Validação de estrutura/IDs não
equivale a uma nova importação visual no aplicativo ou a um teste de segurança.

### Validade do token vinculada à sessão — Issue #647

A validação do JWT usa a família persistida (`sid`) além da conta, perfil e
versão. O token exige sucessor ativo da mesma família e usuário, respeitando
expiração absoluta e inatividade. Rotação normal mantém essa família válida;
logout e reuso revogam os sucessores e fazem a próxima autenticação falhar.
Não se usa apenas o estado da linha antiga, pois ela é consumida na rotação.
Não há nova lista paralela de bloqueio nem ampliação do prazo de sessão.

Os testes cobrem revogação, rotação, isolamento entre famílias e vínculos
ausentes/inválidos. Requisições já autorizadas não são canceladas; implantação
e reteste HTTPS continuam necessários. Os escores de risco não são reduzidos
apenas pela entrega do candidato.

### Cadeia de pacotes do runtime — Issue #626

O achado CVE-2026-109518 em APT pertence à ameaça TM-05: um atacante no caminho
de um download HTTP pode interferir na instalação de pacotes. A correção candidata
usa arquivos de repositório com HTTPS, desabilita retries no bootstrap e atualiza
`apt`/`libapt-pkg6.0t64`, exigindo no mínimo `2.8.4ubuntu0.1` no Ubuntu 24.04.
Assinaturas e validação TLS continuam habilitadas; não há exceção de CVE ou
redução dos gates do scanner. O procedimento está no
[runbook de imagens](../operations/versioned-container-deployment.md#pacotes-da-imagem-e-atualização-do-runtime).

Uma tag de runtime .NET fixa não comprova atualização de todos os pacotes do
sistema. Build, inventário e scan precisam identificar a arquitetura e a imagem
examinada; a implantação e a verificação do servidor permanecem etapas distintas.
Este incremento não muda atores ou fronteiras do modelo, não reduz o escore
residual de TM-05 e não significa que toda a cadeia de suprimentos esteja segura.

## Incremento planejado de revisão de correções — #451, 03/11/2026

O [ADR 0007](../architecture/decisions/0007-audited-access-correction-review.md)
registra a proposta autorizada e os limites do primeiro incremento de domínio.
O backend candidato agora implementa solicitação, escopo de leitura, decisão e
persistência transacional. O runtime publicado ainda não mudou; não afirmar que
a revisão já protege a API da hospedagem. TM-28 permanece Open no modelo visual
até a integração e a ativação verificadas.

Riscos a validar antes da integração:

- **Adulteração:** aplicar proposta sobre base alterada ou permitir que o endpoint
  antigo contorne a aprovação. Exigir conflito de versão, transação e corte
  coordenado da correção direta quando o novo fluxo for ativado.
- **Repúdio:** apagar proposta rejeitada, original, ator ou motivo. Preservar
  snapshots e decisões e testar rollback conjunto com a auditoria.
- **Elevação de privilégio:** solicitante decidir a própria proposta ou operador
  chamar endpoint de revisão. A invariante de domínio impede autoaprovação;
  perfis, escopo de consulta e revogação continuam exigindo controles no servidor.
- **Concorrência e disponibilidade:** dois revisores ou reenvios criarem decisões
  duplicadas. Exigir idempotência e serialização no PostgreSQL; testes unitários
  em memória não comprovam esses controles persistidos.
- **Divulgação:** duplicar documentos, tokens ou texto pessoal desnecessário na
  solicitação e na auditoria. Limitar o primeiro recorte aos dados descritivos,
  proteger consultas e não registrar payloads íntegros em logs técnicos.

O modelo visual será atualizado com os novos fluxos persistidos/endpoints antes
da ativação; a inclusão deste desenho não representa uma implementação na nuvem.

### Estado das mitigações da TM-28 no candidato

O #607 implementa índices de idempotência/pendência, snapshots, restrição de
exclusão por FK, validação de estado, consulta própria por chave, políticas de
revisão e transação única. Operadores só consultam os próprios pedidos;
Transporte revisa, sem autoavaliação, e o Administrador consulta (#1104). O caminho direto antigo é
bloqueado por padrão e a configuração false é recusada fora de Development/Testing.
Isso não equivale a provar que o fluxo está implantado: a interface e o ensaio
HTTPS continuam pendentes. A nova tabela não replica documento ou credencial;
texto livre fica restrito à solicitação, sem cópia integral na auditoria.

### Correção de quilometragem da frota — #1076 (25/12/2026)

O fluxo usa os controles da TM-28 em tabela própria. O backend está implementado; a
interface e a implantação estão pendentes.

- **Adulteração:** reduzir a quilometragem para esconder uso do veículo. Outra pessoa
  decide, e a trilha da viagem guarda valores anteriores e novos.
- **Concorrência:** aprovar sobre uma viagem que já recebeu retorno. Pedido, decisão e
  retorno bloqueiam a mesma linha, e a base divergente gera 409.
- **Elevação de privilégio:** Porteiro ou Vigilante aprovar, ou revisor decidir o próprio
  pedido. A política, o caso de uso e uma constraint do banco recusam.
- **Divulgação:** operadores consultam somente os próprios pedidos. A auditoria do pedido
  não copia justificativa nem motivo.
- **Disponibilidade:** uma saída digitada acima do valor real não prende mais o veículo. A
  portaria registra o retorno e a viagem fica em revisão.
- **Repúdio:** contestar uma saída correta para esconder uso do veículo. A auditoria guarda
  autor, valores e contestação, e a viagem fica sem distância até outra pessoa decidir.
  Uma viagem em revisão esquecida é risco residual aberto.

### Contingência em papel — incremento candidato #100/#611 (04/11/2026)

A orquestração de aplicação candidata separa importação por Porteiro/Vigilante da
conferência por Transporte. O payload não escolhe ator ou horário
de digitação. Datas observadas são preservadas e normalizadas; dados inválidos
não alcançam a porta de persistência. Falha incerta não produz retry automático.
Esses controles têm testes unitários, mas não estão registrados na API/DI.

Os riscos de falsificação de autoria, replay, corrida, autoaprovação e perda de
auditoria permanecem abertos para implementação e verificação transacional no
PostgreSQL. `IPaperReconciliationStore` apenas especifica essas obrigações.
Não há novo fluxo de dados em execução, nova fronteira implantada, redução de
pontuação STRIDE ou evidência de importação/backup externo por este incremento.

## Complemento candidato — reativação Local (#663)

Risco tratado: reativar uma conta suspensa sem substituir uma credencial
possivelmente comprometida restabelece o acesso do portador da senha anterior.
O candidato exige recuperação administrativa atômica para Local, preserva a
identidade Google e separa o endpoint que pode devolver uma credencial. A
resposta é `no-store`; o valor não entra na auditoria. Bloqueio da conta e
transação serializam a emissão concorrente e a mudança de estado.

Atores, fronteiras de confiança e privilégios não são ampliados. Permanecem
riscos de entrega indevida pelo operador e perda da resposta após commit, com
procedimento de nova redefinição explícita documentado em [Autenticação](authentication.md).
Implementação candidata e testes locais não reduzem o risco residual por si
só: integração frontend e promoção/reteste continuam pendentes. A falha transacional
foi exercitada localmente em PostgreSQL descartável, sem alterar a hospedagem.

## Complemento candidato — pré-cadastro e retorno diário (#690, 12/11/2026)

O fluxo usa as mesmas fronteiras API/PostgreSQL do modelo: nasce um dado pessoal
adicional (nascimento) para conferência de maioridade, restrito ao cadastro por
Transporte. Não acrescenta provedor de CPF, armazenamento no
navegador ou leitura de imagem. Ver [contrato e limites](../development/campus-driver-registry-contract.md).

| Risco                                              | Controle candidato                                                                               | Limite residual                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Divulgação de nascimento/documentos                | DTOs de listagem e sugestão omitem esses dados; no-store; sem DOB no payload de auditoria        | Banco/backup e retenção ainda exigem governança institucional                     |
| Placa tomada como identidade/autorização           | Seleção explícita da pessoa; vínculo ativo revalidado por IDs; sem liberação automática          | A portaria confere o condutor físico e eventuais irregularidades                  |
| Reutilização de visita de outra conta ou outro dia | Filtro servidor por ator autenticado e janela institucional exclusiva                            | Interface precisa limpar estado e descartar respostas antigas ao trocar conta/dia |
| Declaração falsa ou desatualizada                  | Papel responsável identificado, idade validada no servidor e auditoria transacional              | Data informada não comprova documento nem habilitação                             |
| Cadastro parcial ou desativação incorreta          | Rollback de auditoria testado; cadastro de condução desativado sem apagar pessoa/conta/histórico | UI/ambiente real ainda precisam de integração identificada                        |

Esse complemento não declara nova homologação, retenção aprovada para nascimento
ou validação visual do diagrama. A base histórica 3.9 continua identificada; o
novo recorte deve acompanhar a revisão institucional antes de dados reais.

## Ampliação candidata do Transporte — #693

A decisão de 12/11/2026 amplia o ator Transporte para operação, manutenção de
eventos, relatórios e leitura de auditoria. A política ManageUsers continua
exclusiva do Administrador. Testes negativos cobrem consulta/criação de contas,
troca de perfil, credencial, reativação e desativação pelo Transporte.

A exportação preserva confirmação local e auditoria. O método Google usa a
confirmação própria descrita na seção da #699. A renovação da sessão não constitui
prova de autenticação recente. Ver a [matriz candidata](../architecture/transport-authorization-matrix.md).

## Controles candidatos de contingência — #100/#611, 14/11/2026

O novo fluxo autentica o digitador, preserva autor do papel e horários observados,
e separa conferência da saída operacional. Locks transacionais e unicidade de
incidente/linha e ator/intenção impedem gravações duplicadas concorrentes. Replay
com conteúdo divergente é negado; revisão terminal exige outro gestor e motivo.
Acesso, proveniência e auditoria são gravados na mesma transação. Eventos e quotas
são revalidados no horário observado, com o lock existente do evento. A quota
considera a ocupação simultânea máxima no intervalo observado.

As consultas são paginadas e operadores veem somente suas transcrições. A fila
não devolve o documento do condutor, e o nome de quem conferiu só aparece para
Transporte/Administrador (#1096). Operadores recebem de cada folha apenas o maior
número de linha já digitado. Dados de
identidade/justificativa não são copiados integralmente para logs ou auditoria.
FKs Restrict preservam referências. Datas HTTP exigem offset e recebem validação;
instantes de digitação/conferência vêm do servidor. Migração e downgrade foram
reservados ao ensaio em banco fictício, sem alteração da hospedagem atual.

Falsificação do papel físico, conteúdo não conferido e omissão de uma linha não
são provados pelo hash técnico da intenção. A referência/guarda da folha e a
conferência diária precisam do procedimento humano e do exercício institucional.
Backups externos e integração com a revisão de correções permanecem pendentes.

## Agregação candidata de checks — #661, 15/11/2026

O contexto `Quality Gate` confere resultados dos workflows aplicáveis ao diff,
PR e composição identificados, além do aplicativo esperado para o CodeQL.
Execução ausente, cancelada ou com falha impede aprovação pelo agregador.
O token usa somente leitura e o checkout remove a persistência de credenciais.
O acesso de escrita para publicação permanece nos jobs de release existentes.
O risco de alteração maliciosa do próprio workflow continua sujeito à revisão,
CODEOWNERS e proteção efetiva da branch. A ativação do check obrigatório e as
exceções administrativas ficam registradas na #661 após o ensaio do candidato.

## Separação da trilha de auditoria por perfil — candidato #857

Transporte compartilha a rota de auditoria com Administrador. O backend
restringe os eventos antes de filtros, contagem e paginação para evitar
exposição por resultado direto ou por totais. O catálogo é uma lista
positiva de pares entidade/ação. Eventos genéricos de pessoa só entram
com origem operacional registrada pelo servidor. Eventos desconhecidos
permanecem restritos. A trilha completa continua disponível ao
Administrador. [Catálogo aprovado para revisão](../architecture/transport-authorization-matrix.md#catálogo-de-auditoria-operacional--candidato-857).

Desde a #1106, a leitura também devolve o nome e o perfil atuais de quem agiu e a
identificação do registro.

| Ameaça                                                          | Controle no servidor                                                                                                  |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Transporte descobrir contas pela trilha                         | O escopo é aplicado antes. O nome de uma conta como registro só é lido no escopo completo                             |
| Nome de pessoa sem relação com a operação ser exposto           | O nome só é lido para as duas origens de motorista já visíveis em outra tela. Outra origem devolve valor nulo         |
| Resposta ampliar dados pessoais ou credenciais                  | A leitura projeta placa, identificação e nome. E-mail, documento, contato, senha e token não são consultados          |
| Perfil atual ser lido como o perfil da época                    | O contrato e a tela informam que nome e perfil são os de hoje                                                         |
| Página grande causar uma consulta por linha                     | Cada tipo de registro é lido uma vez por página, com teste da quantidade de consultas                                 |

Risco residual: o Transporte passa a conhecer o nome e o perfil atual de quem fez as
ações do seu escopo, inclusive de um Administrador em registros antigos. O texto
original de um relatório ainda contém o período consultado na resposta ao
Administrador, como antes. A tela não mostra esse período.

## Arquivamento contínuo de WAL — candidato #312

O [ADR 0014](../architecture/decisions/0014-native-wal-archive-to-oci-object-storage.md)
adiciona um spool local de WAL e o envio ao bucket protegido pela identidade da VM.

| Cenário                                                                                         | Mitigação                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Arquivo falso ou truncado com nome de segmento vira objeto permanente no bucket com retenção     | `archive_command` não sobrescreve; uploader valida magic, timeline, endereço e tamanho antes do envio; `--no-overwrite`; conferência de tamanho e SHA-256 remotos antes de apagar a cópia local |
| Credencial de longo prazo para o armazenamento é exposta na VM ou na imagem                       | Sem Customer Secret Key: somente instance principal, com política limitada a criar e inspecionar objetos do bucket; nenhum binário ou segredo novo na imagem do PostgreSQL                 |
| Falha silenciosa do arquivamento amplia a perda de dados além do RPO                             | Métricas de atraso, falhas e heartbeat; alarmes de atraso > 1 h e de uploader silencioso por 30 minutos no tópico aprovado                                                                |
| Spool cresce até esgotar o disco e derruba o banco                                               | Alarme de disco > 80%, métricas do spool e resposta documentada sem apagar segmentos não enviados                                                                                           |
| WAL e base backups expõem dados pessoais fora da finalidade                                      | Mesmo bucket privado, cifrado com a chave do Vault e retenção de 35 dias do backup lógico; leitura apenas pelo grupo de recuperação                                                        |
| Logs do uploader revelam OCIDs, IDs de requisição ou saída do OCI CLI                            | Mensagens fixas e sanitizadas; saída do CLI descartada; teste automatizado com valores-sentinela                                                                                            |

O risco residual é a dependência de código próprio para o envio e a validação.
Ele é coberto por testes offline na esteira de backup e pelo ensaio de
restauração periódico registrado na #312.

## Observabilidade operada na homologação — #500, 14/12/2026

Este registro atualiza as ameaças TM-07, TM-12 e TM-19 para a homologação. A
coleta usa serviços gerenciados da OCI (Monitoring, Logging, APM Always Free e
Notifications) e não cria collector nem painel na VM.

- **TM-07, exposição por telemetria:** os traces chegam ao APM com valores de
  query redigidos e sem health checks. Os logs da aplicação chegam por um
  publicador que só aceita três rotas GET normalizadas e descarta linhas com
  parâmetros ou campos extras. O painel e a consulta salva são acessíveis
  somente por IAM, no compartimento da homologação.
- **TM-12, indisponibilidade:** os alarmes de CPU (> 85%) e memória (> 90%)
  notificam um tópico exclusivo. A entrega foi comprovada pela métrica
  `DeliveredMessagesCount` após uma notificação de teste identificada.
- **TM-19, destino de telemetria:** o destino é o endpoint OTLP do domínio APM
  da própria tenancy, por HTTPS. A chave de ingestão é entregue como segredo
  de arquivo do Compose e nunca aparece em variável de ambiente, Git ou log.

Risco residual: as métricas OTLP excederam a franquia (`PAYLOAD_THROTTLED`)
com exportação a cada 60 s. O intervalo passou a 300 s no override. Há um
único destinatário humano para os alertas, e a tenancy tem um único titular
(ver #311). Produção exige destinatários institucionais e revisão de retenção.

## Confirmação da senha atual — #727, 26/12/2026

Uma sessão roubada (`TM-01`) poderia testar a senha atual pela troca de senha ou
pela exportação PDF (`TM-08`), limitada apenas por minuto e em memória. As duas
operações passam a compartilhar um contador persistido na conta, com pausa de cinco
minutos após cinco falhas em 15 minutos. Permanece o risco de quem controla a sessão
repetir a pausa e adiar a troca do titular; a recuperação é a redefinição por outro
administrador. A borda e o ensaio acompanhado ainda dependem do ambiente hospedado.

Em 28/12/2026 foi confirmado por teste que quem sabe o e-mail de um Administrador pode
repetir o bloqueio do login a cada 15 minutos (`TM-11`). A sessão aberta e a portaria
continuam, mas o Administrador local não exporta o PDF enquanto durar o bloqueio. A
mitigação por navegador conhecido é uma proposta sem decisão.
Detalhes em [limites e recuperação](local-auth-throttling.md).

## Confirmação Google da exportação PDF — #699, 26/12/2026

Decisão e limites no
[ADR 0015](../architecture/decisions/0015-google-account-confirmation-for-pdf-export.md).

| Ameaça                                                  | Controle no servidor                                                                                                |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Token do DAT roubado usado em outro navegador (`TM-01`) | O `sub` do Google precisa ser o da mesma conta. O `state` só vale no navegador que recebeu os cookies de correlação |
| Confirmação virar login, ou login virar confirmação     | A finalidade fica no `state` cifrado e o callback termina sem cookie de identidade, sessão ou vínculo               |
| Repetição, concorrência e troca de filtros (`TM-08`)    | Uso único e atômico, 2 minutos, mesmo relatório, filtros, sessão e versão da credencial                             |
| Perfil, conta ou sessão revogados entre as etapas       | Nova verificação ao concluir a passagem e ao consumir, com a linha da conta bloqueada                               |
| CSRF e redirecionamento aberto                          | Início exige bearer, sem CORS. O retorno é um caminho fixo com uma situação de lista fechada                        |
| Exposição de filtros ou identidade                      | Filtros só no corpo e na memória da API. URL, log e auditoria não os recebem                                        |

Risco residual: a passagem comprova a conta Google disponível no navegador, e não uma
nova digitação da senha Google. Em computador compartilhado com as duas contas abertas,
outra pessoa pode confirmar. A confirmação fica em memória e exige uma única instância
da API. A validação HTTPS com titular consentido continua pendente.

## Leitor local de placas — contrato experimental #1032

O módulo [`plateSuggestion.ts`](../../src/frontend/src/features/access-records/model/plateSuggestion.ts)
define a fronteira B10, entre um futuro leitor de placas e o formulário de
entrada. Hoje nenhuma tela usa o módulo e não existe adaptador de leitor. A
tabela separa o que o contrato atual faz do que a integração ainda precisa
cumprir. Os testes usam dublês de leitor e cobrem resposta atrasada, leitura
inválida, erro, tempo limite e descarte de dados extras.

| Regra da fronteira                  | No contrato atual                                                                                                 | Exigido antes de ligar um leitor                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A sugestão nunca autoriza           | O módulo devolve um texto de placa com formato válido e não grava nem consulta a API                              | A gravação usa o endpoint atual, com autorização e regras no servidor. A sugestão não abre cancela nem identifica o condutor          |
| Uma pessoa confirma                 | O módulo não escreve no formulário. Resposta atrasada não troca o texto digitado nem chega à visita seguinte      | A tela pede aceite explícito e invalida a tentativa em edição, limpeza, troca de sessão e saída da tela                               |
| Falha volta ao preenchimento manual | Leitura inválida vira abstenção. Erro do leitor e tempo limite viram resultados próprios, sem exceção para a tela | O campo manual continua disponível durante a leitura e depois de qualquer falha                                                       |
| A imagem não sai da máquina         | O contrato não tem campo de imagem e descarta dados extras do adaptador. O módulo não emite telemetria            | O adaptador processa o quadro no próprio computador, sem envio a terceiros, e mantém quadros e placas fora de logs, métricas e traces |

O leitor é uma origem não confiável. Uma placa trocada ou exibida de propósito
à câmera pode gerar uma leitura com formato válido, e a conferência visual por
quem opera a portaria continua necessária. Reveja esta seção quando houver
adaptador, câmera ou tela, porque o processamento local ainda não foi testado
com um leitor real.
