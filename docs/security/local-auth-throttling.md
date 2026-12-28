# Limites e recuperação da autenticação

Política única dos limites de tentativa (Issue #727). Os valores são os padrões do
repositório. O WAF vale só na homologação hospedada.

## Política

| Controle                                                                                                               | Limiar                             | Duração                                                      | Chave                           | Resposta                        |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------ | ------------------------------- | ------------------------------- |
| WAF: login com senha e as três etapas do login Google                                                                  | 30 em 60 s                         | Bloqueio de 5 min                                            | Endereço de origem              | 429 em texto simples            |
| API: login com senha, início e conclusão do login Google                                                               | 30 em 60 s                         | Até a janela virar                                           | Endereço de origem              | 429 com `Retry-After`           |
| API: renovação de sessão                                                                                               | 120 em 60 s com cookie, 30 sem ele | Até a janela virar                                           | Endereço de origem              | 429 com `Retry-After`           |
| API: demais requisições                                                                                                | 300 em 60 s                        | Até a janela virar                                           | Usuário, ou endereço sem sessão | 429 com `Retry-After`           |
| API: troca de senha, exportação PDF, início da confirmação Google do PDF, redefinição e reativação com nova credencial | 5 em 60 s, somadas                 | Até a janela virar                                           | Usuário                         | 429 com `Retry-After`           |
| Conta: senha de login errada                                                                                           | 5 falhas sem um acerto no meio     | Bloqueio de 15 min, que novas tentativas não prorrogam       | Conta local                     | 401 igual ao de qualquer recusa |
| Conta: senha atual errada na troca ou na exportação                                                                    | 5 falhas em 15 min, somadas        | Pausa de 5 min nas duas operações, que recusas não prorrogam | Conta local                     | 429 com `Retry-After`           |

- As cotas da API ficam em memória e recomeçam com ela. O bloqueio e a pausa ficam no
  banco e resistem a reinício e a pedidos simultâneos.
- O início do bloqueio e o da pausa geram auditoria com a conta e o prazo, sem senha,
  e-mail ou endereço.
- Quem não acertou a senha recebe a mesma resposta para conta inexistente, inativa,
  bloqueada ou do Google. A conta bloqueada não é avisada, porque o aviso confirmaria que
  ela existe.
- Uma conta Google não tem senha local. Tentativas com senha não a bloqueiam, então
  ninguém tranca a conta de um porteiro por esse caminho.
- Na confirmação da senha só conta a senha verificada e errada, em sessão válida. Erro de
  formulário e versão antiga da credencial não contam. Contas Google confirmam o PDF pelo
  Google ([ADR 0015](../architecture/decisions/0015-google-account-confirmation-for-pdf-export.md)).

## Quem respondeu 429

- **API:** `application/problem+json` com `correlationId` e `Retry-After`.
- **WAF:** texto `Too many requests. Try again later.`, sem `correlationId` nem
  `Retry-After`. A requisição não aparece no log da API.
- O Nginx e o Caddy não limitam requisições. O Nginx informa à API o último endereço
  público visto pela borda, e um endereço inventado pelo cliente é ignorado.

## Recuperação

| Situação                                         | O que fazer                                                                                                                                                                                          |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Endereço no limite                               | Esperar o tempo de `Retry-After`, ou 5 minutos se foi o WAF. No limite de login, quem já tem sessão aberta continua trabalhando. No de renovação, a sessão pode não ser renovada até a janela virar. |
| Conta bloqueada                                  | Esperar 15 minutos. A sessão aberta continua e pode ser renovada. Só a exportação PDF com senha local é recusada até o bloqueio acabar.                                                              |
| Conta bloqueada, com pressa                      | Outro Administrador redefine a credencial. Isso encerra as sessões da conta e libera o login com a credencial temporária.                                                                            |
| Administrador bloqueado, com uma sessão aberta   | Trocar a própria senha nessa sessão. A troca limpa o bloqueio.                                                                                                                                       |
| Único Administrador bloqueado, sem sessão aberta | Só esperar. Se o ataque continua, bloquear a origem no WAF. Nenhuma rota da API desbloqueia, e não se altera o banco à mão.                                                                          |
| Confirmação de senha em pausa                    | Esperar 5 minutos. A pausa não afeta login, sessão nem portaria. A redefinição por outro Administrador também a limpa.                                                                               |

## Riscos de disponibilidade

- **Terceiro bloqueia um Administrador.** Quem sabe o e-mail pode errar a senha cinco vezes
  a cada 15 minutos e manter a conta bloqueada para novos logins enquanto insistir. O
  Administrador local também fica sem exportar o PDF, mesmo com a sessão aberta. São
  poucas tentativas, então o limite por endereço não percebe. A portaria não para, porque
  usa contas Google. A redefinição por outro Administrador libera a conta, mas ela pode ser
  bloqueada de novo. Por isso, mantenha dois Administradores e trate bloqueios repetidos na
  auditoria como sinal de ataque.
- **Rede compartilhada.** Pessoas atrás do mesmo endereço público dividem a cota. Um login
  Google gasta três das 30 requisições do WAF, o que dá cerca de dez logins por minuto no
  campus. Alguém na mesma rede pode esgotar a cota e impedir novos logins por 5 minutos.
  A renovação tem cota própria, de 120 por minuto por endereço, e qualquer cookie de sessão
  não vazio conta nela. Quem a esgotar impede as renovações da mesma rede até a janela virar.
- **Sessão roubada.** Quem controla uma sessão pode repetir a pausa e adiar a troca de senha
  do titular. A redefinição por outro Administrador encerra essa sessão.
- **Muitos endereços.** Os limites por endereço não seguram um ataque distribuído. O
  bloqueio por conta segura, e é a razão de ele não considerar a origem.
- **Tempo de resposta.** Logins simultâneos na mesma conta esperam uns pelos outros, e os de
  uma conta inexistente não. Uma tentativa isolada também difere: a senha errada de uma conta
  ativa grava a falha no banco, e a de uma conta inexistente não grava nada. A diferença pode
  indicar que a conta existe. Isso foi lido no código e não foi medido.

## Proposta em aberto: navegador conhecido

Para que um terceiro não consiga manter o Administrador fora, o servidor pode marcar com um
cookie protegido o navegador em que a conta já entrou. As falhas de um navegador conhecido
teriam contador próprio, também de cinco, e o bloqueio causado por desconhecidos não valeria
para ele. É o _device cookie_ descrito pela OWASP.

- **Ganho:** o ataque remoto deixa de trancar quem usa o próprio computador.
- **Custo:** quem rouba o cookie ganha um segundo contador de cinco tentativas. A mudança
  exige contador por navegador no banco, invalidação na troca de senha e revisão de
  segurança. Um navegador novo continua sujeito ao bloqueio.
- **Por que não agora:** acrescenta estado e uma exceção ao bloqueio. A decisão é de quem
  mantém o projeto.

Foram descartados reduzir ou retirar o bloqueio, contar falhas só por endereço e criar uma
rota de desbloqueio. As duas primeiras ajudam quem tenta adivinhar a senha. A terceira
repete a redefinição, que já existe.

## Reversão

As cotas da API mudam por `RateLimiting__*`, sem nova imagem
([lista](authentication.md)). A migration `LimitAuthenticatedPasswordConfirmation` só
acrescentou três colunas, e a imagem anterior funciona com elas. O downgrade perde somente
as pausas em curso.

## Evidência

- `RateLimitingTests`: um endereço no limite e outro entrando, endereço forjado,
  `Retry-After`, pedidos simultâneos e cotas separadas.
- `LoginLockoutTests`: bloqueio causado por terceiro, prazo que não se estende, as três
  recuperações, falhas simultâneas, resposta uniforme e conta Google que não bloqueia.
- `PasswordConfirmationPauseTests`: contador único, concorrência, expiração e redefinição.
- `infrastructure/security/verify_client_address.sh`: endereço que o proxy envia à API.
- Homologação: a regra do WAF foi lida em 05/12/2026, e o endereço do cliente foi conferido
  em 28/12/2026 atrás do balanceador real.

**Pendente:** ensaio acompanhado na homologação, com contas fictícias, que esgote o limite de
um endereço e confirme que outro entra. Combine a janela e a volta à configuração anterior.

Referências: [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html),
[OWASP device cookies](https://owasp.org/www-community/Slow_Down_Online_Guessing_Attacks_with_Device_Cookies),
[NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) e
[autenticação do projeto](authentication.md).
