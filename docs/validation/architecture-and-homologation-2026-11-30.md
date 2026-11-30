# Revisão de arquitetura e preparação de homologação

Fotografia de 30/11/2026. Código analisado na main `bdb62a14`. O site público
serviu o bundle conhecido da 0.5.0 e respondeu com TLS válido, readiness HTTP
200, Google habilitado e Referrer-Policy no-referrer. Essa observação cobre a
borda pública. Para confirmar versões de containers, recursos e estado do banco,
registre evidências privadas da VM no momento da promoção.

## Padrões comprovados no código

| Padrão | Evidência | O que resolve |
| --- | --- | --- |
| Monólito modular em camadas | [API](../../src/backend/ControleAcessoVeiculos.API/Program.cs), [Application](../../src/backend/ControleAcessoVeiculos.Application/ControleAcessoVeiculos.Application.csproj), [Infrastructure](../../src/backend/ControleAcessoVeiculos.Infrastructure/ControleAcessoVeiculos.Infrastructure.csproj) | Separa HTTP, casos de uso, domínio e persistência na mesma aplicação implantável. |
| Inversão de dependência e repositório | [IVehicleAccessStore](../../src/backend/ControleAcessoVeiculos.Application/AccessRecords/IVehicleAccessStore.cs) e [VehicleAccessStore](../../src/backend/ControleAcessoVeiculos.Infrastructure/AccessRecords/VehicleAccessStore.cs) | A aplicação usa um contrato e o ponto de composição injeta a implementação PostgreSQL. |
| Unidade de trabalho do EF Core | [VehicleAccessStore](../../src/backend/ControleAcessoVeiculos.Infrastructure/AccessRecords/VehicleAccessStore.cs) | O contexto agrupa gravações. As operações com várias etapas delimitam a transação explicitamente. |
| Pipeline de middleware | [Program](../../src/backend/ControleAcessoVeiculos.API/Program.cs) | Encadeia controles de HTTP, autenticação e autorização antes dos endpoints. |
| Provider e hooks | [SessionProvider](../../src/frontend/src/features/authentication/session/SessionProvider.tsx) | React compartilha a sessão e o estado de autenticação com as telas. |
| Cliente HTTP com interceptores | [api.ts](../../src/frontend/src/services/api.ts) | Aplica regras comuns de transporte e tratamento de sessão. A API decide a autorização final. |

## Acoplamento observado e ordem de revisão

- `VehicleAccessStore` reúne entrada, sugestão, consulta, correção, saída e
  suas transações. As extrações de consulta e projeção são as primeiras a
  avaliar, com testes PostgreSQL de duplicidade, concorrência e autoria antes
  de mover limites transacionais. Coordenar com #607.
- `NewAccessPage` reúne o formulário, seleção de evento, sugestão de acesso e
  confirmação de condutor e objetivo. O primeiro recorte é isolar a decisão
  de preencher ou confirmar, preservando o contrato, a ordem de teclado e a
  quantidade de requisições. Medir ganho em clareza e testes.
- `SessionProvider` concentra inicialização, restauração e renovação. Antes de
  qualquer reorganização, caracterizar concorrência, logout e retorno de
  navegação. As atuais correções de login ficam em seus próprios PRs.
- `Program.cs` é o ponto de composição. Se a configuração continuar crescendo,
  agrupar registro por capacidade e manter visível a ordem dos middlewares.
  Os projetos Application e Domain já preservam o sentido das dependências.

O tamanho de um arquivo orienta a leitura. Uma extração vale a pena quando
diminui responsabilidades cruzadas sem espalhar a mesma regra entre camadas.
As mudanças propostas exigem issues e testes próprios.

## Referências de mercado

| Referência | Aplicação ao campus |
| --- | --- |
| [AXIS License Plate Verifier](https://help.axis.com/en-us/axis-license-plate-verifier) usa lista explícita, horários e eventos da câmera. | A placa pode iniciar a consulta ao vínculo e apresentar uma sugestão ao porteiro. Câmera, calibração e abertura física de cancela ficam para um piloto específico. |
| [Verkada — conexões locais](https://help.verkada.com/access-control/integrations-and-alerts/create-a-person-of-interest-from-an-access-user/cross-device-local-connections-for-access-control) mantém certos fluxos entre dispositivos durante perda de conexão com a nuvem. | Priorizar um ensaio de contingência em papel, seguido de conferência, para validar o caminho disponível durante indisponibilidade. |
| [Envoy — histórico de visitas](https://envoy.help/en/articles/14809397-visitor-entry-history-log) expõe alterações com autoria, horário e valores antes/depois. | Priorizar a revisão auditada #607/#613 e a legibilidade #645. Medir se Transporte consegue explicar uma correção usando a trilha. |

## Ensaio de 30/11 ou 01/12

Use a [homologação](https://dat.ernandescosta.me/login), contas autorizadas e
placa, pessoa e evento fictícios identificados como QA. Para o piloto
acompanhado, siga o [runbook](guided-operational-pilot.md).

1. Porteiro: entrar, recarregar uma vez, confirmar o perfil, registrar entrada
   e saída do veículo fictício, localizar no histórico e encerrar a sessão.
2. Transporte: consultar histórico e relatórios, verificar a trilha e confirmar
   que a gestão de contas permanece restrita a Administrador.
3. Administrador: conferir lista de usuários e trilha. Se for ensaiar alteração
   de perfil, use uma conta fictícia separada com autorização.
4. Registrar horário de Brasília, perfil, dispositivo, etapa, resultado
   esperado e observado e versão conhecida. Remover e-mails e dados da sessão
   da evidência que for para o GitHub. Usar o [canal privado](../../SECURITY.md)
   para achados de segurança.

## Publicação e promoção

Conferir semanalmente o lote aprovado e antecipar correções prontas quando
necessário. Encaminhar a 0.5.1 com o recorte de manutenção. Integrar a versão de
rodapé depois da prova conjunta entre build e interface, sem atrasar a
manutenção. O fluxo publicado verifica as duas imagens. A promoção confirma os
digests e compara a configuração, saúde, espaço e rollback da VM antes de
substituir os containers. Repetir o roteiro curto após a troca. [Cadência do
projeto](../operations/release-cadence.md) · [DORA — trabalhar em lotes
pequenos](https://dora.dev/capabilities/working-in-small-batches/).
