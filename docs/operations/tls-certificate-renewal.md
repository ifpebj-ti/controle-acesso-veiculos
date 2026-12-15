# Renovação do certificado TLS da homologação

## Estado atual

Em 26/10/2026, o endpoint da homologação respondeu por HTTPS com hostname, cadeia
pública e TLS validados. O certificado atual expira em **24/01/2027**. Até a
automação ser ensaiada e aprovada, a renovação manual deve ocorrer até
**10/01/2027**.

Este documento descreve o procedimento-alvo. Ele não contém OCIDs, IPs, e-mail de
conta ACME, chaves, tokens ou PEMs.

Em 28/10/2026 (verificação de 29/10/2026 às 00:55 UTC), a ferramenta abaixo
confirmou TLS 1.3, cadeia e hostname válidos, readiness HTTP 200 e 87 dias
completos restantes. O certificado apresentado expira em 24/01/2027 às 20:55 UTC.
Essa evidência pontual não comprova renovação automática nem alerta operado.

## Verificação externa disponível

O script `infrastructure/oci/homologation/scripts/check_public_tls.py` executa
uma consulta somente leitura, sem credencial, com Python 3.11 ou superior e
biblioteca padrão. A ferramenta valida a cadeia e o hostname com as autoridades
do sistema, exige TLS 1.2 ou superior, lê a validade do certificado apresentado e
consulta `/api/health/ready` pela mesma conexão. Redirecionamentos e respostas
que não declaram `Healthy` são rejeitados. A saída contém somente data, validade,
protocolo, dias restantes e resultado, sem corpo da resposta ou cookies.

```bash
python3 -B infrastructure/oci/homologation/scripts/check_public_tls.py \
  --origin https://host-de-homologacao.example
```

No Windows, use `python` no lugar de `python3`. Substitua a origem pelo endereço
HTTPS autorizado, sem caminho, credencial, query string ou fragmento. A porta
aceita é somente 443. A execução usa timeout de dez segundos por operação de
rede, sem repetição automática. `SSLKEYLOGFILE` é rejeitado para impedir gravação
acidental de material de sessão TLS no ambiente do operador.

| Código de saída | Resultado                                                   | Ação operacional                          |
| --------------- | ----------------------------------------------------------- | ----------------------------------------- |
| 0               | Certificado válido por mais de 30 dias e readiness saudável | Registrar a verificação                   |
| 1               | Até 30 dias restantes                                       | Iniciar renovação                         |
| 2               | Até 14 dias restantes                                       | Priorizar renovação e acionar responsável |
| 3               | Até 7 dias restantes                                        | Executar contingência de renovação        |
| 4               | Cadeia/hostname inválido, rede, contrato ou HTTP inesperado | Investigar e escalar; não desabilitar TLS |

Os limiares usam o tempo restante exato; `days_remaining` mostra dias inteiros
arredondados para baixo. O teste consulta apenas o certificado ativo e a saúde
pública. Ele não comprova login Google, todos os fluxos funcionais ou a
capacidade de recuperação. A emissão e a troca do certificado continuam sendo
as etapas pendentes desta issue. O agendamento e a entrega dos alertas também
dependem do canal e dos responsáveis definidos para a operação.

Testes offline, sem contato com a homologação:

```bash
python3 -B -m unittest discover \
  --start-directory infrastructure/oci/homologation/scripts/tests \
  --pattern test_public_tls.py --verbose
```

### Verificação diária no GitHub Actions

O workflow `Ops - Public TLS readiness` roda diariamente às 9h23 de Brasília
(12h23 UTC) e também pode ser acionado manualmente. Ele usa o verificador
somente leitura com o endereço público fixado no workflow. O resumo contém o
resultado sanitizado. Se houver menos de 30 dias, cadeia inválida ou falha de
readiness, a execução falha e indica a ação operacional correspondente.

O agendamento fornece evidência no GitHub Actions. A renovação DNS-01, a
promoção no Load Balancer e a confirmação do canal institucional de alertas
continuam na #509.

## Arquitetura-alvo da renovação

```text
Namecheap (zona raiz)
  -> delega somente _acme-challenge.dat (NS); o A do site e o callback Google ficam na Namecheap
OCI Public DNS (zona _acme-challenge.dat.ernandescosta.me)
  <- lego cria/remove TXT ACME por instance principal
Let's Encrypt
  -> emite certificado após DNS-01
OCI Certificates
  -> recebe nova versão importada
Load Balancer + WAF
  -> apresenta a versão ativa aos navegadores
```

