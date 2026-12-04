# Limites e recuperação da autenticação local

Proposta para revisão na Issue #727, com base na main `b337069`. Os valores
abaixo distinguem os padrões do código das sugestões para implementação.
As configurações aplicadas na borda e na VM serão verificadas no ensaio.

## Controles no código atual

| Operação | Controle padrão | Resposta |
| --- | --- | --- |
| Requisição à API | 300 por 60 segundos, pelo usuário autenticado ou endereço da conexão | HTTP 429, sem fila |
| Endpoints com política de login | 30 por 60 segundos, pelo endereço da conexão | HTTP 429 sem indicar se a conta existe |
| Login com senha local | Cinco falhas consecutivas bloqueiam temporariamente a conta por 15 minutos | Erro genérico de autenticação |
| Troca autenticada de senha | Cinco requisições por 60 segundos, pelo usuário autenticado | HTTP 429; senha atual incorreta não alimenta o contador do login |

O limitador da API inclui `Retry-After` quando a janela fornece esse valor.
Os valores são padrões do repositório. O WAF pode negar uma requisição antes
que ela chegue à API. Correlacione o horário e o identificador de requisição
com registros de borda e aplicação antes de atribuir a origem de uma recusa.
Em redes compartilhadas, o limite por endereço pode afetar vários operadores.

## Proposta a revisar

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
