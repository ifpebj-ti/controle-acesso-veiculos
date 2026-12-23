# Ensaio de recuperação pontual do PostgreSQL 16

Este ensaio cobre a recuperação pontual da [#312](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/312)
em um laboratório descartável. O [backup lógico](data-retention-and-continuity.md)
continua sendo o caminho de portabilidade e recuperação seletiva.

## Executar o laboratório

Use Docker Linux e execute na raiz do repositório. A imagem está fixada
pelo digest da linha PostgreSQL 16 usada na homologação. O contêiner não
tem rede e recebe apenas o script, em leitura. Os bancos e os arquivos
WAL contêm somente dados fictícios e são descartados ao sair.

```bash
docker run --rm --network none --user postgres \
  --mount "type=bind,source=$PWD/infrastructure/database/test-postgresql-pitr.sh,target=/fixture.sh,readonly" \
  --entrypoint /bin/sh \
  postgres:16-alpine@sha256:721873c34ceb9f8d8fc265984940dc982404c105f19ad51be9fdc5970a6080ea \
  /fixture.sh
```

O script verifica a integridade do backup-base e força o arquivamento
do segmento que contém o ponto de recuperação. A cópia nova recupera
os eventos 1 e 2. O evento 3, gravado após o ponto desejado, fica de fora.
Duas outras cópias tentam alcançar o mesmo ponto com um segmento ausente
ou corrompido. Ambas devem encerrar com a falha explícita do PostgreSQL
por não atingir o alvo. Qualquer resultado diferente faz o ensaio falhar.

Na execução de 12/12/2026, o trecho de restauração até a conferência
levou **2 segundos**, com resolução de um segundo. O ponto de recuperação
e o corte simulado aconteceram no mesmo segundo. A medição confirma o
comportamento no laboratório. A perda operacional e o tempo integral
de recuperação dependem do destino remoto, do volume e do procedimento
adotado na homologação.

A [esteira de recuperação](https://github.com/ifpebj-ti/controle-acesso-veiculos/actions/runs/49027458818)
usa o mesmo digest e verifica os três caminhos, com WAL íntegro, ausente e
corrompido.

## Próxima configuração candidata

> **Decisão de 14/12/2026:** o arquivamento contínuo usa o `archive_command`
> nativo com envio pela identidade da VM, conforme o
> [ADR 0014](../architecture/decisions/0014-native-wal-archive-to-oci-object-storage.md)
> e o [runbook](postgresql-wal-archive.md). O pgBackRest e o WAL-G exigiriam
> Customer Secret Key de usuário para a API compatível com S3. A tabela abaixo
> registra a avaliação anterior.

| Opção             | Adequação para a #312                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL nativo | Bom para o ensaio e para isolar o comportamento do PostgreSQL. A operação remota exige resolver integridade, retenção, credenciais e alertas.              |
| pgBackRest        | Candidato preferencial para validar na OCI. Possui verificação da cadeia, backups físicos completos e incrementais, integração S3 e retenção administrada. |
| WAL-G             | Alternativa madura com envio de backups e WAL para S3. Continua como opção se o piloto do pgBackRest encontrar restrição de compatibilidade ou operação.   |

Valide primeiro a compatibilidade TLS e o modo path-style contra um bucket
privado de ensaio e com credencial de serviço de escopo limitado. O teste
de compatibilidade deve produzir backup-base, confirmar a chegada do WAL
ao armazenamento, restaurar isoladamente e medir o intervalo até o último
ponto recuperável e o tempo completo de restauração. Teste o alerta de
atraso ou falha de arquivamento e de disco antes de habilitar a coleta
contínua em banco compartilhado. Fixe a versão da ferramenta e aprove
capacidade, retenção, custos e local de armazenamento dos segredos.

- [PostgreSQL 16, arquivamento contínuo e PITR](https://www.postgresql.org/docs/16/continuous-archiving.html)
- [Guia do pgBackRest](https://pgbackrest.org/user-guide.html)
- [Documentação PostgreSQL do WAL-G](https://github.com/wal-g/wal-g/blob/master/docs/PostgreSQL.md)
- [Compatibilidade S3 do OCI Object Storage](https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/s3compatibleapi.htm)
