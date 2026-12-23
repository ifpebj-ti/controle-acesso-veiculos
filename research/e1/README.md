# E1 • Agregação de métricas de leitura

Execute em `research/e1` com Python 3, usando somente a biblioteca padrão.

```sh
python -m unittest
python benchmark.py synthetic.jsonl
```

Cada linha corresponde a uma tentativa de um único candidato. Use um arquivo
por modelo e configuração. Informe a fonte, a condição, a placa canônica
esperada, a sequência alfanumérica de OCR, o estado e a latência em
milissegundos. Canonicalize a saída do adaptador sem corrigir caracteres
errados. Registre saída vazia como abstenção e falha técnica separadamente,
ambas com previsão nula. Uma linha de erro não deve ser descartada pelo
adaptador. Use o tempo até o retorno ou até a falha, conforme a ocorrência.
A ferramenta recebe observações locais e emite somente agregados por fonte,
formato e condição.

O acerto integral usa todas as tentativas no denominador. Para a distância
normalizada, some todas as inserções, remoções e substituições e divida pelo
total de caracteres do gabarito. Abstenção e falha contam como ausência de
todos os caracteres. A latência usa mediana e percentil 95 pelo posto mais
próximo, incluindo tentativas malsucedidas. Relate o número de tentativas de
cada grupo ao comparar resultados.

O arquivo de exemplo tem cinco observações inventadas e latências
atribuídas. Ele verifica o cálculo e não mede a qualidade ou a velocidade
de nenhum leitor. Antes de medir em CPU, registre equipamento, aquecimento,
versão e configuração do código e pesos, protocolo e tempo limite. Compare
pipeline completo e OCR de recorte em ensaios separados. Mantenha registros
com placas reais fora do repositório e cumpra os termos das bases. O
catálogo de confusões vem só do conjunto de desenvolvimento. Coleta de
predições, licença de pesos e avaliação comparativa continuam na #1033.
