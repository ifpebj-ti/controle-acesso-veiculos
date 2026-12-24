# Ensaio de câmera em bancada

Este protocolo da #1034 avalia captura e sugestão de placa com alvos
fictícios. Use uma câmera USB ou um adaptador local equivalente conectado a
um computador de teste, com a câmera voltada somente para o suporte do
alvo. Registre modelo, resolução efetiva, taxa de quadros, configuração
de foco e exposição, hardware, sistema operacional, leitor e versões.
Comece com 1280 × 720 a 30 quadros por segundo. Mudanças de configuração
iniciam um novo lote.

## Matriz e métricas

| Cenário           | Distância e ângulo | Iluminação e ação                                                               |
| ----------------- | ------------------ | ------------------------------------------------------------------------------- |
| Referência        | 2 m, 0°            | Luz uniforme, alvo parado                                                       |
| Distância         | 1 m e 3 m, 0°      | Mesma luz da referência                                                         |
| Perspectiva       | 2 m, 20° e 35°     | Mesma luz da referência                                                         |
| Baixa luz         | 2 m, 0°            | Registrar o nível medido, ou a configuração quando faltar luxímetro             |
| Evento repetido   | 2 m, 0°            | Manter o mesmo alvo, reenviar o evento e iniciar outra tentativa                |
| Falha e retorno   | 2 m, 0°            | Desconectar a câmera durante a espera e reconectar após a tentativa             |
| Resposta atrasada | 2 m, 0°            | Atrasar o dublê do leitor, editar a placa manualmente e iniciar outra tentativa |

Use as [cartelas de bancada](camera-bench-targets.html), com os dois formatos
aceitos pelo DAT e o controle sem placa. As cartelas medem 200 mm de largura
e são alvos didáticos. Elas têm metade da largura de uma placa real
(400 mm), outra proporção e fonte genérica. Por isso, a distância no
ensaio não equivale à distância de um veículo. As sequências foram
inventadas para o ensaio, sem consulta a registros de veículos. A, B e C identificam os três casos no registro do
ensaio. O gabarito canônico é QAI0180 em A, QAI1B08 em B e ausência de placa
em C. Confirme o comprimento da régua após imprimir, posicione apenas o alvo
no quadro e registre a largura projetada em pixels na configuração de teste. Registre dez
tentativas por condição como piloto técnico. Meça com relógio monotônico
do início da tentativa até sugestão, abstenção ou falha. Publique p50 e
p95 com as respectivas contagens, usando a mesma configuração para comparar
candidatos. Com dez tentativas, o p95 pelo posto mais próximo é apenas o
maior tempo observado. Use-o para triagem e aumente a amostra antes de
comparar leitores. O objetivo inicial é p95 de até 1 segundo na referência,
com limite de 2 segundos por tentativa. Revise os valores e a amostra após
o piloto, antes da comparação. Preserve o tempo e os estados de falha na
amostra.

## Critérios de avanço

- Uma tentativa emite no máximo uma sugestão utilizável. Uma nova tentativa
  não recebe resultado da anterior.
- Desconexão, ausência de imagem e estouro de prazo deixam a entrada manual
  operável. Reconectar só afeta a próxima tentativa.
- A sugestão depende de ação explícita de confirmação, e a gravação mantém
  a autorização no servidor. Nenhum controle físico é acionado.
- Quadros permanecem em memória por padrão. Evidências do ensaio consistem
  em contagens, tempos, parâmetros e observações sem sequência de placa.
  Antes de qualquer captura institucional, definir a área de enquadramento,
  o tratamento de imagens identificáveis, acesso, retenção e descarte.
- Antes de observação supervisionada, confirmar configuração reproduzível,
  atingir o objetivo de latência na referência e passar todos os cenários
  de falha, repetição e edição manual. Reportar os limites de precisão e
  iluminação observados, sem extrapolar para operação de campo.

O protocolo complementa a avaliação de leitores #1033 e a sugestão local
#1032. O ensaio com câmera ainda precisa ser executado.
