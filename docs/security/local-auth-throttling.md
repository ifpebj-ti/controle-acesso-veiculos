# Limites e recuperação da autenticação local

Candidato local na Issue #727. A proteção de confirmação de senha deste
incremento permanece sujeita a revisão e homologação. O login local mantém
a política existente. A configuração efetiva da borda e da API deve ser
confirmada antes de mudar os limites de login.

## Controles no código atual

| Operação                        | Controle padrão                                                            | Resposta                                                         |
| ------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Requisição à API                | 300 por 60 segundos, pelo usuário autenticado ou endereço da conexão       | HTTP 429, sem fila                                               |
| Endpoints com política de login | 30 por 60 segundos, pelo endereço da conexão                               | HTTP 429 sem indicar se a conta existe                           |
| Login com senha local           | Cinco falhas consecutivas bloqueiam temporariamente a conta por 15 minutos | Erro genérico de autenticação                                    |
| Troca autenticada de senha      | Cinco requisições por 60 segundos, pelo usuário autenticado                | HTTP 429; senha atual incorreta não alimenta o contador do login |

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

## Política do candidato de confirmação de senha

- Preservar cinco falhas e 15 minutos na política atual de login local.
  Confirmar o comportamento de expiração e recuperação com dados fictícios.
- Na troca autenticada, contar somente verificações de senha atual que
  efetivamente falharam. Usar a identidade autenticada e a versão da credencial,
  com janela de 15 minutos e pausa inicial de cinco minutos após cinco falhas.
  Retornar HTTP 429 com `Retry-After` durante a pausa. Requisições recusadas
  pela pausa não prorrogam o prazo. Esses valores são candidatos a ajuste após
  o ensaio, incluindo o turno com maior movimento.
- Serializar leitura, incremento e decisão no mesmo limite transacional que
  protege a conta. Manter no máximo um estado ativo por conta e finalidade,
  com expiração. A troca ou redefinição bem-sucedida elimina o estado da
  credencial anterior e mantém a revogação já prevista no serviço.
  A versão autenticada é conferida novamente sob o bloqueio da conta para que
  uma requisição em trânsito não incremente o estado da nova credencial.
- Restringir a pausa ao fluxo autenticado de troca de senha. Manter a sessão
  operacional no erro de senha conforme as regras atuais. Contas com troca
  obrigatória continuam limitadas ao fluxo previsto e podem recorrer ao
  procedimento administrativo já autorizado. Google e confirmação de PDF
  seguem regras próprias.
- Registrar o evento de início da pausa e a recuperação administrativa com
  autoria e correlação. Retirar senha, corpo e identificadores de sessão da
  telemetria. Expor ao operador apenas o resultado e o tempo de espera.
- Tratar a origem como defesa complementar. Verificar a cadeia de proxies de
  confiança e os limites efetivos da borda em ambiente isolado. Usar dados
  agregados para avaliar gargalos e falsos positivos em rede compartilhada.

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
