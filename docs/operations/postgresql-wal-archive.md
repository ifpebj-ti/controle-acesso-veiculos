# Arquivamento contínuo de WAL na homologação

Runbook da [#312](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/312).
A decisão e as alternativas estão no
[ADR 0014](../architecture/decisions/0014-native-wal-archive-to-oci-object-storage.md).
O backup lógico diário do [backup protegido](../../infrastructure/oci/backup/README.md)
continua ativo e independente.

## Metas

| Meta | Valor                                                      | Como é obtida                                                             |
| ---- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| RPO  | até 1 hora (esperado: até 20 minutos sob escrita contínua) | `archive_timeout=900` + timer de envio a cada 5 minutos + alarme de 1 h   |
| RTO  | até 4 horas                                                | base backup semanal + WAL no bucket + procedimento de restauração isolada |

O valor de 20 minutos é uma estimativa derivada da configuração (`archive_timeout` + intervalo do timer), não uma medição. O exercício de 14/12/2026 mediu o RTO (18,2 s) em restauração isolada. O RPO real é acompanhado pela métrica `WalArchiveLagSeconds`.

`WalArchiveLagSeconds` é a idade do WAL mais antigo que ainda não está no bucket. Ela considera o maior valor entre:

- o segmento mais antigo com marcador `.ready` em `pg_wal/archive_status`, que é o caso em que o `archive_command` está falhando. Esse dado vem de `pg_ls_archive_statusdir()`;
- o arquivo mais antigo no spool, que é o caso em que o envio ao bucket está falhando.

A métrica não usa `last_failed_time`, porque o PostgreSQL atualiza esse campo a cada nova tentativa e mascararia uma falha contínua (#312). O valor continua crescendo depois de reiniciar o publicador ou o PostgreSQL e depois de `pg_stat_reset_shared('archiver')`. Ele volta a 0 quando o segmento é arquivado e enviado. Banco ocioso reporta 0.

## Componentes

| Componente                                                                                     | Papel                                                                        |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [`docker-compose.wal-archive.yml`](../../infrastructure/docker/docker-compose.wal-archive.yml) | Liga `archive_mode` e copia cada segmento para o volume `postgres-wal-spool` |
| [`wal_archive.py`](../../infrastructure/oci/backup/wal_archive.py)                             | `upload`: valida, envia, confere e remove; `basebackup`: backup físico       |
| `cav-wal-archive.timer`                                                                        | Envio a cada 5 minutos e publicação das métricas                             |
| `cav-wal-basebackup.timer`                                                                     | Base backup físico aos domingos, 3h45 de Fortaleza                           |
| Alarmes do [Terraform de backup](../../infrastructure/oci/backup/main.tf)                      | Atraso > 1 h, uploader silencioso por 30 min, disco > 80%, base > 8 dias     |

Objetos no bucket protegido: `basebackup/base-<UTC>.tar` e
`wal/<timeline>/<segmento>`, cada um com o metadado `sha256`. A identidade da VM
só cria e inspeciona objetos; não lê nem apaga.

## Ensaio local de 14/12/2026

Executado com Docker Desktop, o mesmo digest do PostgreSQL 16, o
`docker-compose.production.yml` real com segredos fictícios e um OCI CLI simulado
em diretório. Nenhum recurso da OCI foi usado.

| Verificação                                                       | Resultado                                                                                        |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Ativação do override sobre banco existente                        | 5,2 s até aceitar conexões; 10,2 s até `healthy`; 1000 linhas preservadas                        |
| Base backup + envio                                               | 6 s; base de 32 MB, dois segmentos e o rótulo de backup enviados e conferidos                    |
| PITR até horário-alvo                                             | 3,6 s; 1000 linhas iniciais e 5 anteriores ao alvo presentes; 5 posteriores ausentes             |
| SHA-256 dos objetos contra o metadado                             | 5 de 5 conferidos antes da restauração                                                           |
| Conflito no spool (arquivo falso com o nome do segmento corrente) | `archive_command` falhou 3 vezes sem sobrescrever; uploader recusou o arquivo e nada foi enviado |
| Retomada após remover o conflito                                  | PostgreSQL arquivou o segmento real; o envio validado concluiu                                   |
| Rollback (sem o override)                                         | 4,2 a 4,4 s até aceitar conexões; `archive_mode=off`; dados intactos                             |

Um primeiro ensaio mostrou que o uploader aceitava qualquer arquivo com nome de
segmento. A validação do cabeçalho (magic do PostgreSQL 16, timeline, endereço da
página e tamanho) foi adicionada antes do envio, e o ensaio foi repetido do zero.

## Ativação no banco compartilhado

Execute em uma janela combinada, com a homologação sem demonstração em curso.
Use a sessão administrativa individual pelo Bastion. Não cole saídas brutas em
issues: registre apenas horários, contagens e resultados.

### Pré-verificações

1. Confirme que a promoção não está em andamento e que os três contêineres estão saudáveis:
   `sudo docker ps --format '{{.Names}} {{.Status}}'`.
2. Gere e confira um backup lógico novo antes de mudar a configuração:
   `sudo systemctl start cav-protected-backup.service` e
   `sudo journalctl -u cav-protected-backup.service -n 5 --no-pager` deve terminar em
   `DAT_BACKUP_PUBLISHED`.
3. Confirme espaço livre: `df -h /var/lib/docker` com pelo menos 2 GB disponíveis.
4. Copie os arquivos versionados, com dono root e modo `0644`, para
   `/opt/cav-protected-backup/wal_archive.py`,
   `/opt/controle-acesso-veiculos/docker-compose.wal-archive.yml` e
   `/etc/systemd/system/cav-wal-{archive,basebackup}.{service,timer}`.
   Confira o SHA-256 de cada um contra o commit incorporado.

### Ativação

5. Registre o horário de início do contêiner atual:
   `sudo docker inspect -f '{{.State.StartedAt}}' cav-hml-postgresql-1`.
6. Recrie somente o PostgreSQL com o override (reinício de alguns segundos):

   ```bash
   cd /opt/controle-acesso-veiculos
   sudo docker compose --project-name cav-hml \
     --env-file /etc/controle-acesso-veiculos/.env.production \
     -f docker-compose.production.yml -f docker-compose.wal-archive.yml \
     up -d postgresql
   ```

   Antes, confirme que o Compose reproduz o contêiner atual: o resultado de
   `docker compose ... -f docker-compose.production.yml config --hash postgresql`
   deve ser igual ao rótulo `com.docker.compose.config-hash` do contêiner em
   execução. Assim, a única mudança aplicada será o override. Não use
   `up --dry-run`: com `service_completed_successfully`, ele fica aguardando
   indefinidamente.

   Não use `--no-deps`: o serviço `wal-spool-init` precisa ajustar o dono do spool
   antes do PostgreSQL. Use o mesmo arquivo de ambiente e as mesmas variáveis da implantação vigente
   ([implantação versionada](versioned-container-deployment.md)).

7. Aguarde `healthy` e confirme `https://<domínio>/api/health/ready` com HTTP 200.
8. Confirme a configuração com uma consulta somente leitura:
   `SHOW archive_mode;` deve retornar `on`.
9. Ative os timers e gere o primeiro base backup:

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now cav-wal-archive.timer cav-wal-basebackup.timer
   sudo systemctl start cav-wal-basebackup.service
   sudo journalctl -u cav-wal-basebackup.service -n 5 --no-pager
   ```

   A saída esperada termina com `0 falhas; spool com 0 arquivos`.

10. Após o próximo ciclo do timer, confira no OCI Monitoring a chegada de
    `WalUploaderHeartbeat` e `WalArchiveLagSeconds` e aplique os alarmes
    (`terraform plan` revisado, depois `apply` limitado aos recursos
    `oci_monitoring_alarm.wal`).
11. Faça uma restauração isolada a partir do bucket com a identidade de recuperação,
    seguindo o [laboratório de PITR](postgresql-pitr-lab.md), e registre RPO e RTO
    medidos na #312.

### Rollback

1. Desative os timers: `sudo systemctl disable --now cav-wal-archive.timer cav-wal-basebackup.timer`.
2. Recrie o PostgreSQL sem o override:

   ```bash
   cd /opt/controle-acesso-veiculos
   sudo docker compose --project-name cav-hml -f docker-compose.production.yml up -d postgresql
   ```

3. Confirme `SHOW archive_mode;` igual a `off`, prontidão HTTP 200 e contagens das
   tabelas principais iguais às anteriores.
4. O volume `cav-hml_postgres-wal-spool` pode ser mantido até que os arquivos
   restantes sejam enviados ou descartados conscientemente. Os objetos já enviados
   permanecem sob a retenção do bucket.

## Ativação na homologação — 14/12/2026

Executada às 20h15 de Fortaleza (23h15 UTC), com autorização do responsável de
infraestrutura e seguindo as pré-verificações acima.

| Verificação                                       | Resultado                                                                                     |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Backup lógico antes da mudança                    | `Result=success`, `DAT_BACKUP_PUBLISHED`                                                      |
| `config-hash` do PostgreSQL antes da mudança      | igual ao contêiner em execução                                                                |
| Recriação com o override                          | `healthy` em 8,1 s; uma sonda pública não-200 (503) em 38 sondas, a cada 0,5 s                |
| Fingerprint das contagens por tabela (17 tabelas) | idêntico antes e depois                                                                       |
| Configuração                                      | `archive_mode=on`, `archive_timeout=15min`                                                    |
| Primeiro envio real (OCI CLI)                     | 1 segmento enviado, spool vazio; reexecução sem reenvio; metadado `sha256` presente no objeto |
| Base backup físico                                | 45 MB gerado e enviado em 17 s, com os segmentos e o rótulo                                   |
| Timers                                            | `cav-wal-archive` a cada 5 min; `cav-wal-basebackup` aos domingos                             |
| Alarmes                                           | quatro alarmes em `OK`, no tópico de backup                                                   |

**PITR operacional a partir do bucket.** Uma policy temporária deu leitura à
identidade da VM, restrita ao bucket e a `OBJECT_READ`, e foi removida ao final.
A restauração usou um contêiner sem rede na própria VM, de modo que os dados não
saíram da instância. A base e 7 objetos WAL foram baixados e conferidos por
SHA-256 em 14,4 s. A recuperação até o LSN capturado no instante-alvo, com
promoção, levou 3,8 s. O **RTO medido foi de 18,2 s**. O fingerprint
restaurado ficou idêntico ao do banco vivo no instante-alvo. O contêiner e o
diretório temporário foram removidos.

**Alvo por horário em banco ocioso.** Uma primeira tentativa com
`recovery_target_time` terminou em `FATAL: recovery ended before configured
recovery target was reached`. O PostgreSQL só confirma um alvo de horário ao
encontrar um commit posterior a ele, e o banco estava ocioso. Esse é o
comportamento seguro esperado: a instância não promove dados incertos. Em
incidente, prefira `recovery_target_lsn` ou um horário anterior ao último commit
conhecido. Se o alvo estiver depois do último WAL, use
`recovery_target = 'immediate'` e registre o ponto efetivamente alcançado.

**Alarmes criados pela CLI.** O estado Terraform da stack de backup não estava
disponível na estação usada. Os quatro alarmes foram criados pela CLI com os
mesmos nomes, consultas, severidades e destino de `oci_monitoring_alarm.wal`,
marcados com `created-by=cli-pending-terraform-import`. Na próxima aplicação
revisada, importe-os antes do `plan`:

```bash
terraform import 'oci_monitoring_alarm.wal["wal-archive-lag"]' <ocid-do-alarme>
terraform import 'oci_monitoring_alarm.wal["wal-uploader-silent"]' <ocid-do-alarme>
terraform import 'oci_monitoring_alarm.wal["database-disk-usage"]' <ocid-do-alarme>
terraform import 'oci_monitoring_alarm.wal["stale-base-backup"]' <ocid-do-alarme>
```

**Notas da VM.**

- O `sudo` não herda o `PATH` do backup. Use `/opt/cav-protected-backup/bin/oci`.
- O contêiner do PostgreSQL ainda recebe `POSTGRES_PASSWORD` literal do arquivo
  de ambiente, porque a versão implantada do Compose é anterior ao uso de `_FILE`.
  A migração para `_FILE` está fora do escopo desta mudança e é tratada na #501.

## Resposta aos alarmes

| Alarme               | Primeira ação                                                                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Atraso de WAL > 1 h  | `sudo journalctl -u cav-wal-archive.service -n 20`; se houver arquivo inválido no spool, preserve uma cópia fora do volume, investigue a origem e só então remova |
| Uploader silencioso  | `systemctl status cav-wal-archive.timer`; confira Docker, rede de saída e política da identidade da VM                                                            |
| Disco > 80%          | Verifique `WalSpoolBytes`; se o spool cresce, trate o envio antes de liberar espaço; nunca apague segmentos não enviados                                          |
| Base backup > 8 dias | `sudo systemctl start cav-wal-basebackup.service` e confira a saída                                                                                               |

Nunca desative o `archive_command` para "destravar" o banco sem registrar a
decisão: segmentos não arquivados quebram a cadeia de recuperação.