## Gates antes da implantação

- [ ] custo e limites de OCI DNS confirmados na conta acadêmica;
- [ ] zona filha e delegação revisadas sem afetar registros do domínio raiz;
- [ ] policy IAM limitada a registros da zona filha;
- [ ] binário `lego` fixado por versão e checksum verificado;
- [ ] diretório ACME root-only em volume persistente e incluído no backup protegido;
- [ ] staging ACME aprovado antes de produção;
- [ ] procedimento de importação/promoção não registra PEM ou identificadores;
- [ ] canal e destinatários institucionais dos alertas confirmados;
- [ ] rollback para a versão anterior ensaiado;
- [ ] documentação restrita registra os identificadores necessários.

## Fluxo de renovação

1. O timer executa diariamente uma verificação sem emitir certificado quando a
   validade restante estiver acima da janela aprovada.
2. Dentro da janela de 30 dias, o `lego` cria o TXT DNS-01 na zona delegada usando
   `OCI_AUTH_TYPE=instance_principal`.
3. A autoridade certificadora valida o TXT e emite a nova cadeia.
4. O processo confirma permissão `0600`, chave correspondente ao certificado, SAN
   esperado, cadeia e validade superior à versão ativa.
5. Uma nova versão é importada no OCI Certificates. O listener não é alterado se
   qualquer validação falhar.
6. A versão é promovida e um teste externo verifica DNS, cadeia, hostname,
   TLS 1.2/1.3, HTTP 200, cookie seguro e health check.
7. A versão anterior permanece disponível durante a janela de rollback.
8. O job registra somente data, serial abreviado/permitido, validade, resultado e
   correlation ID; nunca registra chave, PEM, token ou OCID.

## Implementação versionada (#509)

Arquivos em `infrastructure/oci/homologation/tls/`:

| Arquivo                                   | Função                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| `install_lego.sh`                         | Instala o lego v5.9.0 `linux_amd64` após conferir o SHA-256 oficial; idempotente.          |
| `renew_certificate.py`                    | `check`, `renew`, `import`, `verify`, `rollback` e `versions`; somente biblioteca padrão.  |
| `environment.example`                     | Modelo de `/etc/cav-tls-renewal/environment` (root, `0600`), sem OCIDs.                    |
| `systemd/cav-tls-renewal.{service,timer}` | Execução diária com atraso aleatório, `ProtectSystem=strict` e estado em diretório `0700`. |

SHA-256 fixado do pacote `lego_v5.9.0_linux_amd64.tar.gz`:
`996d191bd3684e812df703d8dd72cf4f8afe8965f41c5bf49da1f2df9904a793`, conferido com
`lego_5.9.0_checksums.txt` da release oficial em 14/12/2026. A v5.9.0 foi
preferida às 5.10.x, publicadas em sequência de correções entre 10 e 14/12/2026.

### Garantias do script

- emite com `lego run --dns oraclecloud` e `OCI_AUTH_TYPE=instance_principal`,
  com estado separado por CA (`staging/` e `production/`);
- espera 120 s fixos depois de criar o TXT (`--dns.propagation.wait`), sem
  consultá-lo antes. A zona delegada tem SOA minimum de 1800 s, que a OCI não
  permite alterar. Uma consulta antecipada fica gravada como "inexistente" no
  resolvedor da VCN e nos resolvedores da CA por até 30 min. Depois de uma falha
  de validação, aguarde 30 min antes de tentar de novo;
- compara o serial público (hexadecimal) com o `serial-number` da API, que a OCI
  devolve em decimal;
- antes de importar, confere se o algoritmo da chave (`CAV_TLS_KEY_TYPE`) é o
  mesmo do certificado de destino, porque a OCI recusa uma versão com algoritmo
  ou usos de chave diferentes. O certificado da homologação usa ECDSA P-256
  (`EC256`). Depois de importar, aguarda a OCI validar a versão e falha se ela
  terminar como `FAILED`;
- antes de importar, confere que a chave corresponde ao certificado, que o SAN é
  exatamente o domínio configurado, que a cadeia corresponde ao emissor e que a
  validade supera a da versão `CURRENT`;
