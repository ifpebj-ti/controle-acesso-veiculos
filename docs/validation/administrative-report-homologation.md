# Homologação dos relatórios administrativos

Rastreabilidade: preparação #631; homologação #443; definição #272; backend #441/PR #454;
frontend #442/PR #462; apresentação #480. O PDF em paisagem pertence à #496.

## Estado e limite desta evidência

A entrega documental da #631 prepara este roteiro. A execução observada,
conferência visual do PDF e aceitação continuam na #443. A matriz abaixo não
foi preenchida por inferência de testes, código ou checks verdes.

Revisão de preparação em 08/11/2026: base main `58670be`, após #627/#568/#629;
contratos e referências conferidos. A hospedagem não muda automaticamente por
merge; sua última referência identificada é frontend 7dd02a6/backend 04d102b,
sujeita à confirmação operacional antes da sessão. As verificações históricas
descritas a seguir conservam a própria data e não são uma execução nova.

Em 29/10/2026, este roteiro foi preparado a partir da `main` em `4567e73`.
Ele descreve o comportamento implementado e os resultados esperados para a
homologação. Não registra aceite institucional nem uma nova execução integrada.

A suíte frontend dessa base foi executada na tarefa #440: 572 testes passaram
em 54 arquivos, incluindo os testes existentes de relatórios. Esses testes usam
respostas simuladas; não comprovam a geração de PDF pela API em execução.
Na preparação deste roteiro, não havia API local nas portas usuais e o Docker
Desktop estava desligado. A validação integrada permanece pendente.

Validações manuais relatadas anteriormente devem conservar seu contexto original.
Antes de aproveitá-las para encerrar esta issue, vincular a evidência ao cenário,
à versão testada, ao dispositivo e às limitações. Não reinterpretar teste em
viewport como tablet físico, emulação como zoom real ou axe como leitor de tela.

## Evidência automatizada de 08/12/2026

Na main `c79cd0c`, passaram 23 testes de API e renderização com PostgreSQL
descartável e dados fictícios. A suíte verifica a matriz de consulta e
exportação, PDF válido, autoria, filtros, negações e confirmação local. A
conta fictícia de Transporte vinculada ao Google foi exercitada na camada de
confirmação. Este resultado não cobre a sessão acompanhada, a revisão visual
do PDF ou a confirmação federada da #699.

## Preparação

1. Identificar o SHA das imagens/versão efetivamente implantada. Uma release
   anterior não contém automaticamente as mudanças atuais da `main`.
2. Usar ambiente isolado com API e banco preparados pelo responsável; esta
   homologação não autoriza mudança de infraestrutura, migrations ou contratos.
3. Usar contas fictícias com os perfis autorizados e negados da matriz.
   Manter o método da conta e conferir as restrições de exportação por perfil.
   Credenciais permanecem no canal privado.
4. Preparar, pelos fluxos reais, movimentações gerais e utilizações da frota em
   mais de uma página, além de um período vazio. Incluir identificação interna
   sem placa quando permitida pelo contrato, sem inventar correspondência.
5. Combinar a sessão com representantes de Administrador e Transporte. Registrar
   participantes pelo perfil, ambiente, navegador, dispositivo e data.
6. Manter senha, cookies e tokens fora das evidências. Não salvar HAR bruto nem
   capturar corpos/cabeçalhos de autenticação. PDFs devem conter somente dados
   fictícios, ficar fora do Git e seguir descarte autorizado após a conferência.
7. Ensaiar bloqueios e limite de tentativas somente no ambiente autorizado.
   Não provocar bloqueio de conta institucional nem desativar controles.

## Cenários e resultados esperados

Cada linha começa **Pendente**. Preencher depois da execução com Aceito, Ajustar,
Rejeitado ou Pendente, referência da evidência e limitação observada.

