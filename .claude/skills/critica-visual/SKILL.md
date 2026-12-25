---
name: critica-visual
description: Critérios para julgar se uma tela do DAT parece genérica ou feita por IA e se ajuda a tarefa. Use ao criar, redesenhar ou revisar interface, junto com as capturas de testar-tela.
---

# Crítica visual

Olhe a captura por cinco segundos. Você precisa saber em que tela está, qual é a próxima ação e o que está errado, se algo estiver.

## Sinais de tela genérica

- Rótulo em MAIÚSCULAS espaçadas acima de cada título.
- Tudo dentro de cartões iguais, com o mesmo raio, borda e sombra. Cartão dentro de cartão.
- Ícone decorativo ao lado de todo título. Selo em formato de pílula para informação comum.
- Gradiente, brilho ou animação que não informa nada.
- Título, subtítulo e texto de ajuda dizendo a mesma coisa.
- Número grande com legenda pequena sem uso para quem está na tela.
- Texto que elogia ou explica o sistema em vez de orientar a ação.

Um sinal isolado pode ter motivo. Para cada um, pergunte: se eu tirar, a pessoa perde o quê? Se nada, tire.

## O que uma tela da portaria precisa ter

- Uma ação principal, visível sem rolar no celular.
- Agrupamento por espaço e alinhamento. Borda só onde separa coisas diferentes.
- Dado que se compara, como placa e hora, com destaque e alinhado. O resto mais discreto.
- O mesmo nome para a mesma ação no botão, na mensagem e no histórico.
- Nenhum campo pedindo o que o sistema já sabe. Campo opcional recolhido ou depois do obrigatório.
- Estado mostrado por texto e forma, não só por cor.

## Limites

Use os tokens de `docs/development/frontend-design-tokens.md` e a identidade do IFPE. Não troque fonte, paleta ou biblioteca em uma tela só. Densidade ajuda quem usa o dia todo: espaço vazio não é qualidade por si.

O plugin `frontend-design` serve de repertório para telas novas. Aqui, tarefa rápida e consistência valem mais que ousadia visual.
