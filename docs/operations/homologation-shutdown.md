# Desligamento da homologação

Procedimento para encerrar o ambiente da OCI sem perder dados nem deixar cobrança. Foi
escrito em 28/12/2026 e **ainda não foi ensaiado nem revisado por uma segunda pessoa**.

## Quem decide

José Ernandes é titular da conta e autoriza cada etapa. Quem executa não decide sozinho. A
exclusão definitiva precisa de uma segunda pessoa da equipe conferindo a lista.

## Pausa, com volta possível

Use quando o ambiente fica parado por um tempo.

1. Avise quem usa o site e registre a data.
2. Confira que não há veículo nem viagem em aberto.
3. Pare frontend e API, para ninguém gravar depois da cópia.
4. Execute o backup protegido e confirme o resultado, como no
   [guia de implantação](versioned-container-deployment.md). Mantenha o PostgreSQL até o
   último envio do WAL.
5. Pare a VM.

Disco, balanceador, NAT, bucket e chaves podem continuar gerando custo com a VM parada.
Confira a análise de custos no dia seguinte. O temporizador do certificado não roda com a VM
parada, então a renovação precisa ser conferida na volta.

## Encerramento definitivo

Use no fim do projeto ou na mudança para o ambiente institucional.

1. Registre a decisão, o motivo e o destino dos dados. A
   [política de retenção](data-retention-and-continuity.md) continua valendo: desligar o
   servidor não encerra a guarda.
2. Pare frontend e API. Uma entrada aceita depois do início do backup ficaria fora da cópia
   final.
3. Faça o backup final e **restaure-o em um ambiente isolado** antes de apagar qualquer
   coisa. Compare as contagens com o banco parado.
4. Leve a cópia final para um destino durável aprovado pelo responsável pelo processo, com o
   que a restauração exige: a cópia cifrada, o acesso à chave e o certificado do key ring.
   **O bucket de backup não serve como destino final:** ele apaga os objetos depois de 36
   dias, e a guarda dos registros é de cinco anos. Confirme a restauração a partir do novo
   destino.
5. Revogue o cliente Google da homologação, os tokens do DNS e os acessos do Bastion.
6. Retire o registro DNS e só depois o balanceador e o WAF, para o nome não apontar para um
   endereço de outra pessoa.
7. Encerre a VM. Trate o volume de inicialização à parte, porque ele pode ser preservado.
8. **Mantenha a chave do Vault** enquanto existir cópia cifrada com ela. Agendar a exclusão da
   chave torna as cópias ilegíveis.
9. Procure recursos restantes no compartimento: volumes, endereços IP, NAT, logs, APM,
   alarmes, tópicos e políticas.

Não use `terraform destroy`. O pacote do Resource Manager diverge do ambiente real e pode
apagar ou recriar o que não representa.

## Conferência

- O nome público não responde e não resolve para um endereço antigo.
- As restaurações dos passos 3 e 4 têm data, contagens e responsável registrados.
- A análise de custos do mês seguinte mostra só o que foi mantido de propósito.
- Os alertas de orçamento continuam ativos até essa conferência.
