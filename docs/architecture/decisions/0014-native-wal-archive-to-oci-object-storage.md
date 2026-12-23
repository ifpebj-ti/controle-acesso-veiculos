# ADR 0014 — Arquivamento contínuo de WAL nativo para o OCI Object Storage

- **Status:** proposta para revisão; ativação no banco compartilhado condicionada ao merge e ao procedimento do runbook
- **Data:** 14/12/2026
- **Decisores:** responsável de backend e infraestrutura; revisão da equipe
- **Rastreabilidade:** Issue #312; complementa o [ADR 0002](0002-data-retention-and-oci-backup.md)

## Contexto

A homologação tem backup lógico diário cifrado no OCI Object Storage, com
retenção bloqueada de 35 dias e publicação pela identidade da VM (instance
principal). Isso limita a perda máxima a cerca de 24 horas. A #312 pede RPO de
até uma hora e RTO de até quatro horas.

Os ensaios já concluídos na #312 comprovaram, com dados fictícios, o PITR do
PostgreSQL 16 a partir de backup físico e WAL baixados do Object Storage pela
própria VM, e a falha explícita com sequência de WAL ausente ou corrompida. O
[laboratório de PITR](../../operations/postgresql-pitr-lab.md) indicava o
pgBackRest como candidato preferencial, condicionado a validar a API compatível
com S3 e uma credencial de serviço.

## Alternativas avaliadas

| Alternativa                                         | Benefícios                                                                                                                                                         | Custos e riscos                                                                                                                                                                                                                              | Decisão                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `archive_command` nativo + uploader no host         | Nenhum binário novo na imagem do banco; reaproveita bucket, chave do Vault, retenção bloqueada, instance principal e métricas já operados; restauração já ensaiada | Código próprio a manter (uploader, validação e métricas); sem backup incremental; base backup completo semanal                                                                                                                                | **Escolhida**               |
| pgBackRest (repositório S3 no Object Storage)       | Verificação de cadeia, incrementais, retenção e paralelismo maduros                                                                                                | Exige a API compatível com S3, que usa **Customer Secret Key** de usuário: uma credencial estática de longo prazo na VM, contrária ao instance principal adotado; binário adicional na imagem ou no host; outra política de retenção para conciliar com a do bucket | Reavaliar se o volume crescer |
| WAL-G (S3)                                          | Envio e restauração simples, compressão e criptografia                                                                                                             | Mesma dependência de Customer Secret Key; binário na imagem do PostgreSQL altera o artefato fixado por digest                                                                                                                               | Não adotada                 |

O motivo determinante é a credencial. O OCI Object Storage só aceita a API
compatível com S3 com Customer Secret Keys associadas a um usuário IAM. As
tentativas de criar a identidade dedicada no caminho legado da tenancy foram
recusadas (registradas na #312). O caminho nativo usa somente a identidade da VM,
já restrita por política a criar e inspecionar objetos no bucket protegido.

## Decisão

1. O PostgreSQL roda com `archive_mode=on`, `archive_timeout=900` e um
   `archive_command` que copia cada segmento para um volume local dedicado
   (spool), com `fsync` e renomeação atômica, sem jamais sobrescrever um arquivo
   existente ([override do Compose](../../../infrastructure/docker/docker-compose.wal-archive.yml)).
2. O timer `cav-wal-archive` (a cada 5 minutos) envia o spool ao bucket protegido
   pelos prefixos `wal/<timeline>/` e `basebackup/`, com `--no-overwrite`,
   `--verify-checksum` e metadado SHA-256. A cópia local só é removida depois de
   conferir tamanho e SHA-256 remotos. Antes do envio, cada segmento tem o
   cabeçalho validado contra o próprio nome, porque um objeto errado não poderia
   ser substituído no bucket com retenção bloqueada.
3. O timer `cav-wal-basebackup` gera um backup físico semanal
   (`pg_basebackup -Ft -X none`), validado e enviado pelo mesmo caminho.
4. O uploader publica no namespace `controle_acesso_veiculos` as métricas
   `WalArchiveLagSeconds`, `WalArchiveFailedCount`, `WalUploadFailures`,
   `WalSpoolFiles`, `WalSpoolBytes`, `DataVolumeUsedPercent`, `BaseBackupAgeSeconds`
   e `WalUploaderHeartbeat`. O Terraform cria quatro alarmes no tópico aprovado:
   atraso acima de uma hora, silêncio do uploader por 30 minutos, disco acima de
   80% e base backup com mais de oito dias.
5. O backup lógico diário permanece para portabilidade e recuperação seletiva.

## Consequências

- **RPO:** até 15 minutos de atividade por `archive_timeout` mais até 5 minutos
  do timer, dentro da meta de uma hora. Sem escrita no banco, nenhum segmento novo
  é gerado e o atraso não cresce.
- **RTO:** o ensaio local restaurou base backup e WAL em 3,6 s com 32 MB; o ensaio
  pela rede da OCI (#312) levou 6 s. A meta operacional de quatro horas inclui
  decisão, download e validação.
- **Indisponibilidade da ativação:** a troca de `archive_mode` exige reinício; o
  ensaio mediu 5,2 s até aceitar conexões (10,2 s até `healthy`).
- **Retenção:** WAL e base backups herdam os 35 dias bloqueados do bucket. O base
  backup semanal garante cadeia restaurável dentro da janela.
- **Custos:** cerca de 32 MB por base backup semanal e até 96 segmentos de 16 MiB
  por dia em atividade contínua; com o volume atual, poucos segmentos por dia.
- **Manutenção:** o valor do *magic* do WAL é específico do PostgreSQL 16 e precisa
  ser revisto, com teste, em upgrade de versão maior.

## Referências

- [PostgreSQL 16 — arquivamento contínuo e PITR](https://www.postgresql.org/docs/16/continuous-archiving.html)
- [OCI — API compatível com Amazon S3 e Customer Secret Keys](https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/s3compatibleapi.htm)
- [OCI — instance principals](https://docs.oracle.com/en-us/iaas/Content/Identity/Tasks/callingservicesfrominstances.htm)