| Cenário                 | Resultado esperado                                                                                                                                  | Resultado observado |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Acesso do Administrador | A página `/relatorios` apresenta Movimentações gerais e Frota institucional.                                                                        | Pendente            |
| Setor de Transporte     | A consulta está disponível. O botão de PDF fica desabilitado para Transporte. A API aceita a confirmação de conta Local autorizada.                 | Pendente            |
| Transporte Google       | A consulta está disponível. A exportação permanece indisponível por depender de confirmação federada.                                               | Pendente            |
| Porteiro e Vigilante    | Menu, rota direta e API negam consulta e exportação.                                                                                                | Pendente            |
| Dois relatórios         | Os dados conferem com os registros fictícios preparados, com responsáveis de entrada/saída ou saída/retorno vindos do servidor.                     | Pendente            |
| Placa ausente           | A identificação interna aparece como identificação do veículo, nunca rotulada como placa.                                                           | Pendente            |
| Período                 | Intervalo inclusivo de 1 a 31 dias é aceito; data invertida ou 32 dias recebe orientação e preserva os campos.                                      | Pendente            |
| Filtros                 | Pesquisa parcial por placa/condutor; categoria nas movimentações e identificação interna na frota. Limpar filtros restaura os padrões.              | Pendente            |
| Situação                | Somente os valores públicos de cada relatório são enviados e apresentados.                                                                          | Pendente            |
| Paginação               | Trocar a página mantém período e filtros aplicados; quantidade e página conferem com a resposta.                                                    | Pendente            |
| Período vazio           | Estado vazio claro, sem registros, totais ou tendências inventados; a API pode gerar PDF vazio válido.                                              | Pendente            |
| Rede indisponível       | Mensagem compreensível, filtros preservados e nova consulta explícita. Não enviar uma mutação novamente ao recarregar.                              | Pendente            |
| Exportação correta      | Uma confirmação gera exatamente um POST e um PDF válido. Conferir assinatura PDF e abertura em leitor, além de tipo e nome do arquivo.              | Pendente            |
| Senha no formulário     | É exigida a senha vigente da conta Local autorizada em cada tentativa. O campo fica vazio imediatamente após o envio, também em falha.              | Pendente            |
| Senha incorreta         | `403` com `report_export_reauthentication_failed` anuncia falha da confirmação, mantém sessão e filtros e não repete o POST nem faz refresh/logout. | Pendente            |
| Sessão inválida         | `401` orienta nova entrada e não baixa arquivo nem repete a exportação.                                                                             | Pendente            |
| Acesso negado           | `403` sem o código de confirmação apresenta a barreira de acesso correspondente, sem falso sucesso.                                                 | Pendente            |
| Excesso de tentativas   | `429` tem mensagem própria, preserva filtros e não dispara nova exportação automaticamente.                                                         | Pendente            |
| Arquivo incompatível    | JSON/HTML ou resposta sem Blob/PDF não produz download apresentado como sucesso. Usar teste controlado, sem alterar contrato real.                  | Pendente            |
| Falha após envio        | A mensagem não afirma que uma operação incerta falhou definitivamente. Não repetir o POST para produzir evidência.                                  | Pendente            |
| Autoria no PDF          | Conferir período, fuso, horário de geração, identidade do exportador e operadores dos registros; tudo vem da API.                                   | Pendente            |
| Planilha oficial        | Nº, título, órgãos e colunas conferem com a planilha nº 01 (frota) ou nº 02 (geral). Dados do sistema ficam na última coluna.                       | Pendente            |
| Porteiro e assinatura   | A linha sai em branco na primeira página e tem espaço suficiente para assinar à caneta.                                                             | Pendente            |
| Minimização no PDF      | O PDF de movimentações mostra o documento mascarado, com no máximo os quatro últimos caracteres. O número completo e segredos não aparecem.         | Pendente            |
| Teclado e foco          | Ordem previsível, foco visível, diálogo contido, Escape e retorno ao acionador; erro e sucesso percebidos sem rolagem manual ao topo.               | Pendente            |
| Leitor de tela          | Rótulos, cabeçalhos, identificação do tipo de relatório, erros e mensagens de estado são anunciados sem repetição confusa.                          | Pendente            |
| Responsividade e temas  | Conferir 390×844, tablet físico e 1440×1000, conteúdo longo, Claro/Escuro e zoom real de 200%, sem cortes nem overflow horizontal.                  | Pendente            |

Valores públicos de situação:

- movimentações: `Aberto`, `Encerrado`, `Pendente`;
- frota: `EmUso`, `Concluido`, `PendenteRetorno`, `Corrigido`.

O contrato atual usa datas, sem filtro de horas, e permite exportar no máximo
1.000 registros. Não adicionar parâmetros nem reduzir silenciosamente o período.
A exportação exige confirmação local para as contas autorizadas. A confirmação
federada do Transporte Google segue na [#699](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/699).
Os estados da tabela permanecem pendentes até a homologação acompanhada.

## Registro de execução

Para cada sessão, registrar:

- versão/SHA realmente executado, ambiente, data, navegador e dispositivo;
- cenários executados e resultado observado, incluindo os não executados;
- conclusão sem ajuda, com ajuda ou não concluída, dúvidas e interrupções;
- evidência sanitizada, problema encontrado e issue de acompanhamento;
- decisão do representante: Aceito, Ajustar, Rejeitado ou Pendente;
- responsável pela decisão e limites do aceite, sem expor dados desnecessários.

Contagens de requisições podem ser registradas sem copiar payload, senha ou
cabeçalhos. Um teste automatizado que simula `429` deve ser identificado como
simulação, separado de uma resposta observada no ambiente real.

## Atualização separada da Wiki

A sincronização deverá usar a `main` que contém os PRs incorporados e referenciar
esta issue e os commits documentados. Publicar somente fatos implementados;
manter homologação pendente até haver registro observado.

| Página                  | Conteúdo a atualizar/conferir                                                                                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manual de Uso           | Acesso de Administrador e Transporte, dois relatórios, filtros, 31 dias, paginação, vazio e exportação com senha atual.                                                                        |
| Segurança e Privacidade | Senha por tentativa, ausência de armazenamento, autoria, minimização e diferença entre 401, 403 de confirmação e 429.                                                                          |
| Arquitetura             | Separação entre apresentação/feature e geração de PDF no backend, sem novo contrato.                                                                                                           |
| Estratégia de Testes    | Distinguir testes de contrato, interface simulada, execução integrada e aceite institucional.                                                                                                  |
| Regras de Negócio       | Matriz de perfis, limites reais, autoria do servidor e identificação interna separada da placa.                                                                                                |
| Status do Projeto       | Implementações incorporadas; homologação #443 ainda pendente, inclusive do PDF no formato oficial (#496). Retirar referências históricas à descoberta #272 como se ainda faltasse implementar. |

O PDF segue as planilhas oficiais nº 01 e nº 02, com documento mascarado e o
símbolo do IF recortado da marca versionada (#496). A conferência com o setor de
Transporte continua pendente.

## Fontes verificáveis

- [Contrato atual](../development/administrative-report-contract.md).
- [Regras de segurança](../security/authentication.md).
- [Guia seguro](../security/secure-development-guide.md).
- [Página integrada](../../src/frontend/src/pages/ReportsPage.tsx).
- [Feature e serviços](../../src/frontend/src/features/administrative-reports/).
- [Testes da página](../../src/frontend/src/pages/ReportsPage.test.tsx).
- [Testes do serviço](../../src/frontend/src/features/administrative-reports/services/administrativeReportsService.test.ts).
- [Issue #443](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/443).
- [Issue #496](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/496).
