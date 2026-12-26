# Contrato dos relatórios administrativos

O contrato foi introduzido na #441 e a matriz de perfis foi ampliada na #693.
A API aplica a política `reports:read` para as quatro rotas de relatórios.
A tabela descreve a API. Na interface atual, o botão de exportação é habilitado
para Administrador. O Setor de Transporte usa a tela para consulta.

| Perfil e método            | Consulta  | Exportação PDF                                                                                                       |
| -------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| Administrador Local        | Permitida | Exige a senha local vigente.                                                                                         |
| Setor de Transporte Local  | Permitida | Exige a senha local vigente.                                                                                         |
| Setor de Transporte Google | Permitida | Indisponível até a confirmação federada da [#699](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/699). |
| Porteiro e Vigilante       | Negada    | Negada.                                                                                                              |

## Consultas disponíveis

| Relatório                          | Endpoint                                |
| ---------------------------------- | --------------------------------------- |
| Movimentações gerais de veículos   | `GET /reports/vehicle-movements`        |
| Utilizações da frota institucional | `GET /reports/institutional-fleet`      |
| PDF de movimentações               | `POST /reports/vehicle-movements/pdf`   |
| PDF de utilizações da frota        | `POST /reports/institutional-fleet/pdf` |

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

A resposta informa o período escolhido e o identificador do fuso institucional.
Um período sem dados retorna uma coleção vazia válida. Documento, credencial,
hash, token e demais dados desnecessários não integram o contrato.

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

O servidor:

- aplica novamente autorização e estado da conta, mesmo após o JWT;
- limita o período a 31 dias e o resultado a 1.000 registros;
- resolve autoria e nome do exportador sem aceitar esses valores do navegador;
- gera o arquivo em memória, sem armazenamento permanente;
- devolve `application/pdf`, nome previsível e `Cache-Control: no-store`;
- audita tipo, período, resultado e exportador sem copiar o conteúdo;
- produz um PDF vazio válido quando nenhum registro atende aos filtros.

A renderização usa QuestPDF 2026.9.2 no processo da API. A dependência não faz
chamadas de rede nem recebe dados do relatório; a licença Community foi escolhida
por se tratar de projeto acadêmico e aberto. Qualquer atualização de versão ou
mudança de finalidade exige nova revisão de licença e segurança.

A confirmação local não aceita senha Google nem uma senha local antiga de uma
conta vinculada ao provedor. A confirmação não reutiliza o endpoint de login.

DOCX não compõe o recorte por ser um formato editável. CSV também permanece fora
do escopo inicial; poderá ser avaliado em issue própria se houver necessidade
analítica institucional.
