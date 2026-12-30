# Frontend

Frontend do sistema Controle de Acesso de Veículos do IFPE – Campus Belo Jardim.

## Prazo da entrada rápida e aviso de saída

Em Registrar entrada, "Só vai deixar ou buscar alguém?" oferece sem prazo, 5, 10,
15 ou 30 minutos. Mototáxi e "Embarque ou desembarque" sugerem 10 minutos até a
pessoa escolher. O campo é sempre enviado, com `null` para sem prazo. A digitação
de folha de papel não tem esse campo. O contrato está em
[exit-deadline-contract.md](../../docs/development/exit-deadline-contract.md).

Quando o prazo passa, Porteiro e Vigilante veem o aviso no topo de qualquer tela,
com placa, condutor, hora da entrada e há quanto tempo o prazo passou. Ele mostra
três veículos, ou um no celular, com os prazos mais antigos primeiro, e leva aos
demais em Acessos em aberto. Dali é possível registrar a saída, com a confirmação
de sempre, ou dar mais 5, 10 ou 15 minutos. É o único aviso para Mototáxi e
substitui o da #820.

- **Hora:** a comparação usa o cabeçalho `X-Server-Time`, nunca o relógio do
  aparelho. Sem o cabeçalho, ou com valor inválido, nenhum veículo é apontado: a
  lista mostra a hora do prazo e o aviso diz que não foi possível conferir.
- **Consulta:** a lista é relida a cada 30 segundos ou no próximo vencimento, uma
  consulta por vez. Sem resposta em 20 segundos, a consulta falha e é refeita no
  próximo ciclo. A aba oculta não consulta, e a volta a ela consulta na hora. Se a
  sessão precisava ser renovada, a consulta é refeita assim que ela é renovada.
  Enquanto uma saída ou um pedido de mais tempo espera resposta, a releitura fica
  parada. A saída e o pedido de mais tempo desistem em 30 segundos.
- **Sessão:** o aviso para quando a sessão termina, inclusive por 15 minutos sem
  uso. A tela de login informa isso no fim por inatividade.
- **Falha:** consulta sem resposta mostra "Monitoramento indisponível", diferente
  de não haver veículo com prazo vencido.
- **Mais tempo:** depois de qualquer resposta, inclusive recusa ou queda de rede, a
  tela consulta de novo e conta o que encontrou. Ela nunca reenvia sozinha.

Os tempos oferecidos são hipótese a validar com porteiros e vigilantes.

## Dados e hora atuais (Refs #1148)

- **Visão geral:** com a data de hoje, os números são relidos a cada minuto, ao voltar à
  aba, depois de uma saída registrada na tela, quando a sessão é renovada e na virada do
  dia. A data passada escolhida pela pessoa fica parada. Os números continuam na tela
  durante a leitura e em uma falha, que é avisada uma vez. "Última atualização" mostra a
  hora da leitura e, se ela foi de outro dia, também a data. A lista de veículos no
  campus segue as mesmas ocasiões. Se uma resposta com os números de ontem chega depois
  da meia-noite, a tela consulta de novo em 3 segundos, uma vez só.
- **Autorizações de evento:** em Registrar entrada, são relidas ao abrir a seção, depois
  de uma entrada vinculada e depois de um conflito ou de uma gravação sem resposta. A
  lista tem "Atualizar autorizações". Se a autorização escolhida saiu de vigor, a tela
  avisa, uma vez, e mantém a escolha até a pessoa trocar.
- **Uma consulta por vez:** `useAutomaticRefresh` não consulta com a aba oculta nem antes
  da resposta anterior. A leitura automática não é atividade humana e não adia o fim da
  sessão sem uso.
- **Hora:** `services/serverTime.ts` guarda a hora do servidor, lida de `X-Server-Time` e
  de `X-Session-Server-Time`. `currentInstant` serve ao tempo no campus, à hora da saída
  esquecida, à validade das sugestões e aos períodos do dia. Antes da primeira resposta,
  vale o relógio do aparelho. Os prazos da sessão têm controle próprio.
- **Limite da hora:** cada resposta corrige a hora conhecida, e o tempo que o pedido levou
  evita que uma resposta lenta a atrase. Se o relógio do aparelho é adiantado com a tela
  aberta, isso se confunde com um tablet que dormiu, e a hora fica adiantada até a próxima
  resposta. O aviso de prazo e a lista de contas usam `useServerNow`, que ignora esse
  acerto, mas pode parar enquanto o tablet dorme. Na volta à aba, só o aviso de prazo do
  Porteiro e do Vigilante consulta de novo.
- **Consulta que falhou:** a busca da entrada, os pedidos de quilometragem e a lista de
  quem anotou no papel têm "Tentar de novo". Os campos continuam livres para digitar.

## Tela que não abre (Refs #1147)

Quando o arquivo de uma tela não carrega, ou a tela falha ao ser desenhada, o lugar
dela mostra "Não foi possível mostrar esta tela" e o botão "Recarregar a página". O
menu e o aviso de prazo continuam. Se a falha é fora do menu, a mesma mensagem ocupa a
página inteira. Só a pessoa recarrega: o sistema nunca faz isso sozinho.

As respostas de login, contas, condutores e correções descartam um campo que esta
versão não conhece. Campos obrigatórios, perfis e situações continuam conferidos.

## Gravação sem resposta (Refs #1135 e #1137)

Em toda gravação, a falta de resposta, um erro 5xx ou uma resposta ilegível deixam
o resultado desconhecido. A tela nunca reenvia sozinha. Quando uma consulta pode
responder, ela consulta de novo e conta o que encontrou. Enquanto confere, os
botões da operação continuam bloqueados.

`src/services/api.ts` faz cada pedido de gravação desistir em 30 segundos, o que
também deixa o resultado desconhecido: o servidor ainda pode concluí-lo. Esperar a
renovação da sessão antes do pedido não entra nessa conta. Uma consulta desiste em
20 segundos e termina em erro, com nova tentativa. Um limite próprio, no pedido, vale
mais que o central. As exceções são:

- **PDF do relatório:** 5 minutos. O servidor monta o arquivo inteiro antes de
  responder, e um período longo pode levar mais de 30 segundos sem haver falha. O
  pedido não altera acessos, mas grava a auditoria da exportação e, na conta Google,
  consome a confirmação: repetir exige confirmar de novo. Se o pedido nem foi feito,
  porque a sessão não pôde ser renovada, a confirmação não foi usada.
- **Saída da conta:** 4 segundos. A sessão já terminou neste aparelho.
- **Renovação da sessão:** 10 segundos em cada pedido. Veja "Sessão e segurança".

Depois da consulta:

- **Entrada:** se não está em aberto, a tela consulta também o Histórico da placa,
  porque a saída pode já ter sido registrada. Ela mostra a data da última entrada
  com o mesmo condutor, e a pessoa decide.
- **Já registrado:** o formulário fecha. A mensagem não diz quem registrou, porque
  a consulta não prova isso.
- **Ainda em aberto, ou saída da frota ausente:** o formulário fica preenchido e a
  pessoa decide se tenta de novo.
- **Consulta sem resposta:** a tela diz que não conseguiu conferir e mantém o que
  foi digitado. A consulta desiste em 20 segundos. A que lê várias páginas também para
  aí, ou quando a sessão muda, e não pede a próxima.
- **Evento novo, motorista da frota e pré-cadastro:** o pedido leva a chave
  `requestKey`. A tela conta o que a consulta encontrou e diz que tentar de novo não
  grava duas vezes. Veja "Chave de repetição nos cadastros".
- **Contas:** a credencial temporária aparece uma única vez, na resposta. Se ela se
  perde, a tela localiza a conta pelo e-mail e orienta a usar "Redefinir
  credencial". Isso só vale se nome, perfil e hora de criação no servidor confirmam
  que é a conta nova; senão, ela diz apenas que o e-mail já tem conta. Na
  redefinição, compara a validade para dizer se a anterior ainda vale.
- **Reativação de motorista:** não tem chave. A tela confere a lista de ativos e a
  pessoa decide.
- **Papel, correção do histórico e quilometragem:** o pedido guarda a chave
  `requestKey`. A pessoa confere ou tenta de novo com a mesma chave, e o servidor
  não grava duas vezes.
