# E1 — origem e separação das bases de placas

O E1 é uma avaliação técnica isolada do DAT. O uso de cada base fica
condicionado à autorização correspondente. Registre o termo vigente, quem
recebeu a autorização, as condições de acesso e o prazo aplicável em um
local privado. A tabela abaixo registra a origem pública das condições.

| Fonte                                                                | Papel no E1                                         | Condição de uso                                                                                                                                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [RodoSol-ALPR](https://github.com/raysonlaroca/rodosol-alpr-dataset) | Base principal, com placas antigas e Mercosul       | Solicitar pelo endereço institucional, com o [termo dos autores](https://github.com/raysonlaroca/rodosol-alpr-dataset/blob/main/pdfs/license-agreement.pdf) preenchido. Uso acadêmico não comercial. |
| [UFPR-ALPR](https://github.com/raysonlaroca/ufpr-alpr-dataset)       | Base complementar, somente placas do padrão antigo  | Solicitar por e-mail institucional, conforme o [termo do laboratório](https://github.com/raysonlaroca/ufpr-alpr-dataset/blob/master/license-agreement.md). Uso acadêmico não comercial.              |
| Cenas sintéticas próprias                                            | Verificação inicial e condições pouco representadas | Gerar placas fictícias. Registrar gerador, versão, parâmetros e sementes. Relatar esses resultados separadamente.                                                                                    |

Os termos das duas bases proíbem redistribuir e também modificar o
conjunto, no todo ou em parte, sem permissão expressa dos autores. Peça
essa permissão antes de salvar recortes, imagens escurecidas ou qualquer
outra transformação. Não redistribua as bases nem versões derivadas.
Publique métricas agregadas. Mantenha imagens do campus e dados
operacionais fora do E1. O E2 usa apenas cenas sintéticas e padrões
agregados de confusão, sem reproduzir uma placa real.

## Separação e prevenção de vazamento

1. Registre a versão das bases e os identificadores internos de imagens em
   um manifesto restrito. Deduplicate arquivos exatos e agrupe sequências
   e quase duplicatas pelo veículo ou pela mesma placa.
2. Preserve divisões oficiais se esses grupos permanecerem inteiros.
   Registre sobreposições e qualquer nova divisão, com semente e contagens
   por base e formato. Compare grupos entre desenvolvimento e teste e,
   quando possível, entre as duas bases. Mantenha identificadores fora dos
   relatórios públicos.
3. Selecione modelo, pesos, limiar e catálogo agregado de erros no
   desenvolvimento. Congele a configuração antes de avaliar o teste.
   Verifique se os dados ou pesos de treinamento já incorporavam segmentos
   das bases. Registre origem desconhecida como limitação de validade.
4. Fixe por candidato a versão do código e a origem exata dos pesos, sua
   licença, seus dados de treinamento declarados e os termos de execução e
   redistribuição. A licença de [FastALPR](https://github.com/ankandrew/fast-alpr)
   cobre o código do repositório. Confira separadamente os artefatos
   instalados para o detector e o OCR, inclusive os de
   [FastPlateOCR](https://github.com/ankandrew/fast-plate-ocr).
5. Se o acesso ou a licença não puder ser confirmado, execute apenas a
   preparação técnica com cenas sintéticas e declare o limite de
   generalização. Não contabilize licença pendente como autorização.

A metodologia de separação deve considerar o efeito das quase duplicatas
discutido por [Laroca et al. (2023)](https://doi.org/10.1109/IJCNN54540.2023.10191584).

## Licenças verificadas em 24/12/2026

Verificação feita para os componentes usados no
[ensaio sintético em CPU](../../research/e1/RESULTS.md).

| Componente | Licença do código | Licença dos pesos | Dados de treinamento declarados |
| --- | --- | --- | --- |
| FastPlateOCR 1.1.0, modelos `cct-s-v2` e `cct-xs-v2` | [MIT](https://github.com/ankandrew/fast-plate-ocr/blob/master/LICENSE) | MIT, segundo o autor em issues do projeto ([#97](https://github.com/ankandrew/fast-plate-ocr/issues/97), [#98](https://github.com/ankandrew/fast-plate-ocr/issues/98), [#99](https://github.com/ankandrew/fast-plate-ocr/issues/99)). O README e a página de download ainda não dizem isso. O autor prometeu incluir ([#109](https://github.com/ankandrew/fast-plate-ocr/issues/109)). | Coleção privada de cerca de 600 mil placas com rótulos gerados por modelo ([#104](https://github.com/ankandrew/fast-plate-ocr/issues/104)), além de dados sintéticos ([#89](https://github.com/ankandrew/fast-plate-ocr/issues/89)). Perguntado sobre a origem das imagens, o autor não a informou ([#108](https://github.com/ankandrew/fast-plate-ocr/issues/108)). |
| RapidOCR 3.10.1, modelos PP-OCRv6 small | [Apache-2.0](https://github.com/RapidAI/RapidOCR/blob/main/LICENSE) | [Apache-2.0](https://github.com/RapidAI/RapidOCR/blob/main/python/MODEL_LICENSES.md), confirmada nos cartões da PaddlePaddle para [reconhecimento](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx) e [detecção](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx) | O cartão do modelo não lista as bases de treinamento. |
| Fonte Aileron, embutida no Pillow | [MIT-CMU](https://github.com/python-pillow/Pillow/blob/main/LICENSE) para o Pillow | [CC0](https://dotcolon.net/fonts/aileron) para a fonte | Não se aplica. |

Como a origem das imagens da FastPlateOCR é desconhecida, não dá para
descartar que placas da RodoSol-ALPR ou da UFPR-ALPR tenham entrado no
treinamento. O autor afirma que não usou bases existentes (#108). Registre
essa limitação em qualquer comparação com essas bases.

Os pacotes OpenCV e Shapely distribuem bibliotecas LGPL (FFmpeg e GEOS) em
arquivos separados. Nenhum componente AGPL foi usado. Os detectores YOLOv9
da FastALPR ficaram fora do ensaio.

As autorizações de uso e a inspeção das duas bases reais permanecem
pendentes.