- **recusa** importar certificado de staging, ou de emissor com marcador de teste,
  no certificado do listener; o ensaio de staging usa `--target-certificate-ocid`
  de um certificado de laboratório;
- envia os PEMs à OCI por `--from-json file://` em diretório temporário `0700`,
  removido em seguida; nenhum PEM, chave, OCID ou e-mail vai para argv ou saída;
- após importar no listener, aguarda o endpoint público apresentar o novo serial
  e informa o comando de rollback para a versão anterior;
- publica `days_remaining` (e `renewal_failure` em falha) no namespace
  `cav_tls`, dimensão `domain`.

| Código | Significado                                                             |
| ------ | ----------------------------------------------------------------------- |
| 0      | sucesso ou nada a fazer                                                 |
| 1      | `check`: janela atingida ou endpoint diferente da versão `CURRENT`      |
| 2      | configuração inválida                                                   |
| 3      | certificado recusado pela validação                                     |
| 4      | falha de lego, OCI CLI, openssl ou conexão TLS                          |
| 5      | recusado por política (staging no listener, versão vencida no rollback) |

### Permissões mínimas (IAM)

Reaproveite o grupo dinâmico já usado pela VM e crie uma policy própria. Os
identificadores ficam fora do Git. A policy `cav-tls-renewal-20261214` foi
criada na raiz da tenancy em 14/12/2026 com o texto abaixo. A OCI recusou os
tipos `certificates`/`certificate-versions` ("No permissions found"). Os tipos
do serviço Certificates para certificados importados são `leaf-certificates`
e `leaf-certificate-versions`.

```text
Allow dynamic-group id <grupo-dinamico-da-vm> to use dns-records in compartment id <compartimento> where target.dns-zone.name='_acme-challenge.dat.ernandescosta.me'
Allow dynamic-group id <grupo-dinamico-da-vm> to read dns-zones in compartment id <compartimento> where target.dns-zone.name='_acme-challenge.dat.ernandescosta.me'
Allow dynamic-group id <grupo-dinamico-da-vm> to use leaf-certificates in compartment id <compartimento> where target.leaf-certificate.name='<nome-do-certificado-do-listener>'
Allow dynamic-group id <grupo-dinamico-da-vm> to read leaf-certificate-versions in compartment id <compartimento> where target.leaf-certificate.name='<nome-do-certificado-do-listener>'
Allow dynamic-group id <grupo-dinamico-da-vm> to use metrics in compartment id <compartimento> where target.metrics.namespace='cav_tls'
```

Se a importação de uma nova versão for recusada com `use`, troque somente essa
linha por `manage leaf-certificates`, limitada por
`request.permission='CERTIFICATE_UPDATE'` e pelo mesmo nome. Registre na #509 a
forma aceita. No ensaio de staging, acrescente temporariamente o nome do
certificado de laboratório e remova-o depois.

### Instalação na VM

```bash
sudo bash infrastructure/oci/homologation/tls/install_lego.sh
sudo install -d -o root -g root -m 0755 /opt/cav-tls-renewal
sudo install -o root -g root -m 0644 infrastructure/oci/homologation/tls/renew_certificate.py /opt/cav-tls-renewal/
sudo install -d -o root -g root -m 0700 /etc/cav-tls-renewal
sudo install -o root -g root -m 0600 infrastructure/oci/homologation/tls/environment.example /etc/cav-tls-renewal/environment
sudoedit /etc/cav-tls-renewal/environment   # preencher os valores reais na VM
sudo install -o root -g root -m 0644 infrastructure/oci/homologation/tls/systemd/cav-tls-renewal.* /etc/systemd/system/
sudo systemctl daemon-reload
```

### Ensaio em staging (obrigatório antes de produção)

1. Confirme a delegação: `dig +short NS _acme-challenge.dat.ernandescosta.me`
   retorna os servidores da OCI e o A do site não mudou.
2. Com `CAV_TLS_ACME_SERVER=staging`, emita: `sudo python3 -I -B /opt/cav-tls-renewal/renew_certificate.py renew --force`.
3. Importe em um certificado de laboratório, nunca no do listener:
   `... import --target-certificate-ocid <certificado-de-laboratorio>`.
4. Ensaie o rollback no laboratório: `... rollback --to-version 1 --target-certificate-ocid <...>`.
5. Confirme que `... import` sem `--target-certificate-ocid` é recusado com código 5.

### Promoção em produção e rollback no listener

