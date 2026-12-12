# Exercício de recuperação da homologação

Exercício previsto para 05/12/2026, horário de Brasília. A meta de RTO é de
60 minutos da declaração da interrupção até a validação do serviço recuperado.
Registre separadamente o RPO observado, comparando o último registro anterior à
interrupção com o último registro disponível após a recuperação. A meta de RTO
do exercício é distinta da política institucional da [#30][30] e do PITR da
[#312][312].

## Preparação

- Designar operador de recuperação, segundo operador com acesso independente e
  pessoa responsável pelo cronômetro e pelo aceite. Registrar os nomes e canais
  de contato no registro privado do exercício.
- Combinar escopo, horário, destino isolado e critério de interrupção com os
  avaliadores. Manter a portaria em contingência com o
  [formulário em papel](contingency-record-template.md), se necessário.
- Conferir duas cópias legíveis por operadores autorizados, em domínios de falha
  distintos. Guardar Git, Wiki, tags, metadados, imagens da versão instalada,
  imagem do PostgreSQL, Compose/overrides e referências de IaC. Manter inventário de
  versões, arquitetura, configuração do proxy, registros DNS e digests.
- Ter dump recente verificado, um ponto anterior disponível e o mecanismo
  autorizado de recuperar segredos e PFX/chaveiro de Data Protection. Guardar
  dados, configurações sensíveis e chaves em armazenamento autorizado, com
  criptografia e acesso separado. Registrar hora do último backup restaurável.
- Confirmar acesso independente a OCI, DNS, GitHub e ao local de recuperação.
  Se o GitHub estiver indisponível, usar checkout de bundle e imagens já
  arquivadas. Pré-carregar imagens no destino antes do cronômetro, registrando
  esse preparo para que a medição possa ser interpretada.

## Entrega ao segundo operador

- Conceder acesso individual ao destino protegido e confirmar que o segundo
  operador consegue recuperar artefatos, inventário e configurações mesmo
  durante indisponibilidade do computador do primeiro operador. O arquivo
  criptografado pela conta do Windows permanece como cópia individual.
- Em destino Linux, preservar a propriedade e as permissões dos arquivos de
  configuração sensível, PFX e chaveiro conforme o
  [guia de deploy](versioned-container-deployment.md). Conferir a leitura pelo
  UID efetivo do backend. Montagens de teste vindas do Windows podem representar
  permissões mais amplas do que os arquivos Linux e impedir a inicialização.
- Confirmar os acessos administrativos à OCI e ao DNS separadamente. Se a
  homologação depender da mesma tenancy ou região indisponível no exercício,
  acionar o destino independente já combinado e validar o acesso controlado
  antes de promover um endereço público.

## Janela de 60 minutos

| Minutos desde T0 | Ação                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0–10             | Classificar se houve falha de aplicação, perda de VM/dados ou perda de acesso ao GitHub. Avisar a equipe, registrar hora e preservar evidências. Em suspeita de comprometimento, usar ponto anterior confiável e coordenar credenciais com o custodiante.                                                                                                   |
| 10–25            | Se o banco e a VM estiverem íntegros, recuperar a versão conhecida com o [guia de deploy](versioned-container-deployment.md). Se houver perda de VM, usar destino de recuperação pré-preparado, restaurar configuração por canal privado e iniciar o PostgreSQL da versão compatível. Em paralelo, restaurar Git e Wiki a partir dos bundles se necessário. |
| 25–45            | Restaurar o dump em banco novo, comparar checksum, conferir versão e migrations e só então iniciar a aplicação sobre esse banco. Se a recuperação for por rollback de aplicação com o banco existente, verificar compatibilidade antes de subir.                                                                                                            |
| 45–55            | Conferir readiness, TLS, domínio/proxy, login e perfil autorizado, leitura e gravação com fixture no destino isolado. Conferir auditoria e contagem/último registro recuperado.                                                                                                                                                                             |
| 55–60            | Registrar RTO e RPO medidos, resultado e bloqueios. Somente o responsável autorizado decide se haverá promoção para o endereço público. Ao ultrapassar a meta ou falhar na validação, manter contingência e registrar a etapa que impediu a recuperação.                                                                                                    |

## Conferência de Git e Wiki fora do GitHub

Execute em diretórios novos. Compare os SHAs e as listas de branches e tags com
o inventário do backup e confira o manifesto SHA-256 antes de usar os artefatos.

```bash
sha256sum -c SHA256SUMS
git clone --mirror app.bundle app-restored.git
git -C app-restored.git fsck --full
git -C app-restored.git rev-parse refs/heads/main
git clone --mirror wiki.bundle wiki-restored.git
git -C wiki-restored.git fsck --full
git -C wiki-restored.git rev-parse HEAD
```

Os bundles recuperam objetos e referências Git. O export JSON preserva o
conteúdo exportado de issues, comentários, PRs, releases, labels, milestones e
identificação de regras para consulta. A recriação de PRs, permissões, proteção,
Projects, anexos, configurações privadas e segredos do GitHub tem procedimentos
próprios. Para reabrir o trabalho, usar o checkout local validado. Republicação
em repositório alternativo depende da autorização do proprietário.

## Ensaio preparatório de 01/12

- Código (main 71336b4) e Wiki (05b9e9b) restaurados de bundles, com fsck e
  comparação das listas de branches e tags. O inventário incluiu um export dos
  metadados públicos descritos acima.
- Imagens AMD64 das releases 0.5.0 e 0.5.1 foram arquivadas por versão e
  recarregadas localmente. A imagem PostgreSQL 16 fixada no Compose também foi
  arquivada. Os arquivos possuem manifesto SHA-256.
- Um dump da homologação foi extraído via Bastion e guardado fora da VM com
  criptografia vinculada ao usuário do Windows. A restauração desse arquivo em
  PostgreSQL descartável, sem rede e com armazenamento temporário em memória,
  concluiu em 4,60 segundos, incluindo a subida do banco. Foram confirmadas
  as tabelas de pessoas, acessos, auditoria e o histórico de migrations.
- A cópia do banco vinculada ao usuário do Windows precisa de um destino
  autorizado acessível por um segundo operador. Permanecem pendentes a cópia
  recuperável das configurações e segredos, a recuperação completa da aplicação
  em destino independente, os testes autenticados e a medição integral de
  RTO/RPO. Os 4,60 segundos medem exclusivamente o banco neste ensaio.

## Ensaio integrado local de 01/12

A equipe técnica remontou a pilha 0.5.0 a partir do código extraído do bundle e
das imagens AMD64 disponíveis no Docker local. A origem e o destino eram
projetos Compose distintos, com portas em loopback e bancos fictícios.
A preparação incluiu as migrations da tag, a criação de fixtures e um dump
com SHA-256. Esses passos ficaram fora do cronômetro de recuperação.

Com a origem parada, o destino levou **24,78 segundos** do início da recuperação
até a validação. Nesse intervalo foram iniciados PostgreSQL, backend e frontend
em volumes novos, com as imagens locais e sem pull. O dump foi restaurado.
Passaram a página de login HTTP 200, a prontidão da API, a autenticação
administrativa local, a consulta com a mesma contagem de três registros e a
gravação de uma entrada fictícia, confirmada em nova consulta. As duas pilhas
foram paradas ao final.

O ensaio local não inclui falha de região, provisionamento da VM, DNS, TLS
público, login Google ou abertura de backup por outro operador. A meta de 60
minutos do exercício e a perda real de dados seguem pendentes na [#815][815].

## Preparação em 04/12

- Bundles novos do código e da Wiki foram restaurados em diretórios distintos
  e aprovados por fsck e comparação das referências. O snapshot contém a
  main 9a8f530 e a Wiki 7873b26. Os metadados públicos e a configuração de
  proteção da branch foram exportados para consulta.
- O dump de 01/12, já restaurado isoladamente, recebeu uma cópia portátil
  protegida em CMS com AES-256-GCM. A descriptografia reproduziu o SHA-256 do
  dump de origem. Uma cópia capturada em 04/12 ainda depende de recuperar
  o acesso administrativo à VM. Uma nova sessão SSH gerenciada foi criada
  no Bastion, mas a conexão foi recusada antes de acessar o PostgreSQL.
- A equipe escolheu disco externo criptografado para a cópia independente e
  confirmou Raíssa como segunda operadora. Transferência, custódia separada
  da chave e abertura em outro equipamento permanecem a confirmar.
- A verificação externa em 04/12 retornou TLS 1.3, prontidão HTTP 200 e 51 dias
  completos até o vencimento do certificado. As consultas sem sessão para
  usuários, auditoria e acessos em aberto retornaram HTTP 401.
- No SHA 16b2b46, a CI de frontend, containers e CodeQL passou. As consultas
  de Dependabot e Code Scanning retornaram zero alertas abertos. A main exige
  aprovação, Quality Gate e base atualizada. Force-push e exclusão da branch
  estão desabilitados. A aplicação das regras a administradores carece de
  decisão operacional com os responsáveis pelo repositório.

Na repetição local de 04/12, a recuperação da release 0.5.0 concluiu em
**21,18 segundos** com imagens previamente disponíveis e dump fictício. Passaram
a prontidão, o login administrativo, a leitura dos três registros e a gravação
com nova consulta. O teste não mede a recuperação independente nem o RPO da VM.

## Perda de acesso ao GitHub

O ensaio local de 04/12 recuperou o código e a Wiki por bundle, conferiu 429
referências do espelho e verificou as pontas dos 10 PRs então abertos. Também
transferiu branches e tags para um repositório bare isolado e abriu um checkout
da main. Bundle, restauração, fsck e transferência local levaram 2,54 segundos
após a captura. A abertura da cópia por outro operador ainda precisa ser testada.

Em indisponibilidade, retome o trabalho local a partir do SHA conferido e
registre a origem do checkout. Em caso de remoção do repositório, acione o
owner da organização para avaliar a [restauração pelo GitHub][github-restore]
ou autorizar um destino de contingência. Confira o acesso de cada equipe,
a proteção da main e o estado das automações antes de liberar contribuições.
O inventário de PRs preserva referências de código, e os metadados exportados
servem para consulta. Aprovações, Projects, credenciais de CI e permissões
exigem recuperação própria.

## Ensaio independente de 07/12/2026

Raíssa abriu a cópia cifrada em seu notebook e recuperou, de forma isolada,
a main `21acf39`, a Wiki `1e4e4f3`, o PostgreSQL 16 e o DAT v0.6.1
(`2d2cd0b`). O cronômetro começou antes da abertura do banco, às 18:47:14
(Brasília), e terminou às 18:53:25. O tempo total de **6 min 11 s** atende à
meta de 60 minutos do exercício. Prontidão, login administrativo, leitura
do histórico, gravação fictícia e auditoria passaram. O ambiente do ensaio
foi desligado depois da conferência.
[Registro da segunda operadora](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/815#issuecomment-7497325895).

A última entrada recuperada foi de 01/12 às 17:19:50 e o último evento de
auditoria, de 06/12 às 01:06:38, em horário de Brasília. A perda permaneceu
indeterminada pela ausência de um ponto de comparação na origem. Esses
horários descrevem registros recuperados. O relógio do ensaio mede o tempo
de recuperação, e a publicação das imagens ou a retomada pública em outro
destino ficam fora deste resultado.

### Referência para medir perda de dados no próximo ensaio

Antes do corte simulado, registre a data e hora UTC de referência da origem,
a identificação do dump e os últimos horários e totais de registros de acesso
e auditoria. Se houver escritas em andamento, obtenha a referência e a
exportação sob o mesmo snapshot consistente, ou use uma janela sem escritas
autorizada. Compare com os mesmos agregados do destino restaurado antes de
qualquer gravação de teste. Quando o cenário simular perda entre backups,
registre também os agregados esperados no ponto escolhido para a interrupção.
Use somente contagens e horários na evidência publicada. Se faltar a
referência comparável, registre a perda como indeterminada e mantenha o
acompanhamento de recuperação pontual em [#312][312].

Use a [consulta de referência](../../infrastructure/database/Get-RecoveryReference.sql)
com o cliente PostgreSQL e a conexão aprovada da origem ou do destino. Configure
a conexão pelo procedimento da equipe. Execute a partir da raiz do repositório:

```bash
psql -X -qAt -v ON_ERROR_STOP=1 -f infrastructure/database/Get-RecoveryReference.sql
```

A consulta retorna um JSON com horário da captura, totais e últimos horários de
entradas e auditoria em UTC. Conjuntos vazios retornam total zero e horário nulo.
Guarde a referência junto à identificação do dump pelo canal privado. Compare os
quatro campos de dados entre origem e restauração antes de gravar uma fixture no
destino. A captura é um snapshot somente leitura das duas tabelas. Ela não
sincroniza por si só um dump feito em outra conexão. Capture com as escritas
suspensas ou use o procedimento de snapshot coordenado para o dump.

Para uma captura coordenada com escrita concorrente, abra uma sessão dedicada
no banco de origem e mantenha a transação aberta:

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot();
```

Em outro terminal, usando a mesma base, passe o identificador retornado aos
dois comandos. Use a conexão protegida preparada para o procedimento.

```bash
psql -X -qAt -v ON_ERROR_STOP=1 -v snapshot="$SNAPSHOT_ID" \
  -f infrastructure/database/Get-RecoveryReference.sql
pg_dump --snapshot="$SNAPSHOT_ID" --format=custom --no-owner --no-privileges \
  --file="$BACKUP_PATH"
```

Encerre a transação exportadora com `COMMIT` após ambos concluírem. Mantenha a
sessão aberta apenas durante a captura. Na restauração, execute a consulta sem
`snapshot`, pois o identificador é válido somente na base de origem durante a
transação exportadora. O campo `capturedAtUtc` indica o início da consulta de
referência. Registre o horário da captura do snapshot e o do corte do ensaio
para calcular a janela de perda.

Ao simular perda entre backups, mantenha também a referência do ponto de
interrupção. A diferença entre horários de entradas ou eventos é evidência sobre
os registros observados. Use o instante de corte e o ponto recuperável confirmado
para calcular a janela de perda; o horário do último registro também pode refletir
um período sem movimentação.

## Registro mínimo do exercício

| Campo        | Evidência a anotar                                                                           |
| ------------ | -------------------------------------------------------------------------------------------- |
| Identidade   | Cenário, responsáveis, destino, versão, SHAs, digests e arquitetura do host                  |
| Tempo        | T0, horário de cada etapa e horário final após validação                                     |
| Dados        | Horário do dump, último registro esperado, último recuperado e diferença, sem dados pessoais |
| Validação    | Git/Wiki, aplicação HTTP, API, TLS, autenticação, leitura e gravação de fixture              |
| Encerramento | Atingiu a meta, impedimentos, responsável pela próxima ação e plano de contingência          |

Referências de continuidade: [#815][815], [#30][30], [#311][311] e [#312][312].

[815]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/815
[30]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/30
[311]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/311
[312]: https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/312
[github-restore]: https://docs.github.com/en/repositories/creating-and-managing-repositories/restoring-a-deleted-repository
