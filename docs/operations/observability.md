# Observabilidade da API

**Rastreabilidade:** Issue #102

**Decisão em avaliação:**
[ADR 0012 — observabilidade gerenciada pela OCI no piloto](../architecture/decisions/0012-oci-native-pilot-observability.md),
vinculada à Issue #500.

## Estado

A API possui uma base vendor-neutral de observabilidade com OpenTelemetry. A
instrumentação e a exportação OTLP ficam desabilitadas por padrão e não são um
ambiente de monitoramento completo. Collector, armazenamento, painéis, alertas,
retenção e plantão ainda dependem da infraestrutura de homologação e produção.

A direção técnica aprovada prioriza OCI Monitoring, Logging, APM e Notifications para evitar
que um backend de telemetria concorra com a aplicação e o PostgreSQL na VM de 1 OCPU
e 6 GiB. Desde 14/12/2026, ela está **operada na homologação**. A seção
[Operação na homologação](#operação-na-homologação--14122026) descreve sinais,
painel, alertas, consumo e resposta. Os parágrafos seguintes registram o
histórico anterior à operação.

Em 05/12/2026, a consulta somente leitura do compartimento de homologação
encontrou 12 amostras de CPU e 12 de memória na última hora. O único log
configurado encontrado foi o log de serviço do WAF. A consulta ao compartimento
retornou zero alarmes e zero domínios APM.

A coleta opcional de stdout da API começa desativada. Para preparar o plano,
consulte a [configuração de observabilidade da OCI](../../infrastructure/oci/homologation/terraform/README.md#observabilidade-opcional)
e selecione o arquivo exato do contêiner do backend. Revise o novo caminho
sempre que o contêiner for recriado.

Foram habilitados, quando configurados:

- traces das requisições ASP.NET Core, exceto `/health`, `/health/live` e
  `/health/ready`;
- métricas HTTP do ASP.NET Core;
- métricas do runtime .NET;
- identificação estável do serviço e versão do assembly;
- exportação de métricas e traces pelo protocolo OTLP.

Logs não são exportados pelo OpenTelemetry neste incremento. O logging HTTP
seguro e correlacionado continua no console da aplicação, sem corpo, query
string, token ou valores da rota.

### O que o log registra em uma falha

| Situação                                     | Nível       | Conteúdo                                                                                                        |
| -------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| Erro interno (500)                           | Error       | `Unhandled exception of type <tipos> at <quadros>`, em uma linha                                                |
| Pedido cancelado pelo cliente                | Information | Só a linha de conclusão, com status 499. O cliente não recebe resposta                                          |
| PDF ou auditoria do PDF que falhou           | Warning     | Tipo do relatório e tipos das exceções. A pessoa recebe 503                                                     |
| Comando recusado pelo banco                  | Error       | Texto do comando do EF Core com parâmetros ocultos. Pode aparecer também em um conflito respondido com 409      |

Os tipos vão da exceção externa à causa, separados por ` < `, com o código do
PostgreSQL entre colchetes: `DbUpdateException < PostgresException[23505]`. Os
quadros são os métodos percorridos. A mensagem da exceção nunca é gravada, porque
pode trazer nome, placa ou trecho do relatório. Use o `CorrelationId` da resposta
para achar o pedido e os quadros para achar a linha do código.

O publicador da OCI lê somente as linhas de conclusão. As linhas de falha não
casam com o padrão dele e ficam no console do contêiner. O status 499 é publicado
como os demais e não conta como erro 5xx.

## Configuração

Para manter desenvolvimento e testes independentes de uma plataforma externa,
o padrão é:

```json
{
  "Observability": {
    "Enabled": false,
    "ServiceName": "controle-acesso-veiculos-api"
  }
}
```

Em container, configure somente quando houver um collector OTLP acessível:

```dotenv
OTEL_ENABLED=true
OTEL_SERVICE_NAME=controle-acesso-veiculos-api
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4317
```

O Compose encaminha essas opções como `Observability__Enabled`,
`Observability__ServiceName` e `OTEL_EXPORTER_OTLP_ENDPOINT`. O repositório não
cria um collector porque endereço, armazenamento e operação ainda não foram
decididos. Habilitar a exportação sem um receiver acessível não deve derrubar a
API, mas produz falhas internas do exporter e não gera observabilidade útil.

Outras opções padronizadas do exporter, como protocolo, timeout, headers e
atributos de resource, podem usar as variáveis `OTEL_*` documentadas pelo
OpenTelemetry. Headers de autenticação devem vir do mecanismo de segredos.

### Transporte direto para o OCI APM no piloto

O [overlay opcional do Compose](../../infrastructure/docker/docker-compose.oci-apm.yml)
permite ao backend enviar traces e métricas por HTTP/protobuf ao domínio OCI APM
de São Paulo. Só use o overlay com uma imagem que inclua esse suporte e com
domínio, retenção, franquia e egress aprovados. A instalação padrão continua
usando o Compose de produção correspondente à versão publicada.

A configuração privada do overlay recebe `OCI_APM_ENDPOINT`, que é a URL HTTPS
base do domínio, e `OCI_APM_INGESTION_KEY_FILE`, o caminho do arquivo protegido
que contém a chave privada de ingestão. O Compose monta o arquivo apenas no
backend. A chave recebe o prefixo exigido no cabeçalho Authorization em memória.
O endpoint e o caminho ficam na configuração privada, e a chave deve permanecer
fora de `.env`, Terraform state, logs, Git, Wiki e questões de acompanhamento.
Confirme que o UID do backend tem leitura do arquivo e que o host restringe
leitura e escrita às identidades operacionais autorizadas.

A exportação usa endpoints distintos para traces privados e métricas. A amostragem
de traces começa em 5% e é ajustável por `OCI_APM_TRACE_SAMPLE_RATIO`. Isso reduz o
volume esperado. A capacidade do plano deve ser conferida usando `SpanIngestions`
e as métricas de consumo do domínio. A coleta dos logs do aplicativo continua
pelo OCI Logging, com o arquivo de stdout aprovado no Terraform.

Para preparar a janela, renderize o Compose de produção junto com o overlay em
ambiente restrito e confirme apenas a montagem do segredo, o endpoint do domínio e
a ausência de novas portas. Preserve quaisquer overlays que já façam parte da
implantação. Após autorização, valide prontidão, execute um fluxo fictício sem
dados pessoais, confirme os sinais no painel e registre a versão. O rollback
usa a definição Compose anterior, recria apenas o backend e verifica prontidão
e autenticação. Se a ingestão falhar, mantenha os sinais locais, registre o
problema e reverta o piloto durante a janela.

### Coleta restrita com identidade da VM

O [publicador de logs](../../infrastructure/oci/homologation/scripts/publish_sanitized_app_logs.py)
é uma alternativa quando a configuração gerenciada do agente não consegue
aplicar o filtro. Ele lê apenas o backend da homologação e reconstrói eventos
de conclusão HTTP para as rotas auth/providers, access-records/open e
operations/daily-summary. O JSON contém método, rota fixa, status, duração e
o horário de origem. Campos extras, valores de rotas, query strings, corpos,
cabeçalhos e demais linhas são descartados antes da chamada OCI.

O serviço requer Docker e OCI CLI no host, identidade de instância restrita
ao grupo de logs e um arquivo de ambiente root-only com CAV_APPLICATION_LOG_ID.
Instale o publicador em /usr/local/lib/cav-ops/publish_sanitized_app_logs.py e
use as [unidades systemd](../../infrastructure/oci/homologation/systemd).
Execute uma vez antes de habilitar o timer e confirme a presença de um
registro pelo OCI Logging Search. Mantenha somente um coletor para o recorte.
Desabilitar o timer suspende a coleta sem recriar a aplicação.
Credenciais humanas não são usadas.

O checkpoint só avança se todos os lotes forem aceitos. Reinício ou falha
permite repetir eventos, com ID estável por linha. O horizonte de recuperação
é limitado a dez minutos e 2.000 linhas do Docker por execução. Esse fluxo
de telemetria não é a fonte da auditoria de negócio.

## Privacidade e segurança

A instrumentação automática não substitui a revisão de telemetria. Neste recorte:

- não há instrumentação de corpos, headers de autorização ou SQL; nomes dos
  parâmetros de query podem aparecer, mas seus valores são redigidos;
- a API rejeita o startup se o ambiente tentar desativar a redação dos valores de
  query string;
- health checks não geram traces, reduzindo volume e ruído operacional;
- nomes de serviço não devem identificar pessoa, dispositivo ou unidade sensível;
- o endpoint OTLP deve usar TLS e autenticação fora da rede local confiável;
- o collector deve aplicar menor privilégio, retenção e restrição de acesso;
- atributos novos e instrumentações de banco exigem nova análise de privacidade.

## Verificação em homologação

1. Disponibilizar um collector compatível com OTLP em rede restrita.
2. Configurar endpoint e credenciais pelo ambiente de homologação.
3. Iniciar a API com `OTEL_ENABLED=true`.
4. Executar `/health/ready`, login fictício e um fluxo operacional com dados de
   teste.
5. Confirmar métricas HTTP/runtime e traces das rotas operacionais.
6. Confirmar que health checks, corpos, valores de query string, tokens,
   credenciais, connection strings e dados pessoais não aparecem.
7. Interromper temporariamente o collector e comprovar que a API continua
   atendendo requisições.
8. Registrar versão, horário, resultado e responsável pelo ensaio.

## Alertas e SLOs para validar

Os sinais iniciais para discussão em homologação são:

| Sinal                          | Uso esperado                                       | Decisão pendente                       |
| ------------------------------ | -------------------------------------------------- | -------------------------------------- |
| readiness indisponível         | detectar perda de acesso ao PostgreSQL             | janela, severidade e responsável       |
| proporção de HTTP 5xx          | detectar falha da API                              | limite, período e exceções             |
| duração por rota normalizada   | detectar degradação sem expor valores da URL       | percentil e objetivo por fluxo         |
| saturação de CPU, memória e GC | dimensionar a API                                  | limites e capacidade da infraestrutura |
| ausência de telemetria         | detectar API, collector ou exportação indisponível | tolerância e canal de escalonamento    |

Nenhum valor de SLO ou alerta deve ser tratado como compromisso institucional
antes de medir carga real e definir horário de suporte, destinatários e processo
de resposta a incidentes.

## Ensaio isolado de 06/12/2026

A API v0.6.1, fonte `2d2cd0b`, exportou traces e métricas HTTP para
OpenTelemetry Collector 0.166.0, com PostgreSQL fictício e rede interna
do Docker. A captura confirmou a rota normalizada de acessos em aberto,
a exclusão de health checks dos traces e a ausência do valor de query
sentinela e do token. Após parar o collector, a consulta protegida e a
prontidão seguiram funcionando. O ensaio não exigiu mudanças na VM.

Na consulta OCI do mesmo dia, o compartimento da homologação não
retornou um domínio APM. A evidência local cobre emissão e transporte
OTLP. Para validar a operação em nuvem, registre o domínio e confirme
a chegada dos sinais pelo Trace Explorer após o provisionamento aprovado.

A estimativa inicial de APM pressupõe um domínio **Always Free**, com até
1.000 spans/hora por região e retenção de traces de 31 dias. Antes de
habilitar o piloto, confira a disponibilidade da franquia, a estimativa
dos serviços adjacentes e a configuração efetiva do plano. Defina
amostragem conservadora e monitore `SpanIngestions`.

O APM recebe OTLP por HTTPS em rotas distintas de traces e métricas.
Valide a configuração por sinal e mantenha a chave privada de ingestão
no mecanismo de segredos da implantação. Nenhuma chave deve ir para TF
state, logs, Wiki ou Git. A busca inicial deve usar uma janela curta,
roteiro fictício e rótulo do serviço, sem identidade de usuário.

[Endpoints e autenticação OTLP](https://docs.oracle.com/en-us/iaas/application-performance-monitoring/doc/configure-opentelemetry.html) ·
[Limites Always Free](https://docs.oracle.com/en-us/iaas/application-performance-monitoring/doc/application-performance-monitoring-terminology.html)

## Operação na homologação — 14/12/2026

### Sinais e onde consultá-los

| Sinal                       | Origem                                            | Onde consultar (OCI, compartimento da homologação)                 | Retenção             |
| --------------------------- | ------------------------------------------------- | ------------------------------------------------------------------ | -------------------- |
| CPU e memória da VM         | Oracle Cloud Agent (`oci_computeagent`)           | Monitoring e painel de sinais operacionais                         | 90 dias (Monitoring) |
| Traces da API               | OTLP da v0.7.4 para o domínio APM Always Free     | APM › Trace Explorer; `SpanIngestions` (`oci_apm`)                 | 31 dias (APM)        |
| Métricas HTTP e .NET da API | OTLP para o APM (`oracle_apm_monitoring`)         | Monitoring e painel                                                | 90 dias              |
| Logs da aplicação           | publicador do #1006 (três rotas GET normalizadas) | Logging › `cav-hml-app-observability`; consulta `cav_hml_api_http` | 30 dias              |
| Logs do WAF                 | log de serviço                                    | Logging › `cav-hml-security`                                       | 30 dias              |
| Entrega de alertas          | Notifications (`oci_notification`)                | `DeliveredMessagesCount` por tópico                                | 90 dias              |

O painel **DAT homologação - sinais operacionais** reúne essas fontes. Ele fica em
Observability & Management › Management Dashboards, no compartimento da
homologação, é acessível somente por IAM e não tem URL pública. Ele tem 16 gráficos
consultados por MQL no Monitoring, em quatro linhas:

1. entrada pública: requisições, erros 5xx e 4xx, tempo de resposta e backends
   sem saúde no Load Balancer;
2. WAF e API: requisições avaliadas pelo WAF, latência HTTP, exceções e memória
   do processo .NET;
3. VM e banco: CPU e memória da VM, uso do volume do PostgreSQL e atraso do
   arquivamento WAL;
4. continuidade: heartbeat do publicador WAL, idade do backup-base e spans
   ingeridos pelo APM.

A definição versionada está em
[`management-dashboard.json`](../../infrastructure/oci/homologation/observability/management-dashboard.json),
com identificadores substituídos por marcadores `TMP_*`. Para recriar o painel,
substitua `TMP_compartment_id` e os demais marcadores por identificadores novos
no formato OCID e use `oci management-dashboard dashboard import`, ou use a
importação do Console, que solicita o compartimento. Os logs continuam na
consulta salva `cav_hml_api_http` do Logging. O painel e as consultas não exibem
corpo de requisição, query string, token nem identidade de usuário.

### Alertas

| Alarme        | Regra                | Destino                               |
| ------------- | -------------------- | ------------------------------------- |
| CPU da VM     | média de 5 min > 85% | tópico `cav-hml-observability-alerts` |
| Memória da VM | média de 5 min > 90% | tópico `cav-hml-observability-alerts` |

O tópico tem uma assinatura de e-mail do responsável de infraestrutura,
confirmada (`ACTIVE`). O endereço não é versionado.

Ensaios de 14/12/2026:

1. Um alarme descartável, avaliando uma métrica sintética em namespace próprio,
   entrou em `FIRING` e foi removido antes da assinatura operacional.
2. Com a assinatura `ACTIVE`, foi publicada **uma** notificação de teste
   identificada como `[TESTE CAV #500]`. A OCI registrou
   `PublishedMessagesCount = 1` e `DeliveredMessagesCount = 1` (`EMAIL`) no mesmo
   minuto.

### Procedimento de resposta

1. Ao receber um alerta, confirme no painel se o sinal persiste por mais de
   10 minutos e se a prontidão pública (`/api/health/ready`) responde 200.
2. Para CPU ou memória sustentada, consulte o estado dos contêineres pelo painel
   somente leitura ou pela CLI restrita da #501 e verifique `http.server.request.duration`
   e `dotnet.gc.*` no painel.
3. Se apenas o frontend estiver degradado, use `cav-container-restart-frontend`.
   Para backend ou banco, siga o rollback por digest de
   `versioned-container-deployment.md`. Não reinicie o PostgreSQL sem o
   procedimento de backup da #311/#312.
4. Registre na issue de incidente o horário, o sinal, a ação e o resultado, sem
   saída bruta, IP, OCID ou dado pessoal.
5. Se o próprio canal falhar (`DeliveredMessagesCount = 0` após um disparo),
   reconfirme a assinatura e repita uma única notificação de teste identificada.

### Consumo e limites medidos

Janela de 24 h encerrada em 14/12/2026, às 23h UTC, após a promoção da v0.7.4:

| Serviço       | Medido                                                      | Limite de referência                     |
| ------------- | ----------------------------------------------------------- | ---------------------------------------- |
| APM, spans    | 5 spans (máximo de 3 por hora) com amostragem de 5%         | 1.000 spans/hora (Always Free)           |
| APM, métricas | ~0,95 MB; **39 payloads recusados** com `PAYLOAD_THROTTLED` | franquia Always Free de métricas         |
| Logging       | ~1,3 MB (quase todo do WAF) e < 1 KB da aplicação           | 10 GB/mês                                |
| Notifications | 2 e-mails entregues                                         | 1.000 e-mails/mês                        |
| Monitoring    | métricas padrão da VM e dois alarmes                        | dentro da franquia de métricas e alarmes |

As recusas afetaram somente métricas OTLP. Spans e logs não foram recusados. A
causa é o leitor periódico padrão do OpenTelemetry .NET, que exporta a cada
60 s. O override `docker-compose.oci-apm.yml` passa a definir
`OTEL_METRIC_EXPORT_INTERVAL` como 300.000 ms por padrão
(`OCI_APM_METRIC_EXPORT_INTERVAL_MS`), o que reduz o volume em 5 vezes. A
mudança vale na próxima recriação do backend. Depois dela, confira se
`PayloadRejections` voltou a zero.

## Pendências para produção

- escolher e proteger collector, backend de métricas/traces e armazenamento;
- definir TLS, autenticação, rede, segregação e rotação de credenciais;
- definir retenção e controle de acesso da telemetria;
- revisar painéis e alertas da homologação para produção, com destinatários institucionais;
- calibrar sampling, cardinalidade e custo com carga real;
- integrar alertas ao procedimento de incidente e contingência;
- testar indisponibilidade do collector e recuperação do pipeline;
- designar responsáveis técnicos e institucionais.
