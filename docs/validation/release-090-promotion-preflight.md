# Pré-verificação da promoção v0.9.0

Ensaio de 28/12/2026 (#1141), feito em um ambiente isolado e com dados fictícios. A
homologação não foi acessada neste ensaio. A promoção foi feita depois, no mesmo dia, e
está no [registro da promoção](release-090-rollout-2026-12-28.md).

- **Origem:** imagens publicadas da v0.8.0 e banco com 31 migrations.
- **Destino:** imagens construídas do commit `83dd51ea` da `main`, com 34 migrations.
- **Volume:** 50 mil acessos encerrados, gerados para o ensaio. O tempo medido nesta
  máquina não representa a VM.

Se outra migration entrar antes da tag, repita o ensaio no commit liberado.

## Resultado

| Verificação                             | Resultado                                                                                                                               |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Atualização de 31 para 34 migrations    | Concluída em 432 ms. As 17 tabelas ficaram idênticas nas colunas que já existiam.                                                       |
| Segunda aplicação do mesmo script       | Concluída sem mudanças.                                                                                                                 |
| Prazo preenchido pela migration         | Só os dois acessos de Mototáxi abertos receberam 10 minutos. O encerrado, o de Visitante e o Mototáxi vindo do papel ficaram sem prazo. |
| v0.8.0 sobre o banco atualizado         | Prontidão, login dos quatro perfis, consultas, entradas, saídas e uma linha de papel funcionaram.                                       |
| v0.9.0 sobre o banco atualizado         | Prazo, mais tempo, linha recusada digitada de novo e saída não anotada funcionaram. O `smoke.py` passou pelo frontend.                  |
| Volta para a v0.8.0 com dados da v0.9.0 | As consultas, os relatórios, os PDFs e a auditoria abriram. A v0.8.0 registrou a saída dos acessos com prazo.                           |
| Nova ida para a v0.9.0                  | Prontidão, login, relatórios, PDFs e novos registros funcionaram.                                                                       |

A volta foi conferida pela API. As telas da v0.8.0 não foram abertas com os dados
gravados pela v0.9.0.

## O que muda no banco

1. `AddAccessExitTimeIndex` cria um índice no horário de saída.
2. `AllowRetypingRefusedPaperLine` troca o índice único das linhas de papel. Uma linha
   recusada deixa de ocupar o número dela.
3. `AddAccessExitDeadline` cria a coluna opcional do prazo e preenche os acessos de
   Mototáxi abertos.

A versão não pede variável de ambiente nova nem muda o Compose do repositório.

## Volta para a v0.8.0

Trocar as duas imagens basta. Mantenha o banco com 34 migrations. Enquanto a v0.8.0
estiver sobre o banco novo:

- não emita o PDF oficial. A v0.8.0 inclui as linhas de papel recusadas, então uma linha
  recusada e a que foi digitada de novo aparecem juntas no relatório e no PDF;
- uma saída não anotada aparece no PDF como "Não informado";
- os prazos ficam guardados, mas a tela só mostra o aviso fixo de dez minutos do
  Mototáxi;
- uma linha recusada não pode ser digitada de novo.

Um Mototáxi registrado pela v0.8.0 nesse período fica sem prazo na nova ida. Antes de
reabrir a operação, use o comando da seção Migration do
[contrato do prazo de saída](../development/exit-deadline-contract.md).

Não reverta as migrations como parte da volta. No ensaio, a reversão completa apagou
primeiro os prazos guardados e só depois parou no índice de papel, porque uma linha
recusada já tinha sido digitada de novo. O banco ficou com 33 migrations. Aplicar de
novo o script de atualização levou o banco a 34 sem erro.

## Roteiro da janela

O [runbook de implantação](../operations/versioned-container-deployment.md) tem os
comandos. O script `promote.sh`, da skill `promover-homologacao`, executa os passos 5 a
8 em sequência e religa as imagens antigas se algo falhar. A ordem desta versão é:

1. Conferir a release, os digests, a arquitetura e as atestações.
2. Registrar os digests atuais, confirmar 31 migrations e conferir que nenhuma montagem
   da VM encobre a configuração do Nginx da imagem.
3. Contar os acessos de Mototáxi abertos que não vieram do papel. Os que entraram há
   mais de dez minutos aparecem como atrasados logo após a troca.
4. Ensaiar o script de atualização na cópia isolada do banco da VM.
5. Parar a API, para nada ser gravado depois do backup.
6. Fazer o backup de corte e restaurá-lo em um banco isolado.
7. Aplicar as migrations e confirmar 34.
8. Trocar frontend e backend juntos.
9. Conferir prontidão, versão, login administrativo e renovação de sessão.
10. Conferir se o cabeçalho `X-Server-Time` chega ao navegador pela borda.

A contagem do passo 3 é só uma referência, porque a API ainda está ativa. O `promote.sh`
não confere os prazos.

Interrompa a promoção se a contagem de migrations divergir ou se a restauração do
backup falhar. Depois da troca, volte às imagens anteriores se prontidão, login ou
registro de acesso falhar.

## Ainda não verificado

- Dados, volume e configuração da homologação.
- As imagens oficiais, que só existem depois da tag.
- Endereço do cliente atrás do balanceador real e separação do limite de login entre
  dois endereços (#727). O limite é de 30 tentativas por minuto, então poucas tentativas
  não provam a separação.
- Login Google com titulares na versão nova.
- Tablets físicos, leitor de tela e queda real da rede.
