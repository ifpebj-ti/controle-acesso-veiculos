# E1 • Leitura de placas em CPU

Esta pasta tem duas partes. `benchmark.py` calcula métricas a partir de
observações já registradas. `generate_plates.py` e `run_ocr.py` produzem um
ensaio com placas fictícias desenhadas por programa. O resultado desse
ensaio está em [RESULTS.md](RESULTS.md).

## Conferir os cálculos

Execute em `research/e1` com Python 3.11. Os testes do gerador precisam do
Pillow e são ignorados quando ele não está instalado. Os leitores de OCR não
são necessários.

```sh
python -m unittest
python benchmark.py synthetic.jsonl
```

O arquivo `synthetic.jsonl` tem cinco observações inventadas, com latências
atribuídas. Ele verifica o cálculo e não mede nenhum leitor.

## Repetir o ensaio sintético

Crie o ambiente virtual, os modelos e as observações fora do repositório. O
código funciona sem rede depois que os modelos são baixados.

```sh
python -m venv ../../../venv-ocr
# Ative o ambiente antes de continuar.
python -m pip install -r requirements.txt
python run_ocr.py develop --models-dir PASTA_MODELOS --out development-novo.json
python run_ocr.py test --frozen development-novo.json --models-dir PASTA_MODELOS \
  --observations-dir PASTA_OBSERVACOES --out test-novo.json
```

Para usar a configuração já congelada, passe
`--frozen results/development.json`. O programa não substitui um resultado
existente, exige as mesmas versões de pacotes e confere o SHA-256 de cada
modelo. Para ver as imagens, use
`python generate_plates.py --seed 7 --out PASTA_IMAGENS`. Não versione as
imagens.

O Pillow 13.0.0 tem uma falha sem versão corrigida em 25/12/2026
([GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9)),
que derruba o processo em divisões do `ImageMath`; o código desta pasta não usa
esse módulo e só processa imagens que ele mesmo desenha.

## Formato das observações

Cada linha é uma tentativa de um único leitor. Use um arquivo por leitor e
configuração, com fonte, condição, placa esperada, texto lido, estado e
latência em milissegundos.

- Remova apenas separadores do texto lido, sem corrigir caracteres errados.
  Um caractere fora de A–Z e 0–9 vira `?` e continua contando como erro.
- Saída vazia ou abaixo do limiar é abstenção. Falha técnica é outro estado.
  Nos dois casos a previsão é nula, e a linha permanece no arquivo.
- A latência vai até o retorno ou até a falha.

## Métricas

- O acerto integral divide as placas lidas sem nenhum erro por todas as
  tentativas. O intervalo de 95% usa o método de Wilson.
- A distância de edição soma inserções, remoções e trocas e divide pelo total
  de caracteres esperados. Abstenção e falha contam como sete caracteres
  perdidos. O valor pode passar de 1 se o leitor inserir muitos caracteres.
- A latência usa mediana e percentil 95 pelo posto mais próximo, incluindo
  as tentativas malsucedidas.

O programa emite somente agregados por fonte, formato e condição. Mantenha
registros com placas reais fora do repositório e cumpra os
[termos das bases](../../docs/research/alpr-data-provenance.md). Compare
leitura de recorte e sistema completo em ensaios separados. O catálogo de
confusões vem só do conjunto de desenvolvimento.
