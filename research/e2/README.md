# E2 • Planejamento sintético da precisão de H3

Execute na raiz com Python 3.11 e biblioteca padrão.

```sh
python -B -m unittest discover -s research/e2
python -B research/e2/simulate.py
```

A saída contém seis cenários fictícios em JSON, um por linha. O programa trabalha em memória, sem imagens, conexões ao DAT, câmera, inferência ou participantes. Os rótulos gerados servem apenas para testar a lógica. A alternativa errada permanece interna no modo manual. Um consumidor futuro deve receber apenas a sugestão visível.

## Como interpretar

- Cada pessoa simulada vê dois lotes de mesmo tamanho em uma das quatro sequências contrabalanceadas. Um lote é manual e outro assistido. Há 4 erros em 24 assistidas ou 6 em 30, duas ausências por bloco assistido e sugestões corretas nas demais. São 48 ou 60 tarefas por pessoa. As cenas rodam entre condições. Com 20 pessoas, há apenas 20 ausências por lote, insuficientes para cada cena passar por essa condição.
- Para H3, cada réplica sorteia efeitos normais independentes de pessoa e cena com desvios de 0,7 e 0,5 na escala logit e intercepto zero. A probabilidade média de copiar o erro é de 50% por simetria. Os valores são hipóteses para planejamento. A sequência é fixada por cenário e semente.
- A edição antecipada suprime, em média, 10% das sugestões incorretas simuladas. A variante de esforço aumenta essa probabilidade para 30% após a tarefa 48. É uma análise de sensibilidade à perda de exposição tardia. A fadiga real exige medição no piloto.
- Em cada réplica, H3 divide cópias pelo total de erros efetivamente exibidos. `mean_shown` indica a média de exposições por réplica. `empty_runs` conta réplicas sem exposição, excluídas do cálculo de dispersão. `h3_sd_pp` é o desvio padrão entre estimativas em pontos percentuais. É uma medida de precisão simulada, distinta de margem de erro ou intervalo de confiança.

## Decisões abertas

A função isolada `pilot_rule` ilustra uma decisão provisória para H1. Use apenas contagens do piloto independente, considerando uma vez cada tarefa censurada, sem gravação ou com tempo incerto. O modelo misto do log do tempo requer perdas abaixo de 5% tanto no manual quanto na sugestão correta e ausência de indício de perda diferencial. Nos demais casos, prever sobrevivência com riscos concorrentes. Confirmar o limiar com a orientação e pré-registrar o modelo antes da coleta principal.

H1 permanece o único teste confirmatório. H2 e H3 são estimativas e H4 é exploratória. Faltam a avaliação de poder de H1, o ajuste dos modelos finais, o catálogo de E1 e a calibração das cenas. O manifesto v2 orienta o desenho. O protocolo de revisão v0.6 é independente do pré-registro experimental. O piloto humano depende de aprovação ética e anuências aplicáveis.
