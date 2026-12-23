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

Não redistribua as bases ou as versões derivadas. Se o termo restringir
uma transformação persistida, confirme a permissão antes de fazê-la.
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
As autorizações, a inspeção das bases e a verificação de pesos específicos
permanecem pendentes.
