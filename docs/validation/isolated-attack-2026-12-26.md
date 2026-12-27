# Ataque simulado em ambiente isolado — 26/12/2026

O agente `atacante` (#1125) tentou invadir uma cópia local da `main`, com banco
próprio e contas fictícias. A cópia escutou só em `127.0.0.1` e foi apagada ao fim.
A homologação, a VM e serviços de terceiros não foram alvo.

## O que resistiu

| Tentativa                                                                                         | Resultado                                       |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 64 endpoints, cada um sem sessão, com quatro perfis e com conta em primeiro acesso                | 384 combinações, nenhum acesso indevido         |
| Reuso de sessão encerrada, renovação repetida e falta de CSRF                                     | Negados; a renovação repetida encerra a família |
| SQL, caractere nulo, tipo errado, corpo grande e campos extras                                    | Recusados ou sem efeito                         |
| Duas entradas da mesma placa e duas entradas na última vaga, ao mesmo tempo                       | Só uma aceita                                   |
| Decidir o próprio pedido, conferir a própria linha de papel e remover o único Administrador ativo | Negados                                         |
| Abrir pedido de outra pessoa pelo identificador                                                   | Não encontrado, sem vazar dados                 |
| Descobrir contas pela resposta do login                                                           | Respostas iguais                                |

## O que foi melhorado

- **Origem do cliente.** O proxy repassava à API o endereço do balanceador, então o
  limite de login era dividido entre todas as pessoas. Agora repassa o endereço do
  cliente e ignora o que ele inventar. A CI confere os três caminhos do proxy com
  `infrastructure/security/verify_client_address.sh`.
- **Respostas da API.** Todas proíbem o navegador de adivinhar o tipo do conteúdo, e
  o nome do servidor deixou de ser enviado.

## O que não foi testado

Login Google real, comportamento atrás do balanceador da OCI, infraestrutura da VM e
negação de serviço por volume. A troca de endereço precisa ser conferida na
homologação depois da próxima promoção.
