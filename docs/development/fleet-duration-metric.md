# Duração média das utilizações da frota

O resumo diário retorna `institutionalUsages.averageCompletedUsageSeconds`.
A API calcula a média aritmética da diferença entre os horários de saída e
retorno para todos os usos que retornaram no dia institucional solicitado.
O intervalo inclui o início e exclui o fim. Uma viagem que começou no dia
anterior entra na média se retornou no dia selecionado. Usos ainda abertos
ficam fora da média.

O valor chega em segundos e preserva as casas decimais calculadas pelo banco.
Sem retornos no período, o valor é nulo. Retornos de duração zero entram na
média. O banco impede um retorno anterior à saída. As políticas existentes do
resumo seguem em vigor, e o campo retorna apenas um agregado.

Esta entrega prepara o contrato da #422. Os cartões da tela da frota ainda
precisam ser integrados e validados, incluindo a apresentação de estados
vazios e de falha.
