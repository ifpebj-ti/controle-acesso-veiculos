# ADR 0001 — Ciclo de vida seguro de sessões

- **Estado:** aceita; política temporal validada institucionalmente
- **Data:** 24 de setembro de 2026
- **Rastreabilidade:** Issues #190, #191 e #268

## Contexto

O JWT de acesso expira em 15 minutos e fica somente em memória no frontend. Isso
limita o impacto de uma exposição, mas exige novo login ao expirar ou recarregar
a página. A estação da portaria opera durante turnos longos. Aumentar apenas a
validade do JWT ampliaria a janela de abuso e não permitiria revogação confiável.

O sistema é first-party e usa frontend e API no mesmo site por meio do proxy
`/api`. Aplicativos não web futuros poderão continuar usando o contrato de access
token apropriado ao seu canal, sem receber automaticamente o cookie do navegador.

## Decisão

Adotar access token curto em memória e uma família de refresh tokens opacos:

- 256 bits de aleatoriedade obtidos do CSPRNG da plataforma;
- valor bruto somente em cookie `HttpOnly`, `SameSite=Strict`, `Secure` em
  produção e caminho mínimo `/auth`;
- somente SHA-256 do valor bruto no PostgreSQL;
- rotação a cada renovação, sob transação e bloqueio de linha;
- reutilização de token consumido revoga a família conhecida e gera auditoria, com a
  exceção curta da #1131, descrita abaixo;
- logout e desativação de conta revogam a família no servidor;
- perfil ou conta inativo não renova;
- 15 minutos sem atividade humana e 12 horas de duração absoluta, conforme
  decisão institucional; os valores permanecem configuráveis por ambiente e o
  JWT continua com 15 minutos;
- renovação e logout exigem token antifalsificação emitido pelo servidor;
- nenhuma credencial de sessão é aceita em URL, armazenamento web, log ou
  auditoria.

O Nginx same-origin traduz o caminho de cookie `/auth` para o caminho público
`/api/auth`. Qualquer proxy alternativo precisa preservar HTTPS, cabeçalhos e
essa correspondência de caminho.

O ambiente `LocalContainer` permite cookies sem `Secure` apenas para o Compose
HTTP em loopback. Produção exige HTTPS e um key ring do ASP.NET Core Data
Protection persistente, criptografado e compartilhado entre réplicas.

> **Evolução posterior:** a ADR 0003 substituiu o key ring efêmero do Compose por
> volume durável e XML protegido com certificado X.509. O modo HTTP local continua
> restrito ao loopback, mas reiniciar apenas o container não deve perder as chaves.

## Contrato para o frontend

1. Ao iniciar ou recarregar, obter `requestToken` em `GET /auth/csrf`.
2. Enviar esse valor no cabeçalho `X-CSRF-TOKEN` de `POST /auth/refresh` e
   `POST /auth/logout`. O navegador transporta os cookies; o JavaScript não lê o
   refresh token.
3. Manter o JWT retornado por login/refresh somente em memória.
4. Antes da expiração, renovar uma única vez; após um 401 elegível, permitir no
   máximo uma renovação e uma repetição da requisição original.
5. Coordenar abas para que apenas uma delas renove por vez. Renovação paralela do
   mesmo token deixa uma única sessão válida; o token substituído encerra a família
   se for usado depois da tolerância da #1131.
6. Se a renovação falhar, limpar a identidade em memória e solicitar login, sem
   loop e sem revelar o motivo interno.
7. No logout, tentar a revogação; independentemente da resposta, apagar o estado
   local. Indisponibilidade deve ser apresentada sem afirmar revogação concluída.
8. Ler os cabeçalhos `X-Session-Server-Time`,
   `X-Session-Inactivity-Expires-At` e `X-Session-Absolute-Expires-At` emitidos no
   login e na renovação. Eles permitem calcular durações usando uma única
   referência do servidor e não expõem credenciais.
9. Renovar somente quando houve atividade humana relevante dentro da janela. Um
   temporizador em segundo plano, mudança de aba ou retomada do dispositivo não
   contam como atividade. Ao atingir qualquer prazo, encerrar o estado local e
   coordenar o encerramento entre abas.

