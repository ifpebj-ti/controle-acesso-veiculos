# Contrato do avatar Google na sessão — #859

Implementação candidata sobre a main `fdaa9f9`. A API hospedada ainda
não oferece o campo. A emissão exige `Authentication__Google__Enabled=true`
e `Authentication__Google__AvatarEnabled=true`, com o leitor compatível
já publicado. O override de Google do Compose usa `GOOGLE_AVATAR_ENABLED`
para fornecer a configuração. O valor padrão é falso.

## Contrato com o frontend

Acrescentar `user.avatarUrl` às respostas existentes de `POST /auth/login`
e `POST /auth/refresh`. Na composição habilitada, o campo é uma string com
o valor fixo `/api/auth/avatar` ou `null`. Desconsiderar valores fora desse
contrato. A sessão é obtida após o callback Google por meio do refresh
existente. O redirecionamento continua com o resultado da autenticação.

Exemplos fictícios do objeto `user` dentro do JSON de sessão:

```json
{
  "id": 41,
  "email": "porteiro.ficticio@example.test",
  "profileName": "Porteiro",
  "requiresPasswordChange": false,
  "avatarUrl": "/api/auth/avatar"
}
```

```json
{
  "id": 42,
  "email": "admin.ficticio@example.test",
  "profileName": "Administrador",
  "requiresPasswordChange": false,
  "avatarUrl": null
}
```

Uma sessão local, uma sessão Google sem foto válida ou uma sessão sem
referência disponível recebe `null`. O cliente também aceita ausência do
campo para continuar compatível com a API anterior. O schema antigo do
frontend é estrito. Promover primeiro o leitor compatível, ou manter a
emissão desligada e omitir o campo até todos os clientes ativos aceitarem
a propriedade.

A rota autenticada `GET /api/auth/avatar` utiliza o token **da aplicação**
no cabeçalho Authorization e resolve somente a conta e a família da sessão
corrente. Não recebe ID, e-mail ou URL como parâmetro. A resposta é
`200` com imagem JPEG, PNG ou WebP validada, `401` para sessão inválida
ou `404` quando não há imagem apta a servir. Respostas autorizadas da rota usam
`Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff`.

Use o cliente autenticado para buscar a imagem, valide tipo e tamanho e
apresente a imagem como data URL em memória, conforme o `img-src` atual.
A URL da rota em uma tag `img` não envia o cabeçalho da sessão.
Mantenha o ícone durante loading, ausência ou falha. Ao trocar a sessão
ou sair, cancele a requisição e descarte a imagem e qualquer resposta
atrasada. A falha de avatar não deve encerrar nem renovar a sessão por si
só. O avatar decorativo usa texto alternativo vazio se o perfil já está
identificado ao lado.

## Origem e privacidade

O backend considera o claim opcional `picture` da identidade Google
validada somente após o vínculo local bem-sucedido. O OIDC já pede
`openid`, `email` e `profile`, com `SaveTokens=false`. Não ampliar
escopos nem repassar tokens Google ou URL do provedor ao navegador.
[Documentação Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect#an-id-tokens-payload).

A lista inicial aceita somente HTTPS em `lh3.googleusercontent.com`,
porta padrão, com host exato e sem credenciais embutidas ou fragmento.
A busca parte do backend, sem cookies ou autorização Google, com
redirecionamento desativado, timeout curto, tamanho máximo de 256 KiB e
conferência da assinatura do formato declarado. SVG e HTML ficam fora. Falhas são
best-effort e não interferem no login ou refresh.

Manter a referência apenas em cache volátil e limitado, identificada pela
família autenticada e pela conta local. A expiração fica limitada ao
menor valor entre a expiração da sessão e o TTL do cache. Em logout,
desativação ou revogação, a rota deve negar acesso conforme as regras da
sessão. Uma reinicialização da API pode fazer o ícone reaparecer até nova
autenticação Google. Não gravar fotos, URL original ou credenciais no banco,
na auditoria, em logs ou em armazenamento persistente do navegador.
Upload, edição e ampliação de permissões ficam fora.

## Testes de aceite antes da publicação

- Sessões Google com e sem claim, sessões locais e pacote anterior do frontend.
- Login negado antes de qualquer busca e isolamento entre famílias e contas.
- Refresh, logout, revogação, troca de conta e avatar ausente em cache frio.
- Resposta não permitida, redirecionamento, timeout, conteúdo inesperado e
  limite de bytes, usando fixtures e transporte simulado.
- Ícone de fallback, resultado atrasado depois de trocar de conta e CSP
  atual preservada.
