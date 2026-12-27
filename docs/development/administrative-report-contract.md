# Contrato dos relatórios administrativos

O contrato foi introduzido na #441 e a matriz de perfis foi ampliada na #693.
A API aplica a política `reports:read` a todas as rotas de relatórios.
A tabela vale para a API e para a interface. A conta define a confirmação: senha
para conta local e nova passagem pelo Google para conta Google.

| Perfil e método            | Consulta  | Exportação PDF                                      |
| -------------------------- | --------- | --------------------------------------------------- |
| Administrador Local        | Permitida | Exige a senha local vigente.                        |
| Setor de Transporte Local  | Permitida | Exige a senha local vigente.                        |
| Setor de Transporte Google | Permitida | Exige nova passagem pela mesma conta Google (#699). |
| Porteiro e Vigilante       | Negada    | Negada.                                             |

## Consultas disponíveis

| Relatório                          | Endpoint                                |
| ---------------------------------- | --------------------------------------- |
| Movimentações gerais de veículos   | `GET /reports/vehicle-movements`        |
| Utilizações da frota institucional | `GET /reports/institutional-fleet`      |
| PDF de movimentações               | `POST /reports/vehicle-movements/pdf`   |
| PDF de utilizações da frota        | `POST /reports/institutional-fleet/pdf` |

As rotas de confirmação estão em [Confirmação pela conta Google](#confirmação-pela-conta-google).

Parâmetros comuns:

- `from` e `to`: datas locais obrigatórias no formato `AAAA-MM-DD`;
- período inclusivo de, no máximo, 31 dias;
- `page` a partir de 1 e `pageSize` entre 1 e 100;
- `status` opcional.

Os valores públicos aceitos em `status` são:

- movimentações gerais: `Aberto`, `Encerrado` e `Pendente`;
- frota institucional: `EmUso`, `Concluido`, `PendenteRetorno` e `Corrigido`.

Valores desconhecidos são rejeitados com `400`; não são convertidos em uma
consulta vazia bem-sucedida.

Movimentações também aceitam `plate`, `driverName` e `categoryName`. Frota
institucional aceita `plate`, `vehicleIdentification` e `driverName`. Os
filtros textuais são parciais e não diferenciam maiúsculas de minúsculas.
`plate` e `vehicleIdentification` são propriedades distintas e opcionais na
resposta: uma identificação interna nunca é apresentada como se fosse placa.

Nas movimentações, `exitAtUtc` null tem dois significados, e `status` os separa (#1123):

| `status`    | `closureType` | `exitAtUtc` | Significado                             | Tela e PDF                          |
| ----------- | ------------- | ----------- | --------------------------------------- | ----------------------------------- |
| `Aberto`    | null          | null        | O veículo ainda está no campus          | "Não registrado" e "Não informado"  |
| `Encerrado` | `Excepcional` | null        | O veículo saiu, e ninguém anotou a hora | "Não anotada", como saída, nas duas |

A regra vale para todo encerramento excepcional sem hora, do papel ou do sistema.
Nenhum campo foi acrescentado: um encerramento comum sempre tem `exitAtUtc`.

A resposta informa o período escolhido e o identificador do fuso institucional.
Um período sem dados retorna uma coleção vazia válida. Documento, credencial,
hash, token e demais dados desnecessários não integram a resposta da consulta.
O PDF de movimentações é a única saída com documento, sempre mascarado.

## Autoria e auditoria

O servidor resolve nome e perfil dos responsáveis usando os identificadores já
persistidos. O cliente não informa autoria. Cada consulta bem-sucedida cria um
registro mínimo de auditoria com o perfil solicitante, tipo de relatório, período e
resultado; o conteúdo pessoal do relatório não é duplicado na auditoria.

## Exportação PDF e confirmação reforçada

Os endpoints de exportação recebem período, filtros e `currentPassword` no corpo
JSON. A senha nunca integra URL, nome de arquivo, PDF, log ou auditoria. No
contrato local atual, cada exportação exige a senha vigente da conta autorizada e
usa a mesma política de limitação de tentativas das operações sensíveis.
Uma falha nessa confirmação devolve `403` com o código estável
`report_export_reauthentication_failed`. Ela não significa que a sessão venceu;
o frontend não deve encerrar a sessão nem repetir automaticamente a exportação.
Ausência ou invalidez da sessão continua sendo representada por `401`.

Senhas incorretas na exportação e na troca de senha usam o mesmo contador. Cinco
falhas em 15 minutos pausam as duas operações por cinco minutos, com `429` e
`Retry-After` em segundos. A sessão e as consultas continuam disponíveis. Consulte
[limites e recuperação](../security/local-auth-throttling.md).

### Confirmação pela conta Google

Conta Google não envia senha. A decisão e os limites estão no
[ADR 0015](../architecture/decisions/0015-google-account-confirmation-for-pdf-export.md).

1. `POST /reports/vehicle-movements/pdf/confirmation` ou
   `POST /reports/institutional-fleet/pdf/confirmation`, com o período e os filtros da
   exportação no corpo, devolve `200` com `authorizationUrl` e `expiresAtUtc`. Acima de
   1.000 registros, devolve `400` antes de abrir o Google.
2. A página navega para `authorizationUrl`. A passagem vale 5 minutos e só termina no
   mesmo navegador.
3. O navegador volta para `/relatorios?exportStatus=<situação>`, com `confirmed`,
   `cancelled`, `wrong-account`, `expired` ou `failed`. O valor serve só para exibição.
4. `GET /reports/pdf-confirmation` devolve `method` (`google` ou `password`), `status`,
   `expiresAtUtc` e `request`, com o relatório e os filtros. A tela recupera os filtros
   daqui e não precisa guardá-los no navegador nem na URL.
5. O `POST` de exportação, sem `currentPassword`, usa a confirmação em até 2 minutos,
   uma única vez, para o mesmo relatório e filtros.

`status` pode ser `none`, `pending`, `confirmed`, `expired`, `cancelled`,
`wrong-account` ou `failed`.

| Resposta | Código                                          | Significado                                                             |
| -------- | ----------------------------------------------- | ----------------------------------------------------------------------- |
| `403`    | `report_export_confirmation_required`           | Sem confirmação para este relatório e filtros, ou confirmação já usada  |
| `403`    | `report_export_confirmation_expired`            | A passagem ou a confirmação venceu                                      |
| `403`    | `report_export_confirmation_wrong_account`      | Foi escolhida outra conta Google                                        |
| `403`    | `report_export_confirmation_cancelled`          | A passagem foi cancelada no Google                                      |
| `403`    | `report_export_reauthentication_failed`         | Senha incorreta, ou conta, perfil ou sessão sem permissão para exportar |
| `409`    | `report_export_google_confirmation_unavailable` | Ao iniciar: a conta usa senha, ou o login Google está desabilitado      |

A conta com senha que exporta sem `currentPassword` continua recebendo `400`. Início da
confirmação e exportação somam no limite de 5 requisições por minuto (`429`). Depois de
um `503`, ou de um `400` por excesso de registros, é preciso confirmar de novo.
A auditoria registra relatório, provedor e resultado, sem filtros nem dados do Google.

O servidor:

- aplica novamente autorização e estado da conta, mesmo após o JWT;
- limita o período a 31 dias e o resultado a 1.000 registros;
- resolve autoria e nome do exportador sem aceitar esses valores do navegador;
- gera o arquivo em memória, sem armazenamento permanente;
- devolve `application/pdf`, nome previsível e `Cache-Control: no-store`;
- audita tipo, período, resultado e exportador sem copiar o conteúdo;
- produz um PDF vazio válido quando nenhum registro atende aos filtros.

### Apresentação do PDF

Os dois relatórios saem em A4 paisagem e seguem as planilhas oficiais do campus,
com o mesmo número, título, órgãos do cabeçalho, colunas e ordem (#496):

| Relatório     | Planilha | Colunas oficiais                                                                                               |
| ------------- | -------- | -------------------------------------------------------------------------------------------------------------- |
| Frota         | Nº 01    | Veículo, placa, km de saída, horário de saída, km de entrada, horário de entrada, motorista, itinerário        |
| Movimentações | Nº 02    | Nome completo do condutor, número de RG ou CPF, veículo, placa, horário de entrada, horário de saída, objetivo |

A última coluna, "Registro no sistema", tem fundo cinza-claro e reúne o que a
planilha em papel não prevê:

- frota: número do registro, situação, distância e responsáveis pela saída e pela
  entrada;
- movimentações: número do registro, situação, encerramento, categoria, evento
  quando houver e responsáveis pela entrada e pela saída.

Regras de apresentação:

- todas as páginas repetem o cabeçalho, o título, a linha com período, filtros,
  total, geração, fuso e exportador, os nomes das colunas e o número da página;
- a linha "Porteiro" e "Assinatura" aparece só na primeira página, em branco, para
  preenchimento à caneta. O sistema nunca a preenche;
- os horários incluem a data, porque o período pode ter vários dias;
- o texto quebra dentro da célula, sem corte. Um registro passa inteiro para a
  página seguinte e só é dividido quando é mais alto que uma página;
- a placa tem coluna própria. Na frota, "Veículo" mostra a identificação interna;
  nas movimentações, mostra o tipo e, quando existe, a identificação com o rótulo
  "Ident.";
- acesso encerrado sem hora de saída mostra "Não anotada" no horário de saída;
- os demais dados ausentes aparecem como "Não informado", inclusive a distância. Quando o km de
  entrada é menor que o de saída, a distância aparece como "em revisão";
- sem registros, a planilha mostra uma mensagem no lugar das linhas.

O brasão da República e o nome do IF em forma de logotipo não são usados.

#### Origem do símbolo do IF

`src/backend/ControleAcessoVeiculos.API/Reports/Assets/if-symbol.png` é um recorte
da marca oficial já versionada em `src/frontend/public/brand/ifpe-vertical.png`: 159
por 208 pixels a partir do ponto (102, 0). Forma, cores e transparência são as
originais, sem retoque. O arquivo é embutido na API e nada é buscado fora dela. Na
altura impressa, de 42 pontos, a resolução é de cerca de 350 dpi. Se o campus
fornecer a versão vetorial, ela deve substituir o recorte.

### Documento do condutor

O PDF de movimentações mostra o tipo e o número mascarado do documento, quando
ele foi coletado. Sem documento, mostra "Não informado".

| Caracteres alfanuméricos do número | Exibição                         |
| ---------------------------------- | -------------------------------- |
| 8 ou mais                          | `****` e os quatro últimos       |
| 5 a 7                              | `****` e os dois ou três últimos |
| 1 a 4                              | `****`                           |

A regra nunca mostra mais da metade do número. A máscara tem tamanho fixo e
descarta pontuação, para não informar o comprimento original. O tipo é texto
livre; quando contém algarismos, o PDF mostra "Documento", porque pode ser o
número digitado no campo errado.

`MaskedDocument` faz o mascaramento no servidor, antes da geração do PDF. A
consulta JSON não lê o documento no banco, e a auditoria não o registra. O uso do
documento mascarado depende da homologação institucional (#443).

A renderização usa QuestPDF 2026.9.2 no processo da API. A dependência não faz
chamadas de rede nem recebe dados do relatório; a licença Community foi escolhida
por se tratar de projeto acadêmico e aberto. Qualquer atualização de versão ou
mudança de finalidade exige nova revisão de licença e segurança.

A confirmação local não aceita senha Google nem uma senha local antiga de uma
conta vinculada ao provedor. A confirmação não reutiliza o endpoint de login.

DOCX não compõe o recorte por ser um formato editável. CSV também permanece fora
do escopo inicial; poderá ser avaliado em issue própria se houver necessidade
analítica institucional.
