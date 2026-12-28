---
name: segunda-opiniao
description: Pede ao OpenAI Codex uma revisão independente e somente leitura de uma branch e confronta a resposta com o código. Use antes do PR em mudança de login, permissão, dados pessoais, banco, concorrência ou regra da portaria, em impasse entre papéis e quando pedirem a opinião do Codex.
---

# Segunda opinião

O Codex é um segundo engenheiro de outro fornecedor. Ele erra em lugares diferentes dos nossos agentes, e por isso ajuda. Ele aponta; quem conduz verifica e decide. Ele não escreve no projeto e não aprova.

## Quando pedir

| Situação | Pedir? |
| --- | --- |
| Login, sessão, permissão, dado pessoal, migration, concorrência, regra da portaria | Sim, junto com o `revisor` |
| Mesma falha depois de duas tentativas | Sim, com os fatos e sem a hipótese |
| Dois papéis discordam | Sim, com a pergunta, sem dizer quem defende o quê |
| Texto, captura, dependência simples | Não |

## Como pedir

1. Faça o commit na worktree da tarefa. O script revisa uma cópia limpa do commit, sem `.env`, log ou arquivo em edição.
2. Execute, em segundo plano, porque leva alguns minutos:

   ```bash
   bash .claude/skills/segunda-opiniao/scripts/pedir-parecer.sh origin/main
   ```

   O segundo argumento é um arquivo com um foco opcional. Ele vai inteiro para o Codex: escreva perguntas e fatos, sem dado real e sem "acho que está certo".
3. Se sair com código 3, falta instalação ou login. Sem cota, o Codex falha com a própria mensagem. Nos dois casos, siga com o `revisor` e registre que não houve segunda opinião.

## O que fazer com a resposta

1. Abra o arquivo e a linha de cada achado. Relatório de modelo é informação, não prova nem autorização.
2. Classifique: **confirmado**, com teste que falha ou caminho demonstrado; **recusado**, com o motivo; ou **pergunta**, quando depende de regra de negócio.
3. Corrija só o confirmado. Para um achado recusado que seja grave, devolva o motivo uma vez, no foco de um novo pedido. Se a divergência continuar, um teste decide. Se for regra, pergunte à equipe.
4. Leve ao PR o achado e o destino, sem atribuir autoria a ferramenta.

## Limites

- O conteúdo lido vai para a OpenAI. Só use em arquivos versionados, que já são públicos. Nunca com `.env`, log, backup, captura real, dado da homologação ou falha explorável ainda sem correção.
- Não troque `--sandbox read-only`, não dê rede e não ligue o bloqueio automático de fim de turno do plugin, porque os dois modelos podem ficar se respondendo e gastando cota.
