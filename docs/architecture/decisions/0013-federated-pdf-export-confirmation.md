# ADR 0013 — Confirmação adicional para exportação PDF com login Google

- **Estado:** proposta para revisão técnica e operacional
- **Data:** 09/12/2026
- **Rastreabilidade:** Issue #699, com dependências #441 e #693

## Contexto

O Setor de Transporte consulta relatórios com sessão Google. A geração dos PDFs
exige confirmação da senha vigente de uma conta local elegível. O login Google
continua seguindo o [ADR 0005](0005-google-oidc-and-emergency-access.md).

O Google fornece `auth_time` como horário da última autenticação da conta
Google quando o aplicativo tem os requisitos e a configuração necessários.
A documentação do provedor afirma que o aplicativo não pode solicitar uma nova
autenticação da conta a pedido. Seleção de conta, consentimento e emissão do
token são eventos distintos de uma confirmação do titular para uma exportação.
A renovação da sessão DAT também só comprova a continuidade dessa sessão.
[Google Security Bundle][google] · [Google OpenID Connect][google-oidc] · [OpenID Connect Core][oidc]

## Proposta

Manter a consulta por sessão Google e avaliar WebAuthn com verificação do usuário
por exportação. A sessão existente continua identificando a conta DAT e
concedendo a função por autorização local. A credencial WebAuthn serve à
confirmação adicional e pertence à origem do DAT.
[WebAuthn][webauthn] · [NIST SP 800-63B][nist]

- Antes de habilitar o fluxo, definir inscrição e recuperação verificadas com
  Transporte e Administração. A inscrição não pode ser concedida apenas pela
  posse de uma sessão Google já aberta. Vincular a chave pública à conta DAT
  canônica e definir revogação e tratamento de perda do autenticador.
- Criar uma intenção com duração curta no servidor, vinculada à conta, à sessão
  vigente, ao tipo de relatório e aos filtros normalizados. Mostrar ao titular
  o tipo e o período antes da confirmação.
- Na conclusão, validar a credencial cadastrada, assinatura, origem, RP ID,
  desafio e verificação do usuário. Conferir CSRF, estado da conta e perfil
  vigentes antes do consumo. Consumir a intenção atomicamente e gerar no máximo
  uma exportação para ela. Se a geração falhar depois do consumo, uma nova
  tentativa exige intenção e confirmação próprias.
- Preservar os limites, a resposta sem cache e a autoria da exportação atual.
  Registrar apenas resultado e metadados mínimos da operação. Tokens Google,
  segredos de sessão, material do autenticador e dados do PDF ficam fora de
  logs e do histórico de auditoria.

## Critérios para o protótipo

- Demonstrar inscrição, confirmação, revogação e recuperação em ambiente
  isolado, inclusive dispositivo compartilhado e alternativa institucional
  para o caso de perda do autenticador.
- Cobrir expiração, cancelamento, troca de conta ou sessão, alteração de filtros,
  revogação do perfil entre etapas, concorrência e resposta perdida após consumo.
- Revisar o contrato com o frontend e conferir a experiência com teclado e leitor
  de tela. Validar HTTPS com titulares consentidos e registrar apenas resultados
  sanitizados.

O protótipo depende da revisão da inscrição e da recuperação institucionais.
Até o aceite, vale o [contrato atual](../../development/administrative-report-contract.md).

[google]: https://developers.google.com/identity/siwg/security-bundle
[google-oidc]: https://developers.google.com/identity/openid-connect/openid-connect
[oidc]: https://openid.net/specs/openid-connect-core-1_0.html
[webauthn]: https://www.w3.org/TR/webauthn-3/
[nist]: https://pages.nist.gov/800-63-4/sp800-63b/session/