- **Troca de senha:** nenhuma consulta responde. A tela orienta a entrar com a nova
  senha e, se ela não funcionar, com a atual.

Entrada, veículo, vínculo de outro veículo, reativações e conta não têm chave no
servidor. A consulta compara o conteúdo e não prova quem gravou. Uma gravação que o
servidor conclua depois da consulta ainda pode aparecer mais tarde.

### Chave de repetição nos cadastros (Refs #1160)

`src/services/requestKey.ts` cria a chave de evento, motorista da frota e pré-cadastro.
Ela fica só na memória da tela: não vai para o armazenamento do navegador, a URL nem o
log, e se perde ao sair da tela ou recarregar a página.

- **Sem resposta:** o formulário aberto mantém a chave até o resultado ser conhecido,
  **mesmo que a pessoa mude um campo**. Se o primeiro envio foi gravado, o servidor
  recusa o segundo, e a tela diz que os dados de antes foram salvos. Uma chave nova
  gravaria os dois.
- **Recusa:** se nenhum envio anterior ficou sem resposta, o próximo leva outra chave,
  inclusive o que confirma que é outra pessoa. Se havia dúvida, a recusa não a encerra
  e a chave continua a mesma.
- **Sucesso, ou evento encontrado na consulta:** a chave é esquecida. O mesmo evento
  digitado de novo é outro. Em motorista e pré-cadastro, a lista não prova quem foi
  gravado, então só a resposta do servidor encerra a dúvida.
- **Confirmação já dada:** ao repetir o mesmo conteúdo sem resposta, a confirmação vai
  junto e a tela não pergunta de novo.
- **Formulário novo:** só um conteúdo idêntico encontra a chave do envio sem resposta.
  Qualquer diferença, até uma letra, leva outra chave. Com dois envios sem resposta, editar
  um até ficar igual ao outro pode gravar os dois.
- **Motorista sem documento:** um homônimo real enviado logo depois de um envio sem
  resposta, com o mesmo nome, recebe o cadastro do primeiro. O documento distingue os dois.
- **Registro já alterado, cancelado ou desativado:** a tela não anuncia sucesso. Diz o
  que aconteceu e o próximo passo. A chave do motorista desativado continua ligada
  àquele conteúdo, porque uma nova desfaria a desativação.

"Não haverá duas" e "nada será gravado duas vezes" valem no formulário aberto ou para
um conteúdo idêntico. Depois de recarregar a página ou mudar algo em outro formulário,
a proteção é a consulta e a conferência da pessoa.

No pré-cadastro, os campos ficam bloqueados enquanto há dúvida, e **Tentar de novo**
repete o mesmo pedido. O vínculo de outro veículo e a desativação não têm chave e
continuam só com a consulta.

O 409 da saída geral, da saída esquecida e do retorno da frota também atualiza a
lista. A regra que separa recusa de resultado desconhecido está em
`src/services/writeOutcome.ts`.

## Guia rápido na Visão geral

