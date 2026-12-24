# E0 • Piloto técnico de recuperação dos controles

A rodada ocorreu na noite de 22/12/2026 (UTC−3), já 23/12 em UTC. O arquivo `pilot.json` registra a consulta do protocolo v0.6 (Quadro 5 e fragmento de PubMed), uma variação exploratória e os retornos de metadados públicos. Nenhum PDF acompanha o piloto.

## Como repetir

Na raiz, com Python 3.11, execute os testes locais e, separadamente, a consulta com internet. Salve a nova saída com outro nome para preservar o histórico.

```sh
python -B -m unittest discover -s research/e0
python -B research/e0/controls.py
```

1. Verificar os oito DOI na [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/). As consultas retornaram quatro controles por frente, sem DOI repetido. O campo de título é o primeiro valor do registro, sem subtítulo separado. A Crossref serve à conferência bibliográfica, sem substituir as bases de busca.
2. Para R2, consultar cada DOI separadamente no [PubMed via ESearch](https://www.ncbi.nlm.nih.gov/books/NBK25499/). [Alberdi](https://pubmed.ncbi.nlm.nih.gov/15354301/) e [Dratsch](https://pubmed.ncbi.nlm.nih.gov/37129490/) retornaram identificadores. Buçinca e Vasconcelos tiveram retorno vazio com aviso de frase ausente. Conferir por título antes de concluir sobre indexação.
3. Verificar cada controle localizado por interseção da consulta com o PMID, sem depender da ordem dos primeiros resultados. O fragmento original retornou 164 registros e a expansão com detecção assistida em mamografia retornou 165. Ambos recuperaram os dois controles localizados. As consultas se sobrepõem e os totais não devem ser somados. A expansão não mostrou ganho nos controles avaliados.

## Próximas decisões

A consulta piloto de PubMed não aplica limites de idioma ou data. A revisão completa ainda precisa de expressões adaptadas e controle por termos nas demais bases, exportação dos registros, deduplicação por frente e conferência manual de relatórios sobrepostos. Os totais acima não correspondem a artigos elegíveis.

Para a calibração, sortear com semente registrada 50 registros únicos por frente ou todo o universo se menor. Coletar votos independentes, preservar a tabela de divergências antes do consenso e calcular concordância bruta, kappa e PABAK segundo o protocolo. Revisar critérios se necessário. Antes da busca definitiva, aprovar autoria e preparar o depósito OSF com protocolo, estratégias, ficha de extração e regras de decisão. O pré-registro experimental é separado.
