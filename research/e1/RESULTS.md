# E1 • Primeiro ensaio de leitura em CPU com placas sintéticas

Ensaio executado em 24/12/2026 para a #1033. Todas as placas foram inventadas
e desenhadas por programa. Dois leitores receberam as mesmas 1.200 imagens de
teste.

Os dois acertaram a placa inteira em pouco mais de 80% dos casos. Os
intervalos se sobrepõem, então este ensaio não aponta um vencedor. Cerca de
uma em cada sete placas resultou em uma leitura errada que passou pelo limiar
de confiança. Por isso, uma sugestão desses leitores precisaria de conferência
humana.

| Leitor | Acertos | Acerto integral (IC 95%) | Leituras erradas | Abstenções | Falhas | Distância de edição | Mediana (ms) | p95 (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FastPlateOCR `cct-s-v2` | 1000/1200 | 83,3% (81,1–85,3) | 160 | 40 | 0 | 0,054 | 59,3 | 84,9 |
| RapidOCR PP-OCRv6 small, só reconhecimento | 977/1200 | 81,4% (79,1–83,5) | 178 | 45 | 0 | 0,062 | 35,1 | 50,4 |

IC 95% é o intervalo de confiança de Wilson. Abstenção significa que o leitor
não sugeriu nada, por saída vazia ou confiança abaixo do limiar. A distância
de edição é a soma dos erros dividida pelo total de caracteres. Quanto menor,
melhor.

## O que o resultado não mostra

- Não mede câmera, veículo, portaria ou campus. As imagens já são o recorte da
  placa, então a etapa de encontrar a placa na cena ficou de fora.
- As letras usam a fonte genérica Aileron, não a fonte oficial das placas.
  Nela, `O` e `0` e também `I` e `1` são parecidos. O desempenho com placas
  reais pode ser melhor ou pior.
- A força do desfoque, da inclinação e da pouca luz foi escolhida a olho, antes
  de qualquer leitura. As condições não correspondem a medidas de uma câmera, e
  a diferença entre elas não deve ser generalizada.
- As sequências são sorteadas e não foram consultadas em nenhum registro. Uma
  delas pode coincidir com uma placa existente por acaso.
- Não diz nada sobre tempo de atendimento, erros de digitação ou confiança das
  pessoas no sistema.
- O intervalo de confiança cobre só o sorteio destas imagens. Ele não cobre a
  diferença entre desenho e mundo real.

## Resultado por formato e condição

Cada linha tem 150 imagens.

### FastPlateOCR `cct-s-v2`

| Formato | Condição | Acertos | Acerto integral (IC 95%) | Leituras erradas | Abstenções | Falhas | Distância de edição | Mediana (ms) | p95 (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Antigo | Normal | 150/150 | 100,0% (97,5–100,0) | 0 | 0 | 0 | 0,000 | 59,7 | 85,9 |
| Antigo | Pouca luz | 122/150 | 81,3% (74,3–86,8) | 20 | 8 | 0 | 0,074 | 59,3 | 87,8 |
| Antigo | Inclinada | 140/150 | 93,3% (88,2–96,3) | 6 | 4 | 0 | 0,032 | 58,7 | 79,5 |
| Antigo | Desfocada | 121/150 | 80,7% (73,6–86,2) | 23 | 6 | 0 | 0,062 | 58,3 | 85,9 |
| Mercosul | Normal | 131/150 | 87,3% (81,1–91,7) | 18 | 1 | 0 | 0,025 | 60,0 | 79,3 |
| Mercosul | Pouca luz | 115/150 | 76,7% (69,3–82,7) | 28 | 7 | 0 | 0,074 | 59,3 | 88,2 |
| Mercosul | Inclinada | 108/150 | 72,0% (64,3–78,6) | 32 | 10 | 0 | 0,100 | 59,7 | 81,2 |
| Mercosul | Desfocada | 113/150 | 75,3% (67,9–81,5) | 33 | 4 | 0 | 0,061 | 60,1 | 87,3 |

### RapidOCR PP-OCRv6 small, só reconhecimento

| Formato | Condição | Acertos | Acerto integral (IC 95%) | Leituras erradas | Abstenções | Falhas | Distância de edição | Mediana (ms) | p95 (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Antigo | Normal | 137/150 | 91,3% (85,7–94,9) | 11 | 2 | 0 | 0,026 | 35,5 | 53,7 |
| Antigo | Pouca luz | 129/150 | 86,0% (79,5–90,7) | 11 | 10 | 0 | 0,079 | 34,9 | 51,0 |
| Antigo | Inclinada | 119/150 | 79,3% (72,2–85,0) | 17 | 14 | 0 | 0,112 | 34,8 | 47,3 |
| Antigo | Desfocada | 144/150 | 96,0% (91,5–98,2) | 6 | 0 | 0 | 0,008 | 35,3 | 51,1 |
| Mercosul | Normal | 126/150 | 84,0% (77,3–89,0) | 22 | 2 | 0 | 0,037 | 35,4 | 49,6 |
| Mercosul | Pouca luz | 112/150 | 74,7% (67,2–81,0) | 36 | 2 | 0 | 0,054 | 34,8 | 49,7 |
| Mercosul | Inclinada | 88/150 | 58,7% (50,7–66,2) | 47 | 15 | 0 | 0,151 | 35,3 | 50,1 |
| Mercosul | Desfocada | 122/150 | 81,3% (74,3–86,8) | 28 | 0 | 0 | 0,030 | 34,9 | 53,0 |

Nos dois leitores, as placas Mercosul tiveram menos acertos que as antigas em
todas as condições. O FastPlateOCR acertou todas as placas antigas na condição
normal. O RapidOCR teve seu pior resultado nas placas Mercosul inclinadas.

## Como a configuração foi escolhida

Quatro configurações leram 400 imagens de desenvolvimento, com semente
diferente da usada no teste. Para cada uma, o programa escolheu o limiar de
confiança que maximiza acertos menos leituras erradas. Depois ficou a melhor
configuração de cada pacote. A escolha foi registrada em commit antes da
primeira leitura do teste, que rodou uma única vez.

| Configuração | Limiar | Acertos | Leituras erradas | Abstenções | Pontos | Mediana (ms) |
| --- | --- | --- | --- | --- | --- | --- |
| FastPlateOCR `cct-s-v2` | 0,59 | 336/400 | 50 | 14 | 286 | 35,8 |
| FastPlateOCR `cct-xs-v2` | 0,62 | 329/400 | 45 | 26 | 284 | 5,2 |
| RapidOCR PP-OCRv6 small, só reconhecimento | 0,89 | 314/400 | 68 | 18 | 246 | 30,4 |
| RapidOCR PP-OCRv6 small, detecção de texto e reconhecimento | 0,94 | 206/400 | 27 | 167 | 179 | 680,9 |

A diferença entre os dois modelos da FastPlateOCR foi de dois pontos em 400
imagens, e o menor foi cerca de sete vezes mais rápido. A regra definida antes
não considerava velocidade, por isso o maior seguiu para o teste. Vale incluir
o menor em um próximo ensaio.

O limiar ajudou pouco. No teste, o do FastPlateOCR evitou 19 leituras erradas e
descartou 21 corretas. O do RapidOCR evitou 25 erradas e descartou 20 corretas.

No desenvolvimento, as trocas mais comuns foram `6` lido como `8` na
FastPlateOCR e `O` ou `Q` lidos como `0` e `I` lido como `1` no RapidOCR. As
contagens completas estão em [development.json](results/development.json).
Nenhuma correção pela posição da letra ou do número foi aplicada.

## Condições de execução

| Item | Valor |
| --- | --- |
| Processador | AMD Ryzen 7 7735HS, 16 processadores lógicos, somente CPU |
| Sistema | Windows, Python 3.11.8 |
| Execução | Um processo, uma imagem por vez, uma thread no ONNX Runtime e no OpenCV |
| Aquecimento | 24 imagens separadas, fora da medição |
| Tempo medido | Da imagem em memória ao texto, incluindo o preparo da imagem |
| Pacotes | fast-plate-ocr 1.1.0, rapidocr 3.10.1, onnxruntime 1.32.0, numpy 2.4.6, opencv-python-headless 5.1.0.95, pillow 13.0.0 |
| Desenvolvimento | Semente 1033, 50 imagens por formato e condição |
| Teste | Semente 2033, 150 imagens por formato e condição |

O computador estava em uso normal durante as medições. A mediana do mesmo
modelo da FastPlateOCR foi de 35,8 ms no desenvolvimento e de 59,3 ms no
teste. Trate os tempos como ordem de grandeza. Eles não servem para comparar a
velocidade dos leitores com precisão.

O RapidOCR trata alguns erros internos como saída vazia. Eles seriam contados
como abstenção, e não como falha.

O SHA-256 dos modelos e o das imagens estão em [test.json](results/test.json).
As imagens podem mudar com outra versão do Pillow, e o SHA-256 permite notar
isso. Os comandos estão no [README](README.md). As licenças de código, pesos e
fonte estão na
[página de procedência](../../docs/research/alpr-data-provenance.md).

## O que falta na #1033

- Avaliar o sistema completo, com a etapa que encontra a placa na cena.
- Avaliar com as bases RodoSol-ALPR e UFPR-ALPR, depois da autorização dos
  autores.
- Repetir a medição de tempo em um computador dedicado ao ensaio.
