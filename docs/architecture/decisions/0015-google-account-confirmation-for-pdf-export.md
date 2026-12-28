# ADR 0015 — Confirmação da exportação PDF pela conta Google

- **Estado:** implementada na API e na interface; em uso na homologação. José
  relatou em 26/12/2026 que baixou um PDF com a confirmação do Google (#699). A conferência
  do conteúdo dos relatórios com o Transporte continua na #443, e o ensaio de cancelamento e troca de conta por um titular segue pendente
- **Data:** 26/12/2026
- **Rastreabilidade:** Issue #699, com dependências #441, #693 e #727
- **Relacionada:** o rascunho do PR #940 propõe chave de acesso (WebAuthn) e usa o
  número 0013, já ocupado na `main`. Esta decisão não o substitui.

## Contexto

O Setor de Transporte entra somente pelo Google e precisa baixar os relatórios em
PDF. A exportação exigia a senha local vigente, que essa conta não possui.

O Google não oferece um pedido de nova autenticação da conta. A
[documentação do provedor][google] afirma isso e indica `auth_time` para avaliar a
idade da sessão Google. Esse campo exige aplicativo publicado e verificado e uma
opção habilitada no console, que o projeto não tem confirmados.

## Decisão

Contas com senha local continuam com a confirmação por senha e a pausa da #727.
Contas Google confirmam com uma nova passagem pelo Google, com escolha de conta
(`prompt=select_account`), no esquema OIDC e no callback existentes. O console do
Google não muda.

1. Um `POST` autenticado registra a confirmação pendente, ligada a conta, família de
   sessão, versão da credencial, relatório e filtros normalizados. A resposta traz a
   URL de autorização. A identificação da confirmação viaja somente dentro do `state`
   cifrado pelo Data Protection.
2. O callback com essa finalidade termina antes da criação do cookie de identidade
   externa. Por isso ele não cria nem troca sessão e não vincula identidade. Um login
   comum não tem a finalidade no `state` e não confirma exportação.
3. O `sub` recebido precisa ser igual ao vinculado à mesma conta. Outra conta,
   cancelamento, e-mail não verificado, prazo vencido e acesso revogado são recusados.
4. O navegador volta sempre para `/relatorios?exportStatus=<situação>`.
5. A exportação verifica de novo conta, perfil, sessão e versão com a linha da conta
   bloqueada e consome a confirmação uma única vez, para o mesmo relatório e filtros.
   Uma falha depois do consumo exige nova confirmação.

Prazos: 5 minutos para a passagem e 2 minutos para usar a confirmação. Existe uma
confirmação por sessão; iniciar outra substitui a anterior.

## Armazenamento

| Alternativa                | Vantagem                                    | Custo                                                                      |
| -------------------------- | ------------------------------------------- | -------------------------------------------------------------------------- |
| Memória da API, com limite | Sem migration nem filtros pessoais no banco | Só funciona com uma instância; reinício exige nova confirmação             |
| Tabela no PostgreSQL       | Funciona com várias instâncias              | Migration, limpeza periódica e filtros com nome ou placa gravados no banco |

Foi escolhida a memória, com até 1.000 confirmações. Com o limite atingido, a mais
próxima de vencer é descartada, o que apenas exige nova confirmação. **A API deve ter
uma única instância**, como no Compose atual. Antes de usar mais de uma, substituir
`ReportExportConfirmationStore` por armazenamento compartilhado com consumo atômico.

## O que isto comprova

Comprova que, naquele navegador e naquele momento, a conta Google vinculada estava
disponível e foi escolhida. **Não comprova que a senha Google foi digitada de novo.**
Em computador compartilhado com a conta Google aberta, outra pessoa que também tenha
a sessão do DAT consegue confirmar. Sair das duas contas ao deixar o posto continua
necessário. A proteção acrescentada vale contra sessão ou token do DAT usado em outro
navegador, sem acesso à conta Google.

## Consequências

- A exportação pelo Transporte passa a depender do Google disponível.
- A limitação de 5 requisições por minuto soma início da confirmação e exportação.
- `auth_time` ou WebAuthn (#940) podem reforçar a decisão depois, sem mudar o contrato
  de consumo.

[google]: https://developers.google.com/identity/siwg/security-bundle
