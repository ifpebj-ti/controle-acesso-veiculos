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

A tela de utilizações exibe o indicador junto com saídas e retornos do
dia. Ela arredonda os segundos ao minuto mais próximo para exibição,
mantém o valor nulo como ausência de retornos e diferencia um backend
anterior sem o campo. Atualiza o resumo após cada saída ou retorno
confirmado, ao mudar o dia institucional e pelo comando de atualização.
Uma falha remove os números anteriores e não impede o fluxo de registro.
