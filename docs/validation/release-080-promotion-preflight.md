# Pré-verificação da promoção v0.8.0

Ensaio de 26/12/2026 (#1099), feito em um banco isolado e com dados fictícios, e
repetido no mesmo dia após a entrada da 30ª e da 31ª migrations. A homologação não foi
acessada neste ensaio. A promoção foi feita depois, no mesmo dia, e está no
[registro da promoção](release-080-rollout-2026-12-26.md).

- **Origem:** banco com as 25 migrations da v0.7.4.
- **Destino:** composição local `a57634af`, sobre o PR #1105, com 31 migrations.
- **Volume:** poucas dezenas de registros. O tempo medido não representa o banco
  da homologação.

Se outra migration entrar antes da tag, repita o ensaio no commit liberado.

## Resultado

| Verificação                            | Resultado                                                                                            |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Motorista com duas viagens abertas     | A primeira migration nova parou com mensagem própria. O histórico e os dados comparados não mudaram. |
| Atualização após registrar o retorno   | Concluída em 385 ms. As colunas antigas de viagens e as tabelas comparadas ficaram idênticas.        |
| Segunda aplicação do mesmo script      | Concluída sem mudanças.                                                                              |
| Contato do organizador                 | E-mail e telefone reconhecidos foram separados. "Ramal 210" e contato vazio ficaram como estavam.    |
| Imagem v0.7.4 sobre o banco atualizado | Prontidão, login de Porteiro e Transporte, consultas e uma entrada funcionaram.                      |

As tabelas comparadas foram acessos, auditoria, contas, pessoas, veículos,
veículos de eventos e correções de acesso. Na tabela de contas, a comparação
desconsiderou apenas as três colunas novas.

## Volta para a v0.7.4

Trocar as duas imagens basta para a operação voltar. Não é preciso reverter o
banco com pressa. Enquanto a v0.7.4 estiver sobre o banco novo:

- uma viagem com retorno menor que a saída aparece com distância negativa no
  histórico, e a tela de relatório da frota não abre o período dela, conforme o
  código da v0.7.4;
- a segunda viagem aberta do mesmo motorista falha com erro interno, sem gravar;
- pedidos de correção de quilometragem ficam guardados, sem tela.

A reversão das migrations é uma decisão separada. A última recusa a volta se
houver viagem com retorno menor que a saída, para não alterar o registro.

A migration `LimitAuthenticatedPasswordConfirmation` só acrescenta três colunas
à tabela de contas. A v0.7.4 não usa essas colunas e funcionou com elas presentes.

A migration `AddPaperVehicleType` só acrescenta uma coluna opcional às linhas de papel.
Mantenha a coluna ao voltar a imagem, porque a reversão apaga os tipos digitados.

## Roteiro da janela

O [runbook de implantação](../operations/versioned-container-deployment.md) tem os
comandos. A ordem desta versão é:

1. Conferir a release, os digests, as arquiteturas e as atestações.
2. Registrar os digests atuais e confirmar 25 migrations no banco.
3. Executar a [consulta de motorista com uso aberto duplicado](../operations/versioned-container-deployment.md#verificação-prévia-motorista-com-uso-aberto-duplicado).
   Se houver linhas, o Transporte registra os retornos pela aplicação antes da
   janela.
4. Fazer o backup de corte e restaurá-lo em um banco isolado.
5. Aplicar as migrations e confirmar 31.
6. Trocar frontend e backend juntos. O contrato entre eles mudou.
7. Conferir prontidão, versão, login administrativo, renovação de sessão, uma
   entrada e uma saída fictícias, uma viagem da frota e um evento.
8. Pedir aos titulares o login pelo Google.

Interrompa a promoção se a contagem de migrations divergir, se a restauração do
backup falhar ou se a consulta do passo 3 tiver linhas. Depois da troca, volte às
imagens anteriores se prontidão, login ou registro de acesso falhar.

## Ainda não verificado

- Dados, volume e configuração da homologação.
- Login Google com titulares na versão nova.
- Aparelhos físicos e leitor de tela com o visual novo.