1. Mude para `CAV_TLS_ACME_SERVER=production` e emita com `renew --force`.
2. Execute `versions` e registre a versão `CURRENT` (por exemplo, 1).
3. Execute `import`: a nova versão vira `CURRENT` e o script aguarda o endpoint
   público apresentar o novo serial.
4. Execute `verify --expect-serial <serial>` e `check_public_tls.py`.
5. Ensaie o rollback: `rollback --to-version 1`, depois `verify`. O serial
   antigo precisa voltar.
6. Volte à nova versão (`rollback --to-version 2`) e repita `verify`.
7. Habilite o timer: `sudo systemctl enable --now cav-tls-renewal.timer`. Com
   `CAV_TLS_AUTO_IMPORT=true`, a renovação dentro da janela de 30 dias importa
   sem intervenção.

### Alerta de validade

```bash
oci monitoring alarm create --compartment-id <compartimento> \
  --display-name cav-hml-tls-days-remaining \
  --metric-compartment-id <compartimento> --namespace cav_tls \
  --query-text 'days_remaining[1d].min() < 20' --severity CRITICAL \
  --destinations '["<topico-de-observabilidade>"]' --is-enabled true \
  --pending-duration PT5M --body 'Certificado da homologação com menos de 20 dias. Ver docs/operations/tls-certificate-renewal.md.'
oci monitoring alarm create --compartment-id <compartimento> \
  --display-name cav-hml-tls-renewal-failure \
  --metric-compartment-id <compartimento> --namespace cav_tls \
  --query-text 'renewal_failure[1h].max() > 0' --severity CRITICAL \
  --destinations '["<topico-de-observabilidade>"]' --is-enabled true
```

A janela de 1 h faz o alarme de falha disparar uma vez por execução com erro e
voltar a OK sozinho; com 1 dia, ele permaneceria ativo depois de uma execução
bem-sucedida. Com renovação aos 30 dias e alarme aos 20, sobram 10 dias de tentativas
automáticas antes do alerta e 13 dias até a janela de sete dias da contingência.

### Contingência manual

Se a automação falhar a menos de 14 dias do vencimento, execute os passos de
produção acima manualmente na VM. Se o DNS-01 estiver indisponível, emita pelo
desafio DNS manual em uma estação autorizada, importe com o mesmo script
(`import`) e registre a exceção na #509. Prazo limite: **10/01/2027**.

## Falha e rollback

- falha de DNS/ACME: manter certificado ativo e alertar; não repetir em loop rápido;
- material inválido: interromper antes da importação e preservar evidência sanitizada;
- importação falhou: manter a versão ativa e abrir incidente operacional;
- teste externo falhou: retornar o listener à versão anterior e repetir os health checks;
- menos de sete dias restantes: escalar para renovação manual de contingência;
- suspeita de chave exposta: revogar o certificado, substituir a conta ACME e investigar.

## Evidência permitida

Pode ser publicada: data, resultado, dias restantes, versão da ferramenta, status
do health check e identificação sanitizada da execução. Devem permanecer restritos:
PEMs, conta ACME, OCIDs, endereços, token, chave, configuração OCI e saída bruta.

## Validação periódica

- diariamente: validade e sucesso da última execução;
- semanalmente: associação do certificado ao listener e saúde do endpoint;
- mensalmente: versão/checksum do cliente ACME, custo e alertas;
- a cada renovação: teste externo e rollback;
- a cada troca de equipe: revogar acessos humanos e revisar o dynamic group/policy.

## Referências

Este documento é a preparação acompanhada na #632 e implementada na #509. A
incorporação do código não liga o timer nem modifica DNS/IAM. A delegação, a
policy, o ensaio de staging e a promoção no listener são registrados na #509.
O suporte do provedor a `OCI_AUTH_TYPE=instance_principal` foi reconferido na
documentação oficial do lego; isso não comprova a configuração da tenancy.

- [ADR 0008](../architecture/decisions/0008-automated-tls-certificate-renewal.md)
- [Issue #509](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/509)
- [OCI: importar certificado](https://docs.oracle.com/en-us/iaas/Content/certificates/importing-certificate.htm)
- [OCI Load Balancer: certificados](https://docs.oracle.com/en-us/iaas/Content/Balance/Tasks/managingcertificates.htm)
- [lego: Oracle Cloud DNS](https://go-acme.github.io/lego/dns/oraclecloud/)