O guia da #819 apresenta tarefas por perfil com os nomes e destinos do menu
existente. Abre sob demanda na própria página, seguindo o padrão de
[conteúdo expansível da WAI](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)
e a orientação do [GOV.UK Design System](https://design-system.service.gov.uk/components/details/)
para ajuda que aparece quando a pessoa precisa. Consulte também o
[Manual de Uso](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Manual-de-Uso)
para orientações completas.

O navegador guarda somente a preferência visual de abertura por perfil.
Em um dispositivo compartilhado, o destaque inicial pode já ter sido visto
por outra pessoa do mesmo perfil. O guia permanece disponível.

## Versão da aplicação (Refs #782)

Na área autenticada, a versão aparece após a navegação lateral em desktop e
abaixo da barra superior em telas menores. As telas sem a navegação padrão
exibem a versão no rodapé. O rótulo usa `VITE_APP_VERSION`, incorporada ao
JavaScript durante o build. O valor deve identificar o artefato que está sendo construído,
incluindo o sufixo de pré-release quando aplicável. Não representa automaticamente
a última release do GitHub nem a versão da API.

Sem esse metadado, com valor inválido ou com o placeholder `0.0.0`, aparece
“Versão não informada”. Nenhuma consulta de rede, storage ou inferência pela
sessão é utilizada. A informação é pública: nunca fornecer segredos nessa variável.

Exemplo exclusivamente fictício de build local em PowerShell:

```powershell
$env:VITE_APP_VERSION = "0.0.1-qa.782"
npm run build
Remove-Item Env:VITE_APP_VERSION
```

O processo de imagens atual ainda não fornece esse valor ao build frontend.
A alimentação pela release exige coordenação separada com José; este recorte não
altera Docker, workflows ou infraestrutura. Alterar a variável no servidor depois
de construir os arquivos estáticos não modifica o rodapé: é necessário novo build.
Validação local não comprova a versão hospedada ou uma implantação.

## Fundação visual

O retorno de callback com erro (Refs #786) direciona o foco após a mensagem estar
montada. A descoberta de provedores não reposiciona o foco na ação inicial depois
desse erro. Se a pessoa já iniciou a digitação no formulário administrativo, a
mensagem continua anunciada por `role="alert"`, preservando o campo em foco. O
ajuste não altera sessão, contrato, autorização ou navegação do provedor.

A proposta de composição da Issue #768 agrupa orientação, Google e acesso
administrativo por espaçamentos definidos, sem distribuir os vazios conforme a
altura da janela. Mantém o contorno aprovado do botão, uma divisão para o acesso
administrativo, a identidade IFPE e as duas visualizações de entrada. Não altera
autenticação, contratos, textos, estados ou foco. Aceite visual e ensaios físicos
desta proposta devem ser registrados com fonte e autoria; não são inferidos de
testes antigos do login.

O frontend possui um contrato de tokens semânticos para estrutura, texto,
ações, foco e estados. Os temas Claro, Escuro e Automático usam o mesmo contrato e
preservam a hierarquia visual aprovada nas telas.
A matriz de contraste, as combinações permitidas e o inventário de migração
estão em [`docs/development/frontend-design-tokens.md`](../../docs/development/frontend-design-tokens.md).

Os aliases visuais anteriores permanecem temporariamente para compatibilidade,
mas superfícies e ações migradas consomem tokens que respondem aos três modos.
A preferência não sensível é limitada a `light`, `dark` ou `system` e usa a
chave versionada `ifpe.vehicle-access.appearance.v1` no `localStorage`. Nenhum
token, e-mail, perfil, credencial ou outro dado da sessão é incluído nesse
registro.

Um script externo de mesma origem é carregado no `<head>` antes do módulo React
para aplicar a preferência antes da primeira pintura, sem exigir `unsafe-inline`
na CSP. Preferência ausente, corrompida ou armazenamento indisponível usa
`Automático` com fallback claro seguro; quando `Automático` está ativo, mudanças em
`prefers-color-scheme` são acompanhadas sem substituir a escolha persistida.

O primeiro incremento migra seletores, cabeçalhos, estados, badges e confirmação
para tokens semânticos, com bases reutilizáveis de botão, campo e cartão.
A auditoria, as decisões, o mapa de navegação, as comparações visuais e as
limitações de validação estão em [`docs/modernization.md`](docs/modernization.md).
Login, autenticação, contratos e permissões não são alterados por esse incremento.

O segundo incremento migra as superfícies de autenticação, troca de senha,
restauração de sessão, acesso negado, página não encontrada e layout autenticado
para os mesmos tokens e primitivas. A sidebar e o cabeçalho móvel usam superfícies
neutras e mantêm a navegação definida por perfil em `routeMetadata.ts`; o verde
institucional fica reservado principalmente às ações. Lógica de sessão, cookies,
API, capacidades e armazenamento permanecem inalterados. A ativação de temas e a
migração das páginas operacionais e administrativas continuam nas etapas seguintes.

## Identidade DAT e estrutura das telas

A Issue #1069 adotou o nome DAT no menu, no login e no título da aba e reorganizou
as telas. O menu lateral é verde nos dois temas, pode ser recolhido e reúne tema,
tela cheia, conta e saída. No celular, uma barra inferior leva às quatro
tarefas principais do perfil; no tablet, elas ficam na barra do topo. O menu completo
continua no topo. As rotas e
permissões continuam definidas em `routeMetadata.ts`.

No formulário de entrada, a placa é digitada sobre o desenho de uma placa real, e o
objetivo e o tipo do veículo ficam à vista, com um toque por escolha (`ChoiceGroup`).
Tocar de novo no tipo escolhido o deixa sem informação. Depois do registro, uma
cancela sobe no aviso de sucesso; ela só ilustra a mensagem e não atrasa a próxima
entrada.

O menu, os cabeçalhos e a visão do pátio têm estilos próprios em `src/styles`. Esta seção
substitui a descrição de superfícies neutras do menu nos incrementos acima. O
significado institucional da sigla segue pendente na Issue #453.

## Responsividade operacional móvel

Os ajustes móveis das telas operacionais e seus limites de validação estão em
[`docs/mobile-operational-layout.md`](docs/mobile-operational-layout.md) (Issue #762).
O recorte preserva os controles nativos e os fluxos existentes; não inclui o login.

## Tela cheia opcional (candidato #620)

A melhoria #622 acrescenta um convite não bloqueante na Visão geral, depois da
autenticação. “Agora não” informa, no próprio local, que o controle permanece no
menu. O convite não abre o menu, não ativa tela cheia
automaticamente e não é exibido nos formulários operacionais. Os critérios de
validação e o ciclo de vida da marca não sensível por aba estão em
[`docs/fullscreen.md`](docs/fullscreen.md#convite-opcional--issue-622).
A orientação após a dispensa é temporária: desaparece após 12 segundos, com pausa
por mouse/foco no aviso ou aba em segundo plano. O controle permanece no menu.
O ícone fica sempre visível: no menu lateral, no computador, e na barra superior, em
telas menores. Páginas sem menu, como a troca de senha, usam um ícone flutuante. Diálogos e mensagens flutuantes têm prioridade sobre ele.

A área autenticada oferece, quando suportado, “Entrar em tela cheia” junto aos
ajustes de aparência. O modo usa a API nativa e só inicia por ação explícita;
Escape/saída do navegador continuam disponíveis. Alvo, foco, portais, fallback,
limites de zoom móvel e roteiro de validação estão em
[`docs/fullscreen.md`](docs/fullscreen.md). Não é modo quiosque nem requisito
para usar o sistema; a implementação candidata não implica implantação ou
homologação em tablet físico.

## Estado atual

A #689 integra o contrato de condutores vinculados incorporado na main `8b61ccd`: nomes, vínculo, nascimento confirmado e veículo. A rota `/condutores-vinculados` é mantida pelo Transporte e consultada pelo Administrador, sem criação de conta. A busca existente da entrada usa sugestões com fonte e expiração. A integração ainda depende de candidato identificado e critérios pendentes; consulte [`docs/person-preregistration.md`](docs/person-preregistration.md).

A reativação segura #669 está montada na página de contas com o contrato
Local/Google do #530 incorporado. A API #668 também foi incorporada; as
evidências de validação autenticada continuam vinculadas à composição testada.
Contrato, tratamento de
resultado incerto e critérios pendentes estão em
[`docs/account-reactivation.md`](docs/account-reactivation.md).

O candidato da #688 acrescenta Aluno, Terceirizado e Federal às nove categorias
anteriores. A main `8b61ccd` já incorpora o suporte backend #696; isso não
comprova a implantação. Federal aparece como Servidor federal, mantendo a chave
canônica. Detalhes e limites de integração estão em
[`docs/access-categories.md`](docs/access-categories.md).

O histórico oferece as doze opções na mesma faixa horizontal,
com rolagem por toque, controles laterais e navegação por Tab, setas, Home e End.
O seletor dos filtros permanece disponível. Os contadores vêm exclusivamente
do total validado da consulta de histórico; falhas mostram indisponibilidade,
sem inventar zero. O contrato atual exige uma leitura de contagem por categoria
(doze neste candidato), em lotes
de até três, além da consulta de resultados. Trocar somente a categoria ou a
página pelos atalhos reaproveita os totais. “Aplicar filtros”, nova tentativa e
aprovação confirmada atualizam as contagens, mesmo sem mudar o período, a placa,
o condutor ou a situação. Isso não cria um endpoint agregado nem mede
desempenho em produção.

A aplicação de produção não inclui provedor de demonstração nem registros
fictícios embutidos. As telas integradas exibem somente respostas validadas da
API. Em testes automatizados, fixtures e respostas simuladas permanecem nos
arquivos de teste. Para homologação isolada, os dados fictícios são preparados
explicitamente pelos contratos reais, conforme
[`infrastructure/demo/README.md`](../../infrastructure/demo/README.md).
Esses dados de homologação não representam registros institucionais nem
homologação para produção. Exemplos e placeholders dos campos são instruções
de preenchimento, não registros de negócio.

A versão atual consulta `GET /auth/providers` sem usar uma variável de build
como fonte de verdade. Com `googleEnabled: false`, “Continuar com Google”
permanece visível, desabilitado e acompanhado da mensagem de indisponibilidade;
isso não habilita autenticação nem depende de haver contas autorizadas.
Ao voltar pelo histórico com a página preservada pelo navegador (BFCache),
o estado transitório de saída para o Google é encerrado e os provedores são
consultados novamente. O sistema aguarda nova ação explícita; foco ou troca de
aba não liberam outra tentativa durante a navegação. O retorno sem cache usa
uma nova página com o estado inicial. Nenhum timer ou armazenamento de token
é usado para destravar o botão, e a restauração do callback continua separada.
O botão usa o “G” colorido oficial, servido localmente em
`public/brand/google-g.png`, com proporção preservada, fundo branco próprio e
imagem decorativa; o texto continua como nome acessível. Fonte do arquivo:
[Google Identity](https://developers.google.com/static/identity/images/g-logo.png).
As [orientações de marca](https://developers.google.com/identity/branding-guidelines)
foram consultadas para o ícone; nenhum SDK ou recurso remoto é carregado no login.
Quando a API habilita o Google, a ação principal navega
completamente para `/auth/google/start`; Porteiro, Vigilante e Setor de
Transporte concluem o fluxo no backend. O formulário de e-mail e senha permanece
fechado até a ação explícita “Entrar com usuário e senha”, indicada como
“Acesso administrativo”, e é exclusivo do perfil Administrador. Essa ação
substitui a visualização Google pelo formulário de e-mail e senha, sem nova
rota, e posiciona o foco no e-mail. “Voltar” desmonta o formulário, apaga a senha
e devolve o foco à ação que o abriu. Contas Google podem ser pessoais ou
institucionais, desde que estejam ativas e previamente autorizadas pelo
Administrador; identidade Google não concede acesso nem perfil.
No logout explícito, a navegação de entrada é substituída sem intenção de retorno: quem
entra em seguida começa pela Visão geral. Isso vale também para as outras abas abertas.
Uma sessão que termina sozinha guarda a tela. O botão Voltar do navegador ainda pode
levar ao caminho da tela anterior, sem dado pessoal: é um limite conhecido.
Login local, restauração e callback Google conferem o destino pela matriz de
rotas e pelo perfil recebido da API: páginas incompatíveis, desconhecidas ou
externas levam à Visão geral. A troca obrigatória de senha tem prioridade.
Na branch da #715, sem essa exigência da API, uma intenção antiga de retornar
a /conta/senha é descartada no novo login em favor da Visão geral. O Administrador
continua podendo abrir Alterar senha explicitamente pelo menu. O ajuste é um
candidato; não comprova implantação na URL pública.
Isso não persiste uma última página por pessoa nem substitui a autorização
do servidor.
O fluxo geral de veículos também consome a API para registrar
entrada, listar acessos em aberto, registrar saída e consultar o histórico. O
catálogo de frota também lista, cria, edita, desativa e reativa veículos institucionais;
o catálogo de motoristas lista, autoriza, desativa e reativa autorizações pela API. A
área de eventos também consulta, cria, edita e cancela autorizações antecipadas.
A área de utilizações institucionais registra saídas e retornos e consulta usos
abertos e histórico conforme o perfil autenticado.
A visão geral consulta o resumo operacional diário agregado da API. A área de
administração consulta, cria, desativa e reativa contas pela API, mostra o
estado mínimo das credenciais temporárias e permite ao Administrador redefinir
a credencial de outra conta ativa. Credenciais emitidas pelo servidor aparecem
uma única vez em memória, com cópia explícita e sem persistência no navegador.
Na branch da #703, a Trilha de auditoria possui uma única entrada no menu lateral,
na rota `/auditoria`, para Administrador e Transporte. Usuários e permissões
permanece dedicado às contas, sem aba de auditoria ou consulta a seus eventos.
Esse recorte do candidato não significa implantação na URL pública.

Cada linha da trilha diz o que aconteceu, com qual veículo ou pessoa, quem fez e
quando. A frase vem da tabela de `audit-trail/model/auditEvents.ts`, que compara a
entidade, a ação e os estados estruturados de `GET /audits`. O texto livre não é
interpretado. Uma ação de login só aparece como entrada concluída quando o estado
contém esse resultado, e um bloqueio é apresentado como algo que aconteceu com a
conta. Evento desconhecido continua visível com texto neutro.

`auditInventory.ts` lista o que os stores do backend gravam. O teste falha quando um
item não tem frase, quando um campo gravado não tem nome em português e quando um
store passa a usar outro número de ações de auditoria.

O nome e o perfil são os atuais da conta que agiu. Os números, a entidade, a descrição
original e os valores antes e depois ficam em “Detalhes”. Campo desconhecido
aparece com o nome e o valor originais, sempre como texto. O período consultado em
um relatório não é mostrado. As entradas no sistema não são escondidas: o filtro
“Ação” separa cada tipo de evento. Refs #638 e #1106.

Fluxo sugerido para validação local:

1. iniciar a API e acessar `/login`; com Google desabilitado, confirmar que a
   ação Google está visível e desabilitada e escolher explicitamente “Entrar com
   usuário e senha” para usar uma conta local fictícia do perfil Administrador;
2. em um ambiente HTTPS com OAuth configurado, confirmar que “Continuar com
   Google” faz uma navegação completa e que e-mail e perfil exibidos depois do
   retorno vieram exclusivamente da sessão local restaurada pela API;
3. como Porteiro ou Vigilante, registrar entradas consecutivas em
   `/acessos/novo` e confirmar que a ação de continuidade reinicia o formulário
   com foco na placa; conferir também a associação opcional com uma autorização
   de evento vigente, sem impedir uma entrada comum quando a consulta falhar;
4. localizar o veículo em `/acessos/abertos` e registrar a saída;
5. como Transporte, manter as autorizações de eventos e os catálogos ativos da
   frota e de motoristas;
6. como Administrador, filtrar o histórico sem nenhuma ação sobre ele, gerenciar contas fictícias e consultar a trilha de auditoria em
   `/administracao`.

O retorno Google contém somente `status=success` ou `status=denied`. O frontend
remove esse parâmetro depois de consumi-lo. Em `success`, obtém um token CSRF e
restaura a sessão local pelo endpoint de renovação já existente; em `denied` ou
quando não existe sessão válida, apresenta uma mensagem genérica. O navegador
não recebe, interpreta nem armazena token Google, authorization code, segredo
ou perfil. A única persistência relacionada à autenticação continua sendo o
metadado temporal não sensível usado para coordenar a inatividade; access token
fica somente em memória e o refresh token permanece em cookie `HttpOnly`.

Falha ao consultar os provedores não habilita o Google nem abre automaticamente
o formulário administrativo. O usuário pode repetir a descoberta ou escolher
explicitamente o acesso administrativo, mas a API continua sendo a autoridade
para aceitar o método da conta e para definir o perfil. A validação completa do
Google permanece dependente de HTTPS, domínio e cliente OAuth reais.

Porteiro e Vigilante possuem a mesma navegação operacional. O Setor de Transporte
mantém os catálogos da frota, os eventos e as decisões sobre correções. O
Administrador trabalha na TI: gerencia contas e perfis e consulta o que o Setor de
Transporte vê (listas, histórico, desativados, filas, auditoria e relatórios), sem
nenhuma ação sobre a operação. As telas que só registram (`/acessos/novo` e
`/contingencia/transcricoes/nova`) mostram acesso negado para ele. Refs #1104.

A navegação apresenta `Operações` e `Consultas de apoio` para Porteiro e
Vigilante; `Supervisão` e `Gestão` para o Setor de Transporte; e `Gestão técnica`,
`Supervisão` e `Consultas de apoio` para o Administrador, com as contas primeiro. A matriz visual,
as rotas permitidas e as capacidades de cada página possuem uma fonte
centralizada em `src/routes/routeMetadata.ts`. Ver e agir são capacidades
separadas, conferidas em teste contra a matriz do servidor. Um item oculto não representa
negação de autorização: o frontend ainda protege o acesso direto conforme o
perfil autenticado, e o backend permanece como autoridade final em cada
requisição. Os nomes e agrupamentos são hipóteses reversíveis do MVP; sua
encontrabilidade e aceitação institucional continuam na Issue #162.

O formulário integrado segue o fluxo geral documentado: nome do condutor,
placa, objetivo e categoria são obrigatórios; tipo do veículo e observação são
opcionais. Categoria e objetivo permanecem distintos. Documento não é exigido
por decisão apenas visual, e horário, autorização e duplicidade continuam sob
responsabilidade da API.

Para reduzir digitação na portaria, o formulário apresenta objetivos rápidos e
tipos de veículo predefinidos, mantendo “Outro” com texto livre. O valor final é
enviado nos mesmos campos `objective` e `vehicleType` do contrato atual. As
opções de objetivo são hipóteses do MVP e ainda dependem da observação e
homologação institucional da Issue #162; elas não estabelecem regras entre
categoria, objetivo ou tipo de veículo.

Uma busca opcional por placa ou nome permite recuperar pares recorrentes de
veículo e condutor pelo endpoint `GET /access-records/entry-suggestions`. A
consulta começa com três caracteres, não persiste pesquisas nem resultados e
mantém o preenchimento manual disponível em falhas ou resultados vazios. Quando
um candidato é escolhido, `vehicleId` e `personId` são enviados juntos; qualquer
edição manual da placa ou do condutor remove esse vínculo antes do envio. A
seleção reduz digitação, mas não autoriza a entrada: o backend revalida o par e
usa os dados canônicos. A utilidade e a linguagem desse atalho ainda dependem da
homologação institucional da Issue #162. Iniciar outra pesquisa mantém o
candidato atual até que outro resultado seja escolhido. "Limpar seleção"
apaga placa, condutor e tipo derivados, preservando categoria, objetivo, evento
e observação.

A tela pode ser usada só com o teclado. O cursor começa na busca e volta a ela
depois de cada registro. Enter escolhe o único resultado ou destaca o primeiro
de vários. Sem resultado, Enter leva a placa ou o nome digitado ao campo vazio
correspondente, sem substituir campos preenchidos. Enter em um objetivo já
marcado registra a entrada, desde que o condutor esteja confirmado quando houver
seleção. Tecla mantida pressionada não avança etapas. Esse atalho ainda precisa
ser validado com porteiros.

A lista de acessos em aberto usa linhas compactas no desktop e cartões compactos
no mobile. O tempo transcorrido é somente informativo e permanece separado do
horário da última resposta bem-sucedida da API. A atualização da lista é manual;
não há polling ou classificação de atraso. O volume real representativo de pico
e a aceitação institucional desse formato permanecem para a Issue #162.

Porteiro, Vigilante e Setor de Transporte podem regularizar excepcionalmente uma saída
que não foi registrada no momento real. Essa ação permanece secundária à saída
normal e exige motivo e observação. O horário observado é opcional e só deve ser
informado quando existir fonte confiável; quando estiver vazio, o frontend envia
`observedExitAtUtc: null` e não cria estimativas. O histórico chama a saída
normal de "Já saiu" e a excepcional de "Já saiu e ninguém registrou", na lista e nos
detalhes. O filtro "Já saiu" traz as duas. A excepcional mostra o horário observado
ou desconhecido e o momento posterior da regularização. O Administrador somente consulta, e a
visibilidade da interface não substitui a autorização da API.

Quando necessário, o operador pode abrir a seção opcional de eventos, consultar
as autorizações ativas e vigentes e escolher explicitamente uma delas. A interface
mostra período, área, contato do organizador e vagas livres agora, com o motivo
de cada regra sem vaga, mas não pré-seleciona um evento nem decide se a placa, o
tipo, a janela ou a cota permitem a entrada. Essa validação permanece transacional no backend. Falha ao consultar eventos não
bloqueia o fluxo geral; conflitos retornados ao registrar preservam o formulário
para conferência. O histórico identifica pelo nome somente os acessos que foram
associados a uma autorização.

No histórico geral, Porteiro, Vigilante e Setor de Transporte podem solicitar uma correção de objetivo,
categoria e observação, com original canônico, proposta e justificativa. O pedido
pendente não modifica o acesso nem bloqueia a saída normal. Uma pessoa do
Transporte distinta do solicitante decide com justificativa; o solicitante pode
cancelar o próprio pedido pendente. Placa, condutor, horários, situação, autoria
original e eventual associação com evento permanecem imutáveis neste fluxo.
Após aprovação confirmada, a interface reconsulta o histórico e as contagens das
categorias com os filtros efetivamente aplicados. A página atual é preservada
enquanto continuar válida; caso deixe de existir, a última página válida é
carregada. Não há fallback para o PUT direto bloqueado pelo backend candidato.
A autorização efetiva permanece sob responsabilidade do servidor, inclusive as
demais operações de Transporte previstas na matriz vigente.

Após uma resposta bem-sucedida, o operador pode continuar na mesma tela para
registrar o próximo veículo ou abrir a lista de acessos. A continuidade limpa os
dados concluídos, anuncia o sucesso e restaura o foco na placa; falhas preservam
os valores para correção. Esse atalho é uma hipótese de UX para atendimento em
horário de pico e ainda depende da homologação da Issue #162.

Saída, retorno, quilometragem e motorista de veículos institucionais pertencem ao
fluxo próprio da frota. Previsão de permanência, alertas baseados em prazo e
descarte por período não são apresentados enquanto seus contratos e políticas
institucionais permanecerem pendentes.

O catálogo integrado usa `GET`, `POST`, `PUT` e `DELETE` em
`/institutional-vehicles`. Porteiro, Vigilante e Administrador apenas consultam;
somente o Setor de Transporte pode criar, editar, desativar e reativar. A lista
principal contém somente veículos ativos. **Ver desativados** consulta
`GET /institutional-vehicles/inactive` e reativa por
`POST /institutional-vehicles/{id}/reactivation`; o Administrador vê a lista sem
reativar, e a portaria não vê essa opção. A desativação preserva viagens e histórico no servidor.

Ao cadastrar uma placa já conhecida pela portaria, a tela explica que o veículo
passa a ser da frota, mantém o histórico e não volta atrás pelo sistema. Só depois
da confirmação o cadastro é reenviado com `confirmFleetTransfer: true`. Uma recusa
em `errors.vehicle` aparece no formulário e oferece o próximo passo: a lista de
desativados já filtrada, o acesso aberto ou os pré-cadastros. O próximo passo é
escolhido pelo texto do servidor; um texto desconhecido aparece sem atalho.

Antes de desativar um veículo ou motorista, a tela consulta as viagens abertas e
avisa se houver uma. O retorno continua possível. Se a consulta falhar, o aviso diz
que não foi possível conferir, e a desativação segue permitida. Refs #1078.

Na edição, um HTTP 409 com orientação pública em `errors.vehicle` mostra esse
texto no feedback acessível do formulário. Os campos permanecem preenchidos e
não há reenvio automático. Sem orientação válida, a mensagem genérica é mantida;
os demais códigos de erro conservam seu tratamento. A interface não tenta prever
ou liberar a edição da identidade: o servidor decide o conflito, e uma atualização
descritiva posterior exige nova ação explícita. Refs #665.

O catálogo de motoristas usa `GET`, `POST` e `DELETE` em
`/institutional-drivers`. Os quatro perfis autenticados consultam os motoristas
ativos; somente o Setor de Transporte autoriza, desativa ou
reativa, e o Administrador também vê os desativados. Nome é obrigatório. Tipo e número do documento são opcionais, mas devem
ser enviados juntos; esses dados não retornam no catálogo nem são mantidos pela
interface. O backend não oferece edição de autorizações.

**Ver desativados** consulta `GET /institutional-drivers/inactive` e reativa por
`POST /institutional-drivers/{id}/reactivation`, com o identificador da
autorização. Se houver um motorista ativo com o mesmo nome, a tela mostra o texto
do servidor e só reenvia com `confirmPossibleDuplicate: true` depois da
confirmação. A regra é uma proposta da equipe, ainda sem confirmação do Transporte
(#162). Refs #1098.

Um nome igual ao de outro motorista devolve 409 em `errors.possibleDuplicate`. A
tela mostra o texto do servidor, sugere informar o documento ou um nome que
diferencie as pessoas e só reenvia com `confirmPossibleDuplicate: true` depois da
confirmação. O documento digitado não aparece no aviso. Refs #1077. Se o motorista
de mesmo nome estiver desativado, o formulário oferece a lista de desativados já
filtrada pelo nome ou a autorização de outra pessoa. O próximo passo é escolhido
pelo texto do servidor. Refs #1098.

O Setor de Transporte corrige o tipo gravado de um veículo fora da frota por
`PUT /vehicles/{vehicleId}/type`, em **Corrigir tipo**, nos detalhes do histórico e
em Condutores vinculados. O formulário pede o tipo e o motivo, avisa que acessos
anteriores e relatórios também mudam e pede para não escrever dados pessoais. O
histórico não informa se o veículo é da frota; nesse caso a recusa do servidor
aparece com o atalho para o cadastro da frota. Toda falha preserva os valores.
Se o tipo mudou ou o resultado é incerto, **Conferir tipo gravado** apenas consulta
e mostra a comparação; o reenvio é sempre uma ação da pessoa. Refs #1079.

Na conferência de uma folha, o tipo escrito no papel e o do cadastro aparecem lado a
lado quando diferem. O Transporte recebe o caminho até **Corrigir tipo**. Conferir a
linha não muda o cadastro. Refs #1102.

Autorizações de eventos usam `GET`, `POST`, `PUT` e `DELETE` em
`/event-authorizations`. Os quatro perfis autenticados consultam; somente o
Setor de Transporte cria, edita e cancela. A visibilidade das ações na interface reduz
ações enganosas, mas não substitui a política de autorização aplicada pela API.
A criação e a edição registram e-mail e telefone do organizador, com pelo menos
um obrigatório, e uma opção fechada de estacionamento: A definir, Interno ou
Externo. Porteiro e Vigilante consultam essas informações para orientar o atendimento; o local de
estacionamento não libera a entrada automaticamente, que continua exigindo
conferência e registro individual.
A interface mostra os veículos no campus agora, as vagas livres e o total de
entradas, com os retornos (#1080). A saída libera a vaga. Uma placa representa
exatamente um veículo; tipo e quantidade representam de 1 a 1000 veículos.
Veículo com entrada fica bloqueado na edição, exceto a quantidade por tipo
(#1081). Toda edição envia `expectedVersionUtc` com o texto exato de
`updatedAtUtc ?? createdAtUtc`. Se outra pessoa salvou antes, o que foi digitado
permanece até o operador pedir a versão atual.
Cancelamento é lógico, exige confirmação e não é descrito como exclusão do
histórico.

Na consulta de eventos, Todos envia `status=all` sem `active`; Ativos e
Cancelados enviam `active=true` ou `active=false`, sem `status`. Nome, período,
totais e paginação continuam vindo da consulta do servidor, sem concatenar páginas
no navegador. A seleção de evento na entrada continua consultando somente ativos.
O contrato e as rejeições de combinações ambíguas estão em
[`event-authorization-query.md`](../../docs/development/event-authorization-query.md).
A integração #743 exige API compatível; sua presença na main não comprova que
o site hospedado já oferece esse contrato.

Os períodos são preenchidos com controles nativos de data e hora e possuem uma
instrução textual associada. Essa escolha evita introduzir um calendário
customizado sem suporte de teclado comprovado e segue as recomendações de
descrição de formato do
[W3C APG](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/)
e os testes de intervalo do
[U.S. Web Design System](https://designsystem.digital.gov/components/date-range-picker/accessibility-tests/).

O login autentica e as rotas são filtradas pela identidade devolvida pela API.
Isso não transforma a interface em controle de autorização: o backend continua
validando cada operação. Falhas de validação, rede, conflito e acesso negado são
apresentadas sem produzir confirmação falsa. A integração não representa
homologação para produção.

## Alteração administrativa de perfil — Issue #473

Na administração de contas, a ação “Alterar perfil” fica disponível para outra
conta ativa. O formulário oferece somente os quatro perfis do contrato, exige
justificativa de 10 a 500 caracteres e confirmação explícita das consequências.
O servidor continua responsável por autorização, autoalteração, estado da
conta, último Administrador ativo e método de autenticação.

O serviço da feature envia um único `PUT /users/{id}/profile`, sem repetição
automática após HTTP 401, e valida a resposta com Zod. A consulta é revalidada
com os filtros e a página aplicados. Uma falha da consulta após sucesso oferece
somente recarga, sem repetir a alteração. Falhas de validação, conflito e limite
de tentativas preservam os campos. Resultado incerto por rede, erro inesperado
ou resposta incompatível exige fechar e atualizar a lista antes de nova tentativa.
Cancelamento da espera após a confirmação também deixa o resultado incerto:
`CanceledError`/`AbortError` não comprovam rollback. A confirmação fica bloqueada
inclusive para callbacks antigos, e fechar exige reconsulta somente por leitura.
Somente falhas conhecidas de validação, conflito e limite permitem revisar e
confirmar novamente no mesmo diálogo; consultas canceladas mantêm seus guards.

O método de autenticação e o vínculo externo exibidos vêm da API. Contas Google
não oferecem redefinição local de senha. A criação aceita credencial nula para
Google; a promoção para Administrador mostra a credencial temporária somente
quando retornada pelo servidor, reutilizando a exibição única em memória. Ela
não é enviada a logs, URL ou storage e é removida da interface ao fechar.

Respostas de contas incompatíveis com o contrato são recusadas e exibem uma
orientação para atualizar a lista, sem atribuir o problema à conexão do usuário.
Falhas reais de transporte mantêm a mensagem de rede. Esse tratamento pertence
à feature de contas; a revisão da classificação compartilhada nos demais fluxos
permanece na Issue #603. A aceitação da credencial nula para Google já faz parte
do schema estrito existente e não dispensa a validação dos demais campos.

O diálogo reutiliza o seletor e os tokens existentes. Mantém o restante da
página inerte, contém Tab/Shift+Tab, permite Escape fora de uma mutação pendente
e devolve o foco ao cancelar. Erros recebem anúncio acessível, foco e rolagem
local para permanecerem visíveis. O padrão foi adaptado do
[W3C APG — Modal Dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).
Os testes automatizados não substituem leitor de tela, tablet físico nem
homologação institucional. A revisão desses critérios continua pendente.

## Sessão e segurança

O access token permanece exclusivamente na memória do processo JavaScript. O
refresh token é controlado pelo servidor em cookie `HttpOnly`, não integra o JSON
e não pode ser lido pelo frontend. O fluxo implementado:

- tenta restaurar a sessão de forma controlada antes de exibir conteúdo protegido;
- solicita um token antifalsificação novo em `GET /auth/csrf` antes de renovar ou
  encerrar a sessão;
- envia cookies somente pelo cliente same-origin e usa o proxy local para preservar
  o caminho `/api/auth` no navegador;
- compartilha uma única renovação em andamento entre requisições concorrentes e
  permite no máximo uma repetição depois de HTTP 401;
- nunca repete login, logout, falhas de rede ou uma requisição já repetida;
- desiste de `GET /auth/csrf` e de `POST /auth/refresh` em 10 segundos cada. Isso
  significa "não sei", não "sessão inválida": a sessão continua e a renovação é
  tentada de novo a cada 5 segundos até haver resposta. O servidor aceita a
  credencial recém-trocada por 30 segundos: se a troca ocorreu e a nova tentativa
  chega depois disso, ele encerra a sessão;
- repete uma única vez a restauração que passou do limite ao abrir a página. Sem
  resposta, também por falha de rede, pede o login, mas mantém os prazos salvos para que recarregar a
  página ainda possa recuperar a sessão;
- espera no máximo 10 segundos pelo bloqueio de outra aba, o que conta como renovação
  sem resposta;
- se a renovação devolve outra conta, porque alguém entrou em outra aba, encerra só a
  sessão desta aba, sem enviar os pedidos que esperavam;
- com o access token vencido, renova antes de enviar qualquer pedido. Sem resposta
  da renovação, o pedido não é enviado e a tela diz isso, sem encerrar a sessão;
- nunca repete, com a conta que entrou depois, um pedido feito pela conta anterior;
- mantém formulários renderizados durante uma falha transitória de renovação, até
  a expiração efetiva do access token;
- encerra imediatamente o estado local no logout e tenta revogar a sessão no
  servidor, informando quando essa confirmação não for possível;
- oferece a alteração voluntária de senha local somente ao Administrador,
  por `POST /auth/password`, sem repetir automaticamente essa mutação;
- omite “Alterar senha” dos menus dos perfis operacionais e redireciona o
  acesso direto a `/conta/senha` para a visão geral sem montar o formulário;
  a senha da conta Google é gerenciada no próprio provedor;
- preserva a troca obrigatória quando a API informa `requiresPasswordChange`,
  inclusive em sessões locais legadas de ensaio. O contrato de sessão não
  informa o método da conta; a interface não o deduz da configuração global
  `googleEnabled`. A API continua validando o método e autorizando cada tentativa;
- encerra o estado local depois da troca de senha bem-sucedida e solicita uma
  nova entrada, pois o servidor revoga as sessões anteriores;
- valida obrigatoriamente `user.requiresPasswordChange` no login e na
  renovação; uma resposta sem esse booleano é rejeitada em vez de liberar o
  painel por padrão;
- mantém o indicador de troca obrigatória somente na sessão em memória e,
  quando ativo, exibe apenas a definição da senha permanente e o logout;
- redireciona qualquer rota operacional digitada durante o primeiro acesso para
  a troca obrigatória, sem renderizar menus, painéis ou ações de negócio;
- usa bloqueio exclusivo do navegador para coordenar renovações entre abas e
  comunica somente eventos de encerramento e metadados temporais de atividade,
  sem transmitir tokens, credenciais, e-mail ou identidade;
- usa `X-Session-Server-Time` como referência comum para validar e converter em
  durações relativas os prazos de inatividade e duração absoluta publicados nos
  cabeçalhos de login e renovação; respostas ausentes, inválidas ou incoerentes
  são rejeitadas sem depender de o relógio do tablet estar adiantado ou atrasado;
- considera atividade somente uma interação humana real por teclado, ponteiro,
  toque ou clique confiável de tecnologia assistiva; movimento do mouse, foco,
  mudança de aba, timers, renderização, HTTP e renovação automática não reiniciam
  o período local;
- encerra a sessão após 15 minutos sem atividade ou ao atingir o limite absoluto,
  limpa imediatamente token e identidade da memória, coordena o bloqueio entre
  abas e tenta revogar a família no servidor sem manter a interface desbloqueada;
- verifica novamente os prazos antes de qualquer renovação automática ou causada
  por HTTP 401, no retorno do background e depois de suspensão do dispositivo;
- quando uma renovação vence com a aba em segundo plano, mantém somente em
  memória a indicação pendente; retornar à aba não renova a sessão sozinho, e a
  primeira atividade humana confiável solicita no máximo uma renovação;
- diferencia o vencimento do access token do encerramento da sessão: um token
  vencido é removido da memória, mas o monitor e a continuidade permanecem
  válidos até o limite de inatividade ou o limite absoluto;
- ao retomar, reconcilia o prazo humano temporal salvo por outra aba sem ampliar
  o limite absoluto conhecido, cobrindo mensagens entre abas perdidas durante a
  suspensão;
- trata alteração regressiva do relógio de forma conservadora e ignora uma
  resposta de renovação que chegue depois do encerramento da sessão.

Para impedir que o descarte e a restauração de uma aba recuperem uma sessão após
o último prazo humano aceito, o frontend mantém no `localStorage` somente um
registro versionado com prazos e observação temporal. Esse metadado não contém
token, credencial, e-mail, perfil, identificador ou outro dado pessoal, é removido
no encerramento da sessão — não no simples vencimento do access token — e nunca
concede autorização. Sua ausência, expiração,
corrupção ou indício de regressão do relógio bloqueia a renovação; sessão,
revogação e limite absoluto continuam sendo impostos pelo servidor.

Nenhum token é colocado em URL, estado de rota, log, `localStorage` ou
`sessionStorage`. O backend usa resposta 401 genérica para credencial incorreta,
conta inativa e bloqueio temporário; o frontend preserva essa indistinguibilidade
para não ajudar na enumeração de contas. Respostas 403 continuam representando
acesso negado, e toda autorização efetiva permanece no backend.

A coordenação entre abas depende da Web Locks API. O navegador-alvo Brave/Chromium
possui esse recurso; em um navegador sem suporte, a restauração e a renovação
falham de modo seguro e a pessoa é orientada a entrar novamente, sem persistir ou
compartilhar credenciais como alternativa.

A política de 15 minutos e o limite absoluto de 12 horas pertencem à Issue #268.
A validação no tablet compartilhado da Portaria continua necessária antes de
considerar o comportamento homologado institucionalmente. O logout explícito
permanece obrigatório na troca de operador.

## Tecnologias

- React;
- TypeScript;
- Vite;
- Tailwind CSS 4;
- React Router;
- Axios;
- ESLint;
- Vitest e Testing Library;
- axe-core para auditoria automatizada de acessibilidade.

## Desempenho e carregamento de rotas

A medição de produção anterior à divisão por rotas gerava um único arquivo
JavaScript de `867,57 kB` minificado (`251,20 kB` com gzip) e acionava o aviso
de chunk acima de `500 kB` do Vite. As páginas autenticadas eram importadas de
forma antecipada, mesmo quando a pessoa ainda estava no login.

As páginas autenticadas agora usam o carregamento assíncrono de rotas do React
Router. Login e página não encontrada permanecem no pacote inicial para evitar
uma espera desnecessária nos fluxos públicos. Na mesma configuração de build, o
JavaScript inicial passou a ser composto por `264,28 kB` e `286,84 kB`
minificados (`81,12 kB` e `91,89 kB` com gzip), uma redução total de 36,5% no
tamanho minificado e 31,1% com gzip. O maior módulo específico de página é o da
administração, com `44,29 kB` minificado (`11,29 kB` com gzip). Nenhum limite de
aviso foi aumentado e o build não apresenta chunks acima de `500 kB`.

Durante uma navegação cujo módulo ainda está sendo obtido, a rota atual permanece
renderizada. Quando a nova página é confirmada, o `RouteTransitionManager`
atualiza o título do documento e move o foco para o cabeçalho principal. Esse
comportamento possui teste específico com uma rota assíncrona controlada e
preserva a orientação de quem navega por teclado ou leitor de tela.

## Paleta tipográfica

O frontend utiliza dois tons semânticos compartilhados para manter a linguagem
visual consistente entre as páginas:

- `ink` (`#0C2E33`) identifica textos principais, títulos, controles e foco;
- `ink-soft` (`#4A615F`) identifica descrições, metadados e textos de apoio.

Os dois tons mantêm contraste superior a 4,5:1 sobre branco e sobre o fundo
creme do sistema. Em superfícies coloridas, o componente deve usar a combinação
com contraste medido, sem substituir as cores semânticas próprias de erro,
sucesso, aviso ou indisponibilidade.

## Apresentação da ação de login

O botão Google usa até 18 rem, limitado à largura disponível, com alvo de toque
preservado. Seu contorno verde-sálvia tem afastamento de 4 px; o foco do teclado
continua usando o indicador semântico próprio, e o estado desabilitado mantém a
aparência de indisponibilidade. A posição da marca, a largura do painel e a
tipografia anteriores são preservadas, conforme a revisão visual da solicitante.

A introdução inicial usa “Entre para acompanhar os acessos ao campus.”. A lista
redundante dos perfis foi retirada; a orientação sobre a conta pessoal ou
institucional previamente autorizada permanece. O grupo Google usa espaço flexível
para separar introdução e ação, com a orientação próxima do botão. O acesso
administrativo fica acima da orientação inferior de segurança, com rótulo e link
alinhados. Textos de sessão, erro, loading e descoberta continuam presentes.

Foto, curvas, temas, foco, alvos de toque e rolagem natural são mantidos. A mudança
é de apresentação e texto; não altera descoberta de provedores, HTTP, callback,
sessão, armazenamento, acesso administrativo ou autorização. Esta branch continua
empilhada sobre a #494; correções #592/#567 devem ser compostas explicitamente.

## Classificação de falhas — Issue #603

`describeApiError` diferencia erros de resposta/execução de falhas reais de
transporte e de cancelamento. Erros comuns, inclusive os de contrato, recebem
mensagem genérica sem atribuir o problema à rede ou expor conteúdo da resposta.
Axios sem resposta é tratado como transporte quando existe código de conexão
ou timeout reconhecido, ou uma requisição enviada sem código. Falhas de
configuração do Axios continuam sendo erros inesperados. As mensagens e os
estados dos códigos HTTP 400/401/403/409/429/5xx são preservados.

Cancelamentos Axios e AbortError têm classificação própria e mensagem curta,
sem afirmar que uma operação já recebida pelo servidor foi desfeita. A busca
recorrente continua descartando o cancelamento deliberado de consultas
obsoletas; as sequências de requisição protegem resultados mais recentes.
Não há repetição automática de mutações nem mudança de sessão ou autorização.

A adequação dos campos de autenticação e da credencial nula para contas Google
pertence ao PR #530. Esse PR mantém seu feedback específico de contas; a #603
não copia schemas nem depende da incorporação do login para testes locais.
Testes com listas vazias não representam aprovação visual de itens populados;
as fixtures e os ensaios locais não substituem a validação autenticada no HTTPS.

## Filtros dos relatórios — Issue #746

Movimentações gerais e Frota institucional compartilham somente o período.
Placa, condutor, situação e demais filtros são preservados separadamente por
tipo de relatório, inclusive os rascunhos ainda não aplicados. Alternar a aba
consulta seus filtros aplicados na primeira página, sem aplicar texto ou datas
em edição. O período aplicado é reutilizado na próxima consulta de cada tipo,
sem copiar os demais campos; respostas antigas não substituem a consulta ativa.

Limpar filtros limpa somente os campos próprios da aba ativa e mantém a regra
anterior de restaurar o período padrão compartilhado. As escolhas da outra aba
permanecem preservadas. O limite de 31 dias, a confirmação de exportação e os
contratos de API não mudam. Os filtros permanecem apenas em memória, sem
persistência de dados de consulta em localStorage ou sessionStorage.

## Download do PDF pela conta Google — Issue #699

"Baixar PDF" vale para Administrador e Setor de Transporte. Ao clicar, a tela
consulta `GET /reports/pdf-confirmation`: `method` decide entre a janela de senha e
a do Google, nunca o nome do perfil. Filtros digitados e ainda não aplicados são
aplicados antes, para o arquivo corresponder à tela.

A janela do Google mostra relatório, planilha oficial, período, filtros e a conta a
escolher. A página só navega para `https://accounts.google.com`. Antes de sair,
deixa `?exportStatus=pending` no endereço, porque quem desiste costuma usar o botão
Voltar do navegador.

Na volta, `useExportReturn` retira o parâmetro e trata a resposta do servidor como
verdade: ela traz a situação, o relatório e os filtros. Com `confirmed`,
`useGoogleExport` pede o arquivo uma única vez. "Baixar de novo" salva o arquivo
que já está na memória da página, sem outra requisição. Falha ou resposta perdida
exige nova confirmação. Depois de um `429`, a confirmação não foi usada: um novo
clique com o mesmo relatório e filtros a aproveita.

Filtros, nomes e placas não vão para a URL nem para o armazenamento do navegador. Se
a sessão tiver vencido, a pessoa volta ao login e o resultado é descartado.

Pendente: passagem real com conta Google consentida no HTTPS publicado.

## Testes e acessibilidade

O [roteiro de homologação dos relatórios](../../docs/validation/administrative-report-homologation.md)
separa o contrato já implementado, as verificações automatizadas e os cenários
manuais ainda pendentes da Issue #443. O novo PDF paisagem segue na Issue #496.

### Transições de rota

Os títulos das páginas e as permissões necessárias para identificar um acesso
negado ficam centralizados em `src/routes/routeMetadata.ts`. O componente
`RouteTransitionManager` reage somente a mudanças de caminho, atualiza o título
do documento e move o foco para o alvo definido pela rota. O login usa o campo
de e-mail para permitir o início imediato da autenticação; as demais telas usam
o primeiro `h1` dentro do conteúdo principal. Esse título recebe
`tabIndex="-1"` programaticamente, portanto não entra na sequência normal de Tab.

Novas rotas devem receber um título descritivo no mapa e renderizar exatamente
um `h1` dentro de `main`. Filtros, paginação, retry, abertura de formulários e
outras atualizações internas não mudam o caminho e, por isso, não deslocam o
foco. O mecanismo não cria uma região `aria-live`; o novo contexto é comunicado
pelo título do documento e pelo foco no cabeçalho, preservando o skip link e a
gestão de foco do menu móvel.

A suíte usa Vitest com JSDOM e Testing Library. Os testes consultam elementos por
papel e nome acessível e cobrem autenticação, restrição visual por perfil,
movimentações gerais, estados de carregamento, vazio, falha e acesso negado.
O resumo operacional possui cobertura de contrato, perfis, seleção de data,
falha com nova tentativa e resposta diária sem movimentações.
A administração de contas possui cobertura de contrato, filtros, criação sem
senha definida pelo Administrador, exibição única e cópia de credencial
temporária, redefinição categorizada, mudanças de estado, conflitos, rate
limiting, falha de recarga e acessibilidade.
A auditoria administrativa possui cobertura de contrato, restrição por perfil,
filtros locais e da API, paginação, estados vazio e indisponível, nova tentativa
e renderização segura de detalhes e estados JSON.

As auditorias com axe-core abrangem login, layout autenticado, registro de
entrada, acessos em aberto e histórico. Violações classificadas como sérias ou
críticas fazem os testes falharem. O menu móvel também possui testes de abertura,
fechamento por `Escape`, contenção do foco por teclado e devolução do foco ao
botão que abriu o diálogo.

Na pasta `src/frontend`, execute:

```powershell
npm test
```

A CI executa instalação bloqueada, lint, testes e build em toda alteração do
frontend. Os testes são determinísticos, usam somente dados fictícios e não
dependem da API ou de acesso à rede.

A auditoria automatizada não comprova conformidade completa com a WCAG nem
substitui testes com usuários. O JSDOM não calcula layout e contraste como um
navegador real; por isso, as regras `color-contrast` e `link-in-text-block` são
desativadas apenas nessa auditoria e continuam exigindo revisão manual em
aproximadamente 390 px e 1440 px. Essa limitação é documentada pelo
[axe-core](https://github.com/dequelabs/axe-core/tree/develop/doc/examples/jest_react),
e o gerenciamento do foco do menu segue o
[padrão de diálogo modal do W3C](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

## Executar localmente

Na pasta `src/frontend`:

```powershell
npm ci
npm run dev
```

## Variáveis de ambiente

Por padrão, o cliente usa o caminho de mesma origem `/api`. Durante o
desenvolvimento, o Vite encaminha esse caminho para a API local em
`http://127.0.0.1:5118` e remove o prefixo `/api` antes de a requisição chegar
ao backend.

Crie um arquivo `.env.local` somente quando precisar substituir a URL usada pelo
cliente:

```env
VITE_API_BASE_URL=/api
```

Se a variável não estiver definida, o cliente HTTP utilizará:

```text
/api
```

No ambiente Docker, o Nginx aplica o mesmo contrato e encaminha `/api/*` para o
container backend. Essa estratégia evita expor uma segunda origem ao navegador e
dispensa uma política CORS ampla no MVP.

Autenticação, movimentações gerais, utilizações da frota, autorizações de eventos
e catálogos institucionais utilizam o cliente HTTP centralizado. Não inclua
tokens, senhas ou credenciais em variáveis expostas ao frontend.

## Estrutura de diretórios

```text
src/
├── components/
│   ├── layout/       # Layouts compartilhados.
│   └── ui/           # Componentes visuais reutilizáveis.
├── features/
│   ├── access-records/ # Contratos, validação e serviços do fluxo geral.
│   ├── administrative-reports/ # Contratos e serviços dos relatórios administrativos.
│   ├── audit-trail/ # Consulta administrativa e segura da trilha de auditoria.
│   ├── authentication/ # Formulário, service, sessão e tipos de autenticação.
│   ├── event-authorizations/ # Consulta e manutenção de autorizações de eventos.
│   ├── institutional-drivers/ # Contratos, formulário e catálogo de motoristas.
│   ├── institutional-usages/ # Saídas, retornos e histórico da frota institucional.
│   ├── institutional-vehicles/ # Contratos, formulário e serviços da frota.
│   ├── operational-summary/ # Contrato, consulta e apresentação do resumo diário.
│   └── user-accounts/ # Consulta e ciclo administrativo de contas.
├── pages/            # Componentes associados às páginas.
├── routes/           # Configuração central das rotas.
├── services/         # Cliente HTTP e integrações externas.
├── hooks/            # Hooks reutilizáveis.
├── types/            # Tipos compartilhados.
├── utils/            # Funções utilitárias puras.
├── App.tsx           # Composição principal.
├── main.tsx          # Ponto de entrada do React.
└── index.css         # Tokens, estilos globais e Tailwind.
```

## Convenções

- Use TypeScript em todo código novo.
- Use Tailwind CSS 4 para estilização.
- Mantenha componentes com uma responsabilidade clara.
- Não coloque regras de negócio em componentes visuais.
- Não faça chamadas HTTP diretamente em componentes de apresentação.
- Centralize futuras chamadas HTTP em `services/`.
- Use PascalCase para componentes React.
- Use branches específicas para cada alteração.
- Não adicione bibliotecas sem justificar sua necessidade.

## Validade da credencial temporária (#1135)

Em Usuários e permissões, "Expira em" ou "Expirou em" compara com o cabeçalho
`X-Server-Time` da lista de contas, nunca com o relógio do aparelho. Sem o
cabeçalho, a tela mostra só "Validade:" e a data, sem dizer se já expirou.

## Limites atuais

- a confirmação da exportação pela conta Google foi testada somente com respostas
  simuladas; falta o ensaio no HTTPS publicado;
- a troca obrigatória no primeiro acesso depende da integração coordenada com o
  contrato de credencial temporária do backend no PR #259;
- recuperação autônoma de senha sem sessão;
- definição institucional do canal usado para repassar credenciais temporárias
  criadas ou redefinidas pelo Administrador;
- suporte à renovação transparente em navegadores sem Web Locks API;
- garantia de autorização baseada somente na interface;
- homologação do cliente ou prontidão para produção.

## Cabeçalho do primeiro acesso — candidato #714

Na branch da #714, a troca obrigatória de senha mantém logo e saída em um
cabeçalho compacto. O botão Aparência abre o seletor existente no fluxo da página;
Escape fecha esse painel e devolve o foco ao botão. O atalho flutuante é o único
controle de tela cheia nesse layout. O formulário e o foco inicial no título
permanecem inalterados. Trata-se de candidato local; sua existência não comprova
incorporação, implantação ou homologação autenticada.

## Validação

### Pedidos de correção do histórico (candidato #610)

O formulário prepara um pedido pendente com original/proposta e justificativa;
somente aprovação por revisor distinto altera o registro efetivo. A integração
depende da promoção coordenada do backend #607. O fluxo, a reconciliação somente
por leitura e os ensaios ainda pendentes estão em
[docs/access-correction-review.md](docs/access-correction-review.md).

A correção de quilometragem da frota (#1076) usa as mesmas janelas e segue
[docs/operations/mileage-correction-review.md](../../docs/operations/mileage-correction-review.md).

Na pasta `src/frontend`:

```powershell
npm run lint
npm run build
npm test
```

## Funções de negócio do Transporte

O alinhamento de navegação/ações ao contrato incorporado está documentado em
[`docs/transport-business-ui.md`](docs/transport-business-ui.md), incluindo os
ensaios pendentes.
