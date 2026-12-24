---
name: experimento-tcc
description: Roteiro reprodutível para experimentos do TCC em research/ (comparação de leitores de placa, simulação do E2). Use ao criar, executar ou relatar um experimento, ou ao comparar modelos de OCR.
---

# Experimento do TCC

## Antes de executar

- Escreva a pergunta e a métrica principal.
- Registre a origem e a licença do código, dos pesos e dos dados, cada um com link. Se a licença dos pesos não estiver declarada, escreva isso.
- Separe os dados de desenvolvimento e de teste por placa. Escolha limiares apenas no desenvolvimento.
- Fixe versões em um arquivo de dependências e registre sementes, SHA-256 dos pesos e número de threads.

## Executar

- Instale as bibliotecas em um ambiente virtual fora do repositório.
- Aqueça o modelo antes de medir a latência.
- Rode o conjunto de teste uma vez com a configuração congelada. Se precisar repetir, registre o motivo.
- Falha, vazio e abstenção contam no denominador.

## Relatar

- Acerto integral, abstenção, distância de edição normalizada, mediana e p95, separados por leitor, formato e condição.
- Intervalo de confiança do acerto e tamanho da amostra.
- Uma seção com o que o resultado não demonstra.
- Agregados podem ser versionados. Imagens geradas e listas de placas, não.

Resultado com placa sintética serve para verificar o método. Ele não estima o desempenho em câmera real.
