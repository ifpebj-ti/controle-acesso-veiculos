# Limites e recuperação da autenticação local

Implementado na Issue #727. A confirmação da senha atual tem uma pausa própria,
persistida na conta. O login local mantém a política existente. O comportamento
da borda e o ensaio acompanhado dependem do ambiente hospedado e continuam
pendentes.

## Controles no código atual

| Operação                                             | Controle padrão                                                                               | Resposta                                                     |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Requisição à API                                     | 300 por 60 segundos, pelo usuário autenticado ou endereço da conexão                          | HTTP 429, sem fila                                           |
| Endpoints com política de login                      | 30 por 60 segundos, pelo endereço da conexão                                                  | HTTP 429 sem indicar se a conta existe                       |
| Login com senha local                                | Cinco falhas consecutivas bloqueiam temporariamente a conta por 15 minutos                    | Erro genérico de autenticação                                |
| Troca de senha e exportação PDF, por requisição      | Cinco por 60 segundos, pelo usuário autenticado, em memória e somadas                         | HTTP 429                                                     |
| Troca de senha e exportação PDF, por senha incorreta | Cinco falhas em 15 minutos pausam as duas operações por 5 minutos, em contador único na conta | HTTP 429 com `Retry-After`; não alimenta o contador do login |

O limitador da API inclui `Retry-After` quando a janela fornece esse valor.
Os valores são padrões do repositório. O WAF pode negar uma requisição antes
que ela chegue à API. Correlacione o horário e o identificador de requisição
com registros de borda e aplicação antes de atribuir a origem de uma recusa.
Em redes compartilhadas, o limite por endereço pode afetar vários operadores.

Em 05/12/2026, a leitura da configuração OCI encontrou WAF e política ativos.
A regra aplicada a `/auth/login` estava configurada para 30 requisições em
60 segundos e resposta 429. A descoberta de provedores estava fora desse
recorte. A consulta verificou a configuração da borda. A medição acompanhada
da resposta efetiva e a atribuição do 429 entre as camadas continuam pendentes.

## Política da confirmação de senha

- O login local preserva cinco falhas e 15 minutos de bloqueio.
- Troca de senha e exportação PDF confirmam a mesma senha e usam o mesmo
  contador (`PasswordConfirmationPolicy`). Com contadores separados, a exportação
  serviria para continuar as tentativas durante a pausa da troca, e vice-versa.
- Só conta a senha atual efetivamente verificada e incorreta, em uma sessão válida
  com a versão vigente da credencial. Erros de formulário, limite por requisição e
  versão antiga não contam.
- Cinco falhas em 15 minutos iniciam uma pausa de cinco minutos. Durante a pausa,
  até a senha correta é recusada com HTTP 429 e `Retry-After`. As recusas não
  contam nem prorrogam o prazo. Os valores podem ser ajustados após o ensaio.
- Leitura, incremento e decisão ocorrem sob o bloqueio da linha da conta. A versão
  da credencial é conferida novamente nesse ponto.
- Troca de senha, credencial temporária emitida por administrador e vínculo Google
  limpam o contador. Uma exportação bem-sucedida não limpa: a janela expira sozinha.
- A pausa não afeta login, sessão nem operação da portaria. Um bloqueio de login já
  existente continua impedindo a exportação PDF.
- O início da pausa gera auditoria com a conta e o prazo, sem senha nem e-mail.
  Cada exportação recusada mantém a auditoria de falha já existente.
- Contas Google confirmam o PDF pelo próprio Google e não usam este contador
  ([ADR 0015](../architecture/decisions/0015-google-account-confirmation-for-pdf-export.md)).
- Tratar a origem como defesa complementar. Verificar a cadeia de proxies de
  confiança e os limites efetivos da borda em ambiente isolado. Usar dados
  agregados para avaliar gargalos e falsos positivos em rede compartilhada.

## Riscos residuais e recuperação

- Quem não está autenticado na conta não consegue iniciar a pausa. Quem controla
  uma sessão da conta consegue repeti-la e adiar a troca de senha do titular.
  Outro administrador pode redefinir a credencial, o que revoga as sessões e limpa
  a pausa. O administrador não redefine a própria credencial, o que reforça a
  necessidade de dois administradores funcionais.
- O login continua sujeito ao bloqueio por falhas de terceiros que conheçam o
  e-mail da conta. Esse comportamento é anterior e não foi alterado.
- O limite por requisição fica em memória e reinicia com a API. A pausa fica no
  banco e permanece após reinício ou troca de instância.

## Migration e reversão

`LimitAuthenticatedPasswordConfirmation` adiciona três colunas a `dbo.usuarios` e
não altera dados existentes. A versão anterior da imagem funciona com as colunas
presentes, portanto a reversão da imagem não exige downgrade. O downgrade remove
as três colunas e perde somente falhas e pausas em curso.

## Critérios para o ensaio e a reversão

1. Usar relógio controlado para conferir os limites, a expiração e a troca de
   versão. Verificar que validação do formulário e bloqueio anterior à
   aplicação não contam como senha incorreta.
2. Conferir concorrência de falhas e sucesso, refazer a consulta após
   resultado incerto e testar recuperação administrativa e revogação.
3. Com contas fictícias e janela acompanhada, verificar que a portaria
   continua operando, que a resposta é compreensível e que há correlação
   entre a resposta e a camada que a produziu.
4. Preparar reversão do incremento de configuração ou da imagem com o
   operador responsável. Preservar as proteções existentes e o histórico de
   auditoria. Registrar a política efetiva e o resultado antes de promoção.

Referências: [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html),
[NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) e
[autenticação do projeto](authentication.md).
