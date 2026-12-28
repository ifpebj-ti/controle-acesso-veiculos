# Documentação do projeto

Aqui ficam os guias que acompanham o código. A [Wiki](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki) explica o produto, os
requisitos e o projeto acadêmico. Em caso de diferença, vale o código da `main`.

## Começar

| Quero | Documento |
| --- | --- |
| Conhecer o sistema | [README](../README.md) e [visão do projeto](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Visao-do-Projeto) |
| Executar na minha máquina | [Ambiente local](development/local-environment.md) e [dados fictícios](../infrastructure/demo/README.md) |
| Saber onde mexer no código | [Mapa do projeto](development/project-map.md) |
| Contribuir | [Como contribuir](../CONTRIBUTING.md) e [convenção de commits](development/commit-conventions.md) |
| Saber o que está pronto | [Status na Wiki](https://github.com/ifpebj-ti/controle-acesso-veiculos/wiki/Status-do-Projeto) e [changelog](../CHANGELOG.md) |

## Regras e contratos

- [Quem pode fazer o quê](architecture/transport-authorization-matrix.md)
- [Placas](architecture/vehicle-plate-policy.md) e [categorias de acesso](development/access-category-catalog.md)
- [Prazo de saída da entrada rápida](development/exit-deadline-contract.md)
- [Eventos](development/event-authorization-query.md)
- [Códigos de conflito (409)](development/conflict-codes.md)
- Frota: [veículos](development/fleet-catalog-contract.md), [motoristas](development/fleet-driver-contract.md) e [tempo de uso](development/fleet-duration-metric.md)
- [Pré-cadastro de condutores](development/campus-driver-registry-contract.md)
- [Registros em papel](development/paper-reconciliation-contract.md)
- [Relatórios e PDF](development/administrative-report-contract.md)

## Desenvolvimento e qualidade

- [Frontend](../src/frontend/README.md) e [tokens de interface](development/frontend-design-tokens.md)
- [CI/CD](development/ci-cd.md) e [Quality Gate](development/required-quality-gate.md)
- [Cobertura de testes](development/test-coverage.md) e [gate do backend](development/backend-coverage-gate.md)
- [Dependências fixadas](development/dependency-overrides.md)
- [Quadro do projeto](development/project-board.md)
- [Agentes e skills do Claude Code](development/claude-code-guide.md)

## Operação

- **Versões:** [cadência](operations/release-cadence.md), [automação](operations/release-automation.md), [notas](releases/README.md), [implantação e volta](operations/versioned-container-deployment.md) e [desligamento](operations/homologation-shutdown.md)
- **Homologação:** [preparação da OCI](operations/oci-homologation-preflight.md), [Terraform](../infrastructure/oci/homologation/terraform/README.md) e [borda HTTPS](../infrastructure/oci/homologation/edge/README.md)
- **Certificado:** [renovação](operations/tls-certificate-renewal.md) e [verificação pública](operations/public-tls-verification.md)
- **Google:** [configuração](operations/google-oidc-setup.md) e [o que fazer se ele cair](operations/google-identity-contingency.md)
- **Backup e recuperação:** [retenção e continuidade](operations/data-retention-and-continuity.md), [backup na OCI](../infrastructure/oci/backup/README.md), [arquivo contínuo do banco](operations/postgresql-wal-archive.md), [laboratório de recuperação pontual](operations/postgresql-pitr-lab.md) e [exercício de recuperação](operations/homologation-recovery-exercise.md)
- **Acompanhamento:** [observabilidade](operations/observability.md), [teste de carga](operations/load-testing.md), [gestão dos contêineres](operations/container-management.md) e [painel somente leitura](operations/container-management-panel.md)
- **Rotina do campus:** [formulário de contingência](operations/contingency-record-template.md), [correção de acesso](operations/access-correction-review.md) e [correção de quilometragem](operations/mileage-correction-review.md)

## Segurança

A [central de segurança](security/README.md) reúne autenticação, modelo de ameaças,
desenvolvimento seguro e testes dinâmicos. Para relatar uma falha, siga a
[política de segurança](../SECURITY.md).

## Decisões de arquitetura

- [ADR 0001 - Ciclo de vida seguro de sessões](architecture/decisions/0001-secure-session-lifecycle.md)
- [ADR 0002 - Retenção de dados e backup protegido na OCI](architecture/decisions/0002-data-retention-and-oci-backup.md)
- [ADR 0003 - Key ring persistente e protegido do ASP.NET Core](architecture/decisions/0003-protected-data-protection-key-ring.md)
- [ADR 0004 - Topologia segura e econômica da homologação na OCI](architecture/decisions/0004-oci-homologation-topology.md)
- [ADR 0005 - Google OIDC com autorização local e acesso de emergência](architecture/decisions/0005-google-oidc-and-emergency-access.md)
- [ADR 0006 - Borda de homologação protegida pelo OCI WAF](architecture/decisions/0006-oci-waf-protected-homologation-edge.md)
- [ADR 0007 - Revisão auditada de correções de acesso](architecture/decisions/0007-audited-access-correction-review.md)
- [ADR 0008: renovação automatizada do certificado TLS](architecture/decisions/0008-automated-tls-certificate-renewal.md)
- [ADR 0009 - Acesso temporário de contas fictícias na homologação](architecture/decisions/0009-temporary-synthetic-test-access.md)
- [ADR 0010 - Gestão protegida dos contêineres da homologação](architecture/decisions/0010-protected-container-management.md)
- [ADR 0011 - Reconciliação do papel com conferência assíncrona](architecture/decisions/0011-paper-reconciliation-and-asynchronous-review.md)
- [ADR 0012 - Observabilidade gerenciada pela OCI no piloto](architecture/decisions/0012-oci-native-pilot-observability.md)
- [ADR 0013 - Painel visual somente leitura para os contêineres da homologação](architecture/decisions/0013-read-only-container-panel.md)
- [ADR 0014 - Arquivamento contínuo de WAL nativo para o OCI Object Storage](architecture/decisions/0014-native-wal-archive-to-oci-object-storage.md)
- [ADR 0015 - Confirmação da exportação PDF pela conta Google](architecture/decisions/0015-google-account-confirmation-for-pdf-export.md)

## Evidências e pesquisa

- [Evidências e validações](validation/README.md), com o [índice acadêmico](validation/academic-delivery-index.md)
- [Revisão do backlog de 02/11/2026](development/backlog-review-2026-11-02.md)
- [Evoluções acadêmicas e TCC](research/academic-evolution-options.md), [origem dos dados](research/alpr-data-provenance.md), [ensaio de câmera](research/camera-bench-protocol.md) e [sugestão local de placa](research/local-plate-suggestion.md)
- [Registros históricos de operação](operations/release-0.5.0-promotion-plan.md) e [acesso temporário dos professores](operations/temporary-professor-test-access.md)

## Como manter

- Mudou um contrato ou comportamento? Atualize o guia da área no mesmo PR.
- Um registro datado não é reescrito. O novo resultado vira outro registro.
- Merge na `main` não é implantação, e implantação não é aceite do campus. Diga qual dos três aconteceu.
- Senha, chave, conta de teste e dado real não entram na documentação.
- A Wiki é atualizada depois do merge, em tarefa separada.
