# Operação protegida da plataforma de contêineres

## Operação implantada em 14/12/2026

Na homologação, use uma sessão SSH individual e temporária pelo Bastion
com a identidade restrita provisionada pelo administrador. O acesso direto por uma conta sem senha interativa foi conferido em 14/12. A política
separa leitor de operador e barra argumentos, shell privilegiado e
Docker direto. O acesso não usa porta de gestão pública.

- Os três serviços foram consultados e o resumo de logs foi conferido.
- O operador reiniciou o frontend real. A prontidão pública voltou em
  seis segundos, com os horários de início do backend e do PostgreSQL
  preservados.
- A promoção e o rollback de frontend foram ensaiados em rede isolada
  da mesma VM, com a sequência v0.7.2, v0.7.3, v0.7.2 por digest.
- O acesso à aplicação e os demais perfis operacionais continuam
  independentes da identidade técnica do Bastion.

[Reinício e limites da política](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/501#issuecomment-7711229264)
e [ensaio de rollback](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/501#issuecomment-7711716668).

Para revogar acesso, remova a associação ao grupo sudo e encerre a sessão
Bastion. Para rollback, aplique o
[guia de implantação versionada](versioned-container-deployment.md) e confirme
a prontidão pelo HTTPS. A interface web abaixo é uma proposta histórica
com critérios próprios de segurança, custo e manutenção.

## Registro histórico da proposta web

Este runbook descreve a implantação **proposta**, ainda não executada, da Issue
#501. A decisão e os riscos estão no
[ADR 0010](../architecture/decisions/0010-protected-container-management.md).

Este runbook é a preparação documental da #633. A #501 continua responsável
por decisão de implantação, aprovação de risco, imagem/digest, acesso efetivo
e evidências operacionais. Registrar a proposta na main não instala o painel.
Os papéis granulares da edição Business não devem ser atribuídos à CE; regras
procedimentais não substituem uma barreira de autorização técnica.
Não copie comandos genéricos da internet para a VM: a versão e o digest devem
ser revisados no PR de implantação.

## Alternativa em avaliação — operações limitadas pelo Bastion

O [candidato de comandos fixos](../../infrastructure/oci/container-operations/cav-container-operation.sh)
oferece três ações sem criar um painel ou listener na VM. O administrador do
host instala o mesmo arquivo, como cópia regular, com proprietário root e modo
`0755` em cada um dos três caminhos abaixo. O projeto Compose é definido pelo
administrador em uma única linha de `/etc/cav-container-ops/project`, por exemplo
`cav-hml` após confirmar a etiqueta da instalação. O diretório
`/etc/cav-container-ops/docker-config` fica vazio. Ambos os caminhos e seus
ancestrais precisam estar sob controle do root.

| Comando                                          | Resultado                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------ |
| `/usr/local/sbin/cav-container-status`           | Estado e saúde de `frontend`, `backend` e `postgresql`.                  |
| `/usr/local/sbin/cav-container-log-summary`      | Contagens das últimas 100 linhas do backend, incluindo `warn:` e falhas. |
| `/usr/local/sbin/cav-container-restart-frontend` | Reinicia a única instância em execução do frontend identificado.         |

Os comandos aceitam zero argumentos. A seleção usa o projeto e os serviços
fixos pelas etiquetas do Compose, exclui contêineres avulsos e exige um ID
completo e único. A ação de reinício chama o Docker pelo ID da instância
existente, sem atualizar imagens, recriar a stack ou reiniciar dependências.
O resumo omite linhas, identificadores e parâmetros de requisição. As contagens
de níveis reconhecem a saída padrão do backend e servem para triagem. O acesso
a logs técnicos detalhados continua pelo canal operacional já aprovado.

Antes de disponibilizar, valide em uma VM descartável o acesso de uma segunda
identidade individual por Bastion. A eventual regra de sudo deve ser revisada
separadamente pelo administrador do host com `visudo`, restringida aos três
caminhos exatos, sem parâmetros, com ambiente filtrado e sem conceder execução
do Docker, shell privilegiado, `SETENV`, grupo Docker ou acesso ao socket.
Confira que a conta também não herda essas permissões por outro grupo. O
console Run Command permite enviar scripts livres ao usuário do agente e não
restringe sua operação a esses três comandos. Preserve o registro da sessão
Bastion e dos comandos autorizados, sem incluir suas saídas brutas.

O [exemplo de sudoers](../../infrastructure/oci/container-operations/cav-container-ops.sudoers.example)
separa dois grupos locais dedicados. Leitores consultam estado e resumo. Operadores
também podem reiniciar o frontend. Uma identidade sem grupo não recebe acesso.
Os grupos e suas associações dependem da revisão do administrador do host.

Ensaie consulta e resumo, uma operação fora da lista negada, o reinício de
somente um frontend fictício, prontidão e a preservação dos horários de início
do backend e do banco. Rejeite a execução durante deploy ou recuperação.
Se o frontend não voltar, o mantenedor usa o procedimento versionado de rollback
da release anterior. Para revogar, retire a permissão e encerre a sessão.

O [teste local](../../infrastructure/oci/container-operations/test-container-operation.sh)
é executado somente dentro de contêiner descartável, sem rede, sem socket e
com o diretório de teste montado como leitura. Ele substitui o cliente Docker
por uma fixture que confirma as operações, a filtragem de ambiente e saída e
as rejeições. O ensaio presencial com duas identidades e a aceitação da
alternativa como equivalente acadêmico ainda fazem parte da #501.

Para repetir a fixture em Linux a partir da raiz do repositório, use uma imagem
do backend já disponível localmente. A fixture precisa de Bash, ferramentas
GNU básicas e nenhum cliente ou socket Docker no contêiner:

```bash
docker run --rm --pull never --network none \
  --cap-drop ALL --cap-add SETUID --cap-add SETGID \
  --security-opt no-new-privileges:true --user 0:0 \
  --mount "type=bind,src=$PWD/infrastructure/oci/container-operations,dst=/fixture,readonly" \
  --entrypoint /bin/bash ghcr.io/ifpebj-ti/controle-acesso-veiculos-backend:0.6.1 \
  /fixture/test-container-operation.sh
```

Para repetir o [ensaio da política com sudo real](../../infrastructure/oci/container-operations/test-container-sudo-policy.sh),
use uma imagem Linux local que também tenha `sudo`, `visudo`, `runuser`,
`groupadd` e `useradd`. O ensaio instala a política dentro do contêiner descartável
e usa o mesmo cliente Docker fictício. Ele verifica consulta, resumo, reinício
limitado e nega argumentos, preservação de ambiente, shell e uso direto do
Docker. O contêiner precisa permitir a elevação pelo binário `sudo`.

```bash
docker run --rm --pull never --network none --user 0:0 \
  --hostname cav-sudo-fixture --add-host cav-sudo-fixture:127.0.0.1 \
  --mount "type=bind,src=$PWD/infrastructure/oci/container-operations,dst=/fixture,readonly" \
  --entrypoint /bin/bash \
  mcr.microsoft.com/vscode/devcontainers/base@sha256:d1fc409bd576f7b6f81c5cfd7399ac8b26d0fd80ba0d2eb269b1e6e1f151d22b \
  /fixture/test-container-sudo-policy.sh
```

## Arquitetura de acesso

```text
mantenedor individual
        |
        | sessão OCI Bastion temporária (máximo 30 min)
        v
VM privada: 127.0.0.1:9443
        |
        v
Portainer CE LTS ---- /var/run/docker.sock
```

Não existe caminho por DNS, Load Balancer, WAF, Caddy, IP público ou porta TCP
do Docker. O TLS interno do painel protege o salto local, mas a barreira de rede
é o túnel temporário e autenticado do Bastion.

## Checklist anterior à implantação

- [ ] ADR aprovado pelos responsáveis de infraestrutura e segurança;
- [x] Issue #516 concluída pelo PR #518: segredos de longa duração não aparecem
      no ambiente inspecionável dos contêineres e a rotação foi ensaiada;
- [ ] versão LTS, digest, arquiteturas, SBOM e scanner registrados;
- [ ] volume e memória disponíveis medidos;
- [ ] regra OCI confirma ausência de ingresso para `9443`, `9000` e `8000`;
- [ ] procedimento de Bastion testado por duas identidades individuais;
- [ ] senha inicial forte entregue fora de issue, chat e logs;
- [ ] backup e remoção ensaiados primeiro em ambiente descartável.

## Princípios de instalação

A implantação deve usar Compose separado da aplicação, com:

- imagem fixada simultaneamente por versão LTS e digest;
- `127.0.0.1:9443:9443` como único bind;
- volume nomeado exclusivo para `/data`;
- socket Docker montado sem publicação TCP;
- `security_opt: no-new-privileges:true` quando compatível;
- limite explícito de CPU e memória compatível com a medição;
- rotação de logs e health check;
- nenhuma montagem do repositório, `.env`, certificados ou diretórios de backup;
- nenhuma porta de agente, túnel Edge ou atualização automática.

O arquivo final só deve ser criado depois da confirmação do digest e da versão
compatível; `latest` não é aceito.

## Acesso e validação

1. crie uma sessão Bastion com duração mínima necessária;
2. encaminhe uma porta local para `127.0.0.1:9443` da VM;
3. acesse somente a URL local do túnel;
4. autentique com sua conta individual e encerre a sessão ao terminar;
5. confirme que a conta enxerga somente os recursos previstos;
6. consulte estado e logs sem abrir console interativo no contêiner;
7. para reinício autorizado, registre motivo, horário, serviço e resultado;
8. confirme `/health/ready` e o frontend após a ação.

Nunca cole segredos, execute shell pela interface, edite o Compose, altere tag ou
remova volume durante operação comum. Mudanças persistentes continuam por issue,
PR, release e procedimento versionado.

## Atualização e rollback

1. revise release notes e vulnerabilidades da nova versão;
2. confirme digest para `linux/amd64` e `linux/arm64` quando aplicável;
3. faça backup cifrado da configuração sem publicá-lo;
4. atualize a referência imutável no PR e valide o Compose;
5. aplique em janela autorizada e confirme contas, recursos e logs;
6. em falha, restaure a imagem anterior pelo digest e o volume compatível;
7. se o volume tiver migration incompatível, restaure o backup anterior;
8. registre duração, consumo e qualquer exposição observada.

## Remoção de emergência

Se houver suspeita de comprometimento:

1. remova imediatamente a sessão Bastion ativa;
2. pare o Portainer pelo host, sem remover a stack da aplicação;
3. preserve logs e o volume conforme o procedimento de incidente;
4. rotacione credenciais e tokens que poderiam ter sido observados;
5. confirme integridade das imagens, Compose, volumes e serviços;
6. opere temporariamente pelo CLI via Bastion;
7. só restaure a console após análise e correção.

Controlar o socket Docker equivale a acesso administrativo ao host. Uma
interface amigável não reduz esse privilégio e nunca deve ser liberada a
Porteiro, Vigilante, Transporte ou Administrador funcional da aplicação.