## Alternativas consideradas

- **JWT longo:** rejeitado por ampliar a janela de comprometimento e não oferecer
  revogação de sessão.
- **Refresh token em `localStorage` ou `sessionStorage`:** rejeitado por expor a
  credencial a JavaScript e persistir seu impacto em caso de XSS.
- **Refresh token estático:** rejeitado por impedir detecção de reutilização.
- **Cookie de autenticação para todas as chamadas/BFF:** reduz ainda mais a
  exposição de tokens no navegador, mas exigiria trocar o contrato já integrado,
  proteger todas as mutações contra CSRF e separar clientes não web. Pode ser
  reavaliado antes de uma arquitetura distribuída ou SSO institucional.
- **OAuth/OIDC institucional:** posteriormente confirmado e detalhado na
  [ADR 0005](0005-google-oidc-and-emergency-access.md). A sessão própria continua
  válida depois que o Google comprova a identidade.

## Consequências

- a sessão sobrevive a recarregamentos sem persistir JWT no navegador;
- uso de access token roubado depende de sua validade curta e da família ativa
  no servidor, conforme a extensão da Issue #647;
- replay, logout e desativação passam a ter estado revogável no servidor;
- cada renovação grava uma nova linha e exige política posterior de retenção e
  limpeza alinhada à Issue #30;
- HTTPS deixa de ser apenas recomendação: é requisito para cookies de produção;
- respostas perdidas têm só a tolerância curta da #1131; a política
  de ociosidade compartilhada e retomada do dispositivo pertence à Issue #268;
- a proteção completa do tablet depende da integração do cliente e de validação
  humana no dispositivo usado pela portaria.

## Esclarecimento operacional — Issue #591

Uma resposta de renovação pode se perder depois que a transação de rotação foi
confirmada. Nesse caso, se o navegador não receber o novo cookie e reapresentar
o anterior, o servidor identifica reutilização e revoga o sucessor ativo. O
protocolo não distingue esse caso de uma credencial antiga reapresentada por
terceiro. A recuperação é uma autenticação nova, com outra família de sessão;
não se deve repetir indefinidamente o cookie antigo nem aceitar o token
consumido por uma tolerância genérica. A #1131, abaixo, abre só uma exceção de 30 segundos.

A [investigação de recargas](../../validation/session-reload-investigation-2026-11-02.md)
separa essa reprodução controlada do incidente real e do bloqueio 429 do WAF.
Não há mudança da política aceita nem comprovação de que esse mecanismo causou
todas as saídas de sessão observadas.

## Resposta perdida ao recarregar a página — Issue #1131

- **Estado:** proposta; passa a valer com a aprovação do PR da #1131
- **Data:** 27 de dezembro de 2026

Recarregar a página durante a renovação voltou a desconectar na homologação. O trecho
acima recusava uma tolerância genérica, e isso continua valendo. A exceção é restrita:

1. O token apresentado foi trocado por rotação há no máximo 30 segundos.
2. A família ainda tem uma sessão ativa. Logout, troca de senha, conta desativada,
   inatividade, prazo absoluto e reutilização já detectada continuam definitivos.
3. A sessão ativa é trocada de novo, sob o bloqueio da conta. A família nunca tem dois
   tokens de renovação válidos.

Depois dos 30 segundos, o mesmo token encerra a família e gera a auditoria de antes.

**O que se perde.** A cópia de um token deixa de ser detectada na hora quando a cópia e o
navegador legítimo renovam com o mesmo token em até 30 segundos:

- Se a cópia renova por último, o navegador fica com o token substituído. Ao renovar
  depois da janela, ou ao sair, ele encerra a família inteira.
- Se o navegador não voltar a renovar nem sair, por exemplo porque o aparelho foi
  desligado, a cópia pode renovar até o prazo absoluto de 12 horas. A inatividade não a
  limita, porque cada renovação conta como atividade.
