# Validação de texto nas fronteiras da aplicação

O registro de entrada geral recusa NUL em nome do condutor, objetivo, campos
de documento, tipo do veículo, marca, modelo, cor e observação antes de chamar
o store. Placa e categoria mantêm os validadores de formato e catálogo. A
consulta de auditoria recusa NUL no filtro `entity` antes de consultar o banco.
O endpoint retorna validação HTTP 400 com o campo correspondente.

O caractere não é removido silenciosamente: substituir texto inválido poderia
mudar o dado informado sem o usuário perceber. Unicode, acentos, tabulação e
quebras de linha legítimas em observações continuam aceitos, dentro dos limites
de tamanho existentes. O valor rejeitado não precisa aparecer em logs ou erros.

Os auxiliares de validação de campos obrigatórios/opcionais de acesso também
protegem os pontos que já os reutilizam, mas isso não significa cobertura
universal de todos os endpoints. Desde a #1117, o `InvalidTextMiddleware` recusa
NUL na query e no corpo JSON de todas as rotas, com o corpo somente em memória.

As regressões de aplicação verificam recusa antes do store e preservação de
observação multilinha. As verificações HTTP usam banco descartável e conferem
que a entrada recusada não foi criada. Entrega, implantação e reteste continuam
sendo estados distintos.

Referência: [OWASP — Input Validation](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html).

## Buscas administrativas de contas e eventos

O filtro `search` de contas e o filtro `name` de consulta de eventos também
recusam NUL antes de chamar o store. Isso inclui o caractere recebido por
percent-encoding na query string. A resposta é validação HTTP 400 por campo,
sem refletir o filtro rejeitado. Unicode, acentos, apóstrofos e a normalização
já existente são preservados. A autorização dos endpoints permanece igual.

As regressões de aplicação verificam que o store não é chamado, e os testes
HTTP autenticados usam PostgreSQL descartável. Não constituem reteste do site
hospedado nem cobertura de todo cadastro, justificativa ou filtro do sistema.

## Letras perdidas e acentos trocados (#862)

Um nome pode chegar danificado quando um programa lê o texto em uma codificação e
o envia em outra. A API trata os casos assim:

| O que chega no corpo JSON                                   | Exemplo | Antes               | Agora           |
| ----------------------------------------------------------- | ------- | ------------------- | --------------- |
| U+FFFD, direto ou como `\ufffd`                             | `Jos�`  | Gravado             | 400 com o campo |
| Bytes impossíveis na codificação declarada, como `us-ascii` | `Jos?`  | Gravado com a troca | 400 com o campo |
| Bytes que não são UTF-8, sem declarar outra codificação     | —       | 400 sem o campo     | 400 com o campo |
| Codificação desconhecida, como `windows-1252`               | —       | 500                 | 415             |
| Texto UTF-8 válido que já veio trocado                      | `JosÃ©` | Gravado             | Gravado         |
| Bytes UTF-8 declarados como `iso-8859-1`                    | `JosÃ©` | Gravado             | Gravado         |

Nos dois últimos casos o texto é válido, e a API não tem como saber o que a pessoa quis
escrever. Eles nascem no cliente. O Windows PowerShell 5.1, por exemplo, lê um script UTF-8
sem BOM na codificação antiga do Windows. O `Initialize-DemoData.ps1` monta os acentos por
código para evitar isso. Em outro script, salve o arquivo com BOM e envie
`charset=utf-8`.

O comando `--bootstrap-admin` não passa pelo HTTP e recusa NUL e U+FFFD no nome.

A verificação vale para o valor do campo. Uma letra ilegível no nome de um campo não é
recusada: o campo fica desconhecido e é ignorado, como qualquer outro que a API não conhece.

A senha é a exceção. Ela pode conter U+FFFD, porque é comparada e nunca exibida, e recusá-la
deixaria sem entrar a conta que já a usa. O NUL continua recusado.

A query continua aceitando U+FFFD, para que a busca encontre um nome já gravado assim.
A exportação PDF recebe os filtros no corpo. Por isso, o filtro com U+FFFD que funciona na
tela é recusado com 400 no PDF.
Nada foi alterado nos dados existentes. Um campo antigo com U+FFFD precisa ser digitado de
novo quando a tela o reenvia.
