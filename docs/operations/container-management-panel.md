# Painel visual dos contêineres da homologação

Este runbook descreve o painel **Dockhand somente leitura** implantado na VM da
homologação OCI em 14/12/2026 (Issue #501, [ADR 0013](../architecture/decisions/0013-read-only-container-panel.md)).
A única ação de escrita continua sendo o reinício do frontend pela CLI restrita,
descrita em [container-management.md](container-management.md).

## Arquitetura

```text
operador ── sessão individual no OCI Bastion ── túnel SSH local (porta 3900)
                                                   │
VM (sem IP público) ── 127.0.0.1:3900 ── Dockhand ──┘
                                            │ tcp, rede Docker internal
                                   docker-socket-proxy (GET; nega POST/exec/archive)
                                            │ /var/run/docker.sock:ro
                                         Docker Engine
```

Arquivos versionados em `infrastructure/oci/homologation/management/`:

| Arquivo                             | Função                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------- |
| `docker-compose.management.yml`     | Projeto `cav-mgmt`, separado da stack `cav-hml`; imagens por digest.    |
| `socket-proxy.haproxy.cfg.template` | Template oficial do proxy acrescido das negações de arquivo e processo. |
| `bootstrap_dockhand.py`             | Primeiro administrador, autenticação e ambiente, com senha via stdin.   |

Na VM, os arquivos ficam em `/opt/cav-management`, com dono `root` e modo `0644`.

## Acesso do operador

1. Abra uma sessão SSH gerenciada no Bastion para a **sua** identidade local de
   operação, com TTL de até 30 minutos. A regra de rede do Bastion deve conter
   apenas o seu /32, e somente durante a sessão.
2. Abra o túnel local, sem shell interativo:

   ```bash
   ssh -N -L 3900:127.0.0.1:3900 <identidade>@<ip-privado-da-vm> \
     -o ProxyCommand='ssh -W %h:%p -p 22 <sessão>@host.bastion.sa-saopaulo-1.oci.oraclecloud.com'
   ```

3. Acesse `http://127.0.0.1:3900` no navegador local e entre com a sua conta do
   Dockhand. A sessão expira em 1 hora.
4. Ao terminar, encerre o túnel, apague a sessão do Bastion e retire o /32.

O túnel trafega dentro do SSH. O painel usa HTTP apenas no loopback das duas
pontas e, por isso, roda com `COOKIE_SECURE=false`.

## O que o painel permite

| Permitido (GET)                               | Negado pelo proxy (HTTP 403)                                        |
| --------------------------------------------- | ------------------------------------------------------------------- |
| Listar contêineres, imagens, redes e volumes  | Iniciar, parar, reiniciar, pausar, remover ou criar contêineres     |
| Ver estado, saúde e rótulos na listagem       | `exec`, terminal, `attach` e WebSocket de console                   |
| Processos (`top`)                             | Ler, baixar ou enviar arquivos (`archive`), `export` de contêiner   |
| Logs e inspeção, somente com `DENY_INSPECT=0` | Inspeção (`/containers/{id}/json`) enquanto `DENY_INSPECT=1`        |
| Ver CPU, memória e rede (`stats`)             | `docker save` (`/images/get`), build, pull, plugins, swarm, secrets |
| Eventos do Docker                             | `/system` (df/prune) e qualquer método diferente de GET             |

Para reiniciar o frontend, use `sudo /usr/local/sbin/cav-container-restart-frontend`
na mesma sessão individual. O painel mostra o resultado em seguida.

### Inspeção e logs (`DENY_INSPECT`)

Por padrão, o proxy também nega `GET /containers/{id}/json`, que devolve as
variáveis de ambiente. Nesse modo, o painel mostra lista, estado, saúde,
estatísticas e processos. A tela de logs do Dockhand fica indisponível, porque
ela depende da inspeção. Use o resumo de logs da CLI restrita.

Para liberar a inspeção e a tela de logs, faça a auditoria abaixo. Ela imprime
somente nomes de variáveis e o tipo do valor:

```bash
for c in $(sudo docker ps --format '{{.Names}}'); do
  sudo docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$c" |
    python3 -c 'import re,sys
c=sys.argv[1]
for l in sys.stdin:
  k,_,v=l.strip().partition("=")
  if k and re.search(r"PASS|SECRET|KEY|TOKEN|CONNECTION|PWD|CREDENTIAL",k,re.I):
    print(c,k,"caminho" if v.startswith("/") else "VALOR-LITERAL")' "$c"
done
```

Libere somente se nenhuma linha mostrar `VALOR-LITERAL`:

```bash
sudo CAV_MGMT_DENY_INSPECT=0 docker compose -p cav-mgmt \
  -f docker-compose.management.yml up -d --force-recreate docker-socket-proxy
```

Em 14/12/2026, a auditoria encontrou `POSTGRES_PASSWORD` literal no contêiner
PostgreSQL, herdado de uma criação anterior ao uso de `_FILE`. A inspeção
permanece negada até a recriação desse contêiner, prevista na #312.

## Implantação e atualização (administrador do host)

```bash
sudo install -d -o root -g root -m 0755 /opt/cav-management
# copiar os três arquivos versionados, conferindo o SHA-256 com o commit revisado
cd /opt/cav-management
sudo docker compose -p cav-mgmt -f docker-compose.management.yml pull
sudo docker compose -p cav-mgmt -f docker-compose.management.yml up -d
# imediatamente após o primeiro up, fechar a janela sem autenticação:
sudo python3 -I -B bootstrap_dockhand.py --username <identidade> < <arquivo-de-senha-local>
```

O bootstrap:

- aceita somente URL HTTP de loopback;
- lê a senha do stdin, com no mínimo 16 caracteres;
- não grava nem imprime a senha;
- recusa execução quando a autenticação já está ativa.

A senha inicial é gerada na estação do titular e enviada somente pelo stdin do
SSH. Troque-a no primeiro acesso, pelo perfil do Dockhand. Para criar uma
segunda conta individual, use o menu de usuários do painel. Contas
compartilhadas não são permitidas.

Ao atualizar um digest, faça antes:

1. Varredura com o Trivy (HIGH/CRITICAL corrigível = bloqueio).
2. Comparação do template do proxy com o template oficial do novo digest.
3. Testes offline em `infrastructure/oci/homologation/scripts/tests/test_management_panel.py`.
4. Repetição da matriz de verificação abaixo.

## Verificação

Execute na VM e registre somente os códigos de resposta:

| Verificação                                                       | Esperado   |
| ----------------------------------------------------------------- | ---------- |
| `ss -ltn` contém `127.0.0.1:3900` e não contém `:2375`            | sim        |
| `GET /containers/json` pelo proxy                                 | 200        |
| `GET /containers/<id>/archive?path=/run/secrets` pelo proxy       | 403        |
| `GET /containers/<id>/json` pelo proxy com `DENY_INSPECT=1`       | 403        |
| `GET /CONTAINERS/<id>/%61rchive` e `/containers/%2e%2e/...`       | 403        |
| `POST /containers/create` e `POST` em ID inexistente              | 403        |
| `GET /api/containers` do painel sem sessão                        | 401        |
| `StartedAt` de frontend, backend e PostgreSQL antes e depois      | inalterado |
| Prontidão pública `https://dat.ernandescosta.me/api/health/ready` | 200        |

Não teste ações de escrita contra os contêineres da aplicação: use IDs
inexistentes ou um contêiner fictício.

## Rollback e remoção

```bash
cd /opt/cav-management
sudo docker compose -p cav-mgmt -f docker-compose.management.yml down      # mantém contas
sudo docker compose -p cav-mgmt -f docker-compose.management.yml down -v   # remove contas
```

Nenhum dos dois comandos altera o projeto `cav-hml`. Depois de remover, confirme
que a porta 3900 não está mais em escuta.

## Resposta a incidentes

- **Suspeita de conta comprometida:** pare o painel com `down`, revise o
  registro das sessões do Bastion, recrie o volume e repita o bootstrap com
  nova senha.
- **Proxy aceitando uma rota que deveria negar:** pare o painel e reabra a #501
  com a rota e o código observados, sem incluir conteúdo da resposta.
- **Consumo:** o limite é de 384 MiB para o Dockhand e 64 MiB para o proxy. Em
  14/12/2026, o uso medido foi de cerca de 100 MiB e 25 MiB, com 4,6 GB livres
  na VM.