- Se a cópia renova primeiro, o navegador segue sem aviso. A cópia conserva o token de
  acesso já emitido, de até 15 minutos, e pode não ser detectada se não renovar de novo.

Cada uso da tolerância gera um aviso no log da API, com o identificador da conta e sem
token nem hash. Um F5 e uma cópia são iguais nesse aviso: repetição fora de recargas
merece investigação.

Uma renovação da página antiga processada depois da nova ainda pode deixar o navegador
com o token substituído e desconectar na renovação seguinte. É raro e segue o caminho
seguro. O cookie `HttpOnly`, `Secure` e
`SameSite=Strict` e o token antifalsificação continuam obrigatórios.

**Alternativas.** Manter a recusa imediata é mais rígido, mas encerra o turno de quem
aperta F5. Guardar o token no navegador para reenviar foi rejeitado por expor a
credencial. Não rotacionar foi rejeitado por impedir a detecção.

## Renovação sem resposta no navegador — Issue #1137

- **Estado:** proposta; passa a valer com a aprovação do PR da #1137
- **Data:** 28 de dezembro de 2026

O navegador desiste de `/auth/csrf` e de `/auth/refresh` em 10 segundos cada. Antes deles,
espera no máximo 10 segundos pela trava que outra aba segura na renovação. A falta de
resposta não prova recusa: a sessão continua e a renovação é tentada de novo a cada 5
segundos, até o access token vencer. Só o 401 do servidor, a inatividade, o prazo absoluto
ou uma resposta fora do contrato encerram a sessão. Se a renovação devolve outra conta,
porque alguém entrou em outra aba, esta aba encerra a sessão dela e não envia o que estava
pendente. A outra aba continua.

A tolerância de 30 segundos da #1131 conta desde a rotação. Depois de um `/auth/refresh`
sem resposta, o próximo sai cerca de 15 segundos mais tarde quando a trava está livre e o
CSRF responde logo. A espera pela trava e o CSRF somam até 20 segundos, então no pior caso
ele sai cerca de 35 segundos depois e pode ser recusado. Se a rotação ocorreu, o servidor
encerra então a família, como antes.

Risco aceito: uma renovação antiga, respondida depois de um novo login em outra aba, ainda
pode trocar o cookie do navegador. A tela ignora a resposta, mas não desfaz o cookie. Só o
servidor poderia impedir.

Ao abrir a página, a restauração que passa do limite é repetida uma vez. Se o servidor não
responde, inclusive por falha de rede, a tela pede o login e mantém só os prazos locais,
para que recarregar ainda possa recuperar a sessão. Num aparelho compartilhado, isso
equivale a fechar e reabrir a página dentro do prazo de inatividade.

## Validação da família no token de acesso — Issue #647

O JWT passa a incluir `sid`, com o UUID estável da família persistida. A
validação por requisição combina conta/perfil/versão de credencial com a
existência de um sucessor ativo da mesma família e do mesmo usuário, dentro
dos prazos absoluto e de inatividade. Não há cache positivo dessa decisão.

Uma linha consumida por rotação não encerra a família: o sucessor válido mantém
os access tokens ainda não expirados utilizáveis. Logout e reuso revogam todos
os sucessores; a próxima autenticação após a conclusão da transação recusa os
tokens dessa família. Uma sessão independente do mesmo usuário não é revogada.
Requisições já autorizadas e em execução não são canceladas retroativamente.

Não é necessária migration: o UUID e os índices da família já existem. Tokens
emitidos antes desta mudança, sem `sid`, são recusados. A implantação exige
reautenticação ou renovação pelo backend atualizado; coordenar atualização,
rollback e testes de Google/local sem misturar instâncias com contratos de
emissão distintos. Código e testes locais não comprovam implantação.

## Referências

- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [ASP.NET Core antiforgery](https://learn.microsoft.com/aspnet/core/security/anti-request-forgery?view=aspnetcore-10.0)
- [OAuth 2.0 for Browser-Based Applications](https://datatracker.ietf.org/doc/draft-ietf-oauth-browser-based-apps/27/)
