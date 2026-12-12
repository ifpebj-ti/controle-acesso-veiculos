# Ensaio local de observabilidade com Grafana

Em 12/12/2026, uma instância local de Grafana LGTM recebeu e devolveu os três
sinais OTLP sintéticos abaixo. O ensaio confirma o caminho entre o receptor, o
armazenamento e as fontes de dados do painel. A aplicação hospedada, sua rede e
a coleta da OCI não fizeram parte do laboratório.

## Resultado

| Sinal    | Ingestão local                                         | Consulta pelo Grafana                                                       |
| -------- | ------------------------------------------------------ | --------------------------------------------------------------------------- |
| Métricas | Gauge sintético, HTTP 200                              | Prometheus retornou a série `cav_lab_telemetry_probe`.                      |
| Logs     | Evento informativo com marcador sintético, HTTP 200    | Loki retornou o marcador `cav-telemetry-smoke` filtrado por `service_name`. |
| Traces   | Span sintético com identificadores fictícios, HTTP 200 | Tempo retornou o span pelo trace ID. O log também recebeu o mesmo trace ID. |

O Grafana 13.3.2 reportou banco saudável. O container LGTM 0.43.0 rodou em
Linux AMD64 com limite de 2 CPUs e 2.500 MiB, sem portas publicadas em interfaces
externas e sem dados, credenciais ou configurações da homologação.

## Como reproduzir

Use apenas uma máquina de ensaio, sem encaminhamento das portas. O digest
identifica a imagem efetivamente usada. O container armazena os dados do
laboratório apenas durante sua execução.

```bash
docker run --rm -d --name cav-grafana-lab \
  --cpus 2 --memory 2500m \
  -p 127.0.0.1:17300:3000 -p 127.0.0.1:17318:4318 \
  grafana/otel-lgtm@sha256:6e5adca86c16a083ab3b0b64a2b023e0edf2ab4aafd2135482fabc2e0e443de2
```

1. Aguarde `http://127.0.0.1:17300/api/health` informar `database: ok`.
2. Envie dados OTLP/HTTP fictícios ao receptor local em
   `http://127.0.0.1:17318`. Use as rotas `/v1/metrics`, `/v1/logs` e
   `/v1/traces`, com `service.name=cav-lab-synthetic`.
3. No Explore, consulte a métrica em Prometheus, o marcador no Loki
   (`{service_name="cav-lab-synthetic"} |= "cav-telemetry-smoke"`) e o trace
   pelo ID em Tempo. Use uma janela que inclua o horário de ingestão.
4. Encerre com `docker stop cav-grafana-lab`.

## Próximo ensaio na OCI

O [ADR 0012](../architecture/decisions/0012-oci-native-pilot-observability.md)
mantém OCI Monitoring, Logging e APM como arquitetura operacional proposta.
A [#500](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/500)
continua aberta para validar ingestão da API, retenção, acesso administrativo
privado, limites de consumo e alertas. O [runbook de observabilidade](../operations/observability.md)
descreve os controles de exportação dos sinais da aplicação.

A distribuição LGTM usada acima é indicada pelo fabricante para desenvolvimento,
demonstração e testes. Para avaliação na VM compartilhada, primeiro confira
capacidade, revisão das imagens, autenticação e rede privada. Registre
separadamente as evidências de logs da aplicação, traces, métricas e alertas.
A montagem de um painel não concede gestão dos contêineres, que segue na
[#501](https://github.com/ifpebj-ti/controle-acesso-veiculos/issues/501).

- [Grafana Docker OpenTelemetry LGTM](https://grafana.com/docs/opentelemetry/docker-lgtm/)
- [OpenTelemetry e APM na OCI](https://docs.oracle.com/en-us/iaas/application-performance-monitoring/doc/configure-opentelemetry.html)
