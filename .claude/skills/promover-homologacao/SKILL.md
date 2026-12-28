---
name: promover-homologacao
description: Promove uma release publicada para a homologação na VM da OCI, com ensaio em cópia isolada, backup conferido, troca com volta automática e remoção do acesso temporário. Use quando pedirem para atualizar, promover ou voltar a versão do site de homologação.
---

# Promover a homologação

Exige autorização de José para esta promoção e para a entrada temporária no Bastion. José faz o login na Oracle; nunca peça senha ou código. O [runbook](../../../docs/operations/versioned-container-deployment.md) explica o ambiente, e o último registro em `docs/validation/release-*-rollout-*.md` mostra os valores esperados.

## 1. Antes de tocar na VM

1. A release existe, o pipeline da tag passou e os dois digests das notas são os do registro, com `linux/amd64`.
2. `gh attestation verify oci://IMAGEM@DIGEST -R ifpebj-ti/controle-acesso-veiculos` sai com 0 e aponta para a tag. Confira o código de saída, porque sem terminal o comando não escreve nada.
3. Gere o SQL idempotente no commit da tag, a partir da última migration instalada, com `dotnet ef migrations script ORIGEM --idempotent`. Leia o SQL e guarde o SHA-256.
4. Suba as imagens oficiais em ambiente local com dados fictícios e rode `scripts/smoke.py URL CONTAS --write`.
5. `scripts/compare_api.sh IMAGEM_ATUAL IMAGEM_CANDIDATA`, com os digests do backend. Sai com 1 se a API retirou ou apertou algo. Confira se está no changelog e se uma aba aberta com a versão antiga ainda funciona. Se não, avise para recarregar o site.

## 2. Acesso temporário

Guarde a lista de permissão atual do Bastion, acrescente só o endereço deste computador e abra uma sessão curta. **Remova a entrada no fim, mesmo se algo falhar.** A atualização da lista substitui a lista inteira, então envie os valores antigos junto. Não use a stack do Resource Manager.

Criar a sessão pode levar mais de um minuto e meio. Se o comando passar do tempo, liste as sessões do Bastion antes de criar outra, porque ela costuma existir. No fim, encerre também a sessão da Oracle com `oci session terminate`.

## 3. Ensaio na VM

1. Copie os arquivos para uma pasta de `root` com modo 700.
2. `scripts/upgrade_rehearsal.sh CONTAINER_POSTGRES upgrade.sql`. Pare se os fatos antigos mudarem ou se a contagem divergir.
3. Execute as consultas prévias da versão, descritas no documento `release-*-promotion-preflight.md`.
4. Descubra a lista de arquivos do Compose nos rótulos dos contêineres em uso. Escreva `old` com essa lista e `new` com ela mais um arquivo que só troca as duas imagens por digest. Prove duas coisas, sem imprimir a configuração:
   - `old config --hash` é igual ao hash dos contêineres em uso, senão a volta não restaura o que existe hoje;
   - a única diferença entre `old` e `new` são as duas imagens.
5. Baixe as imagens com `docker pull`. `compose pull` pode pular o serviço pela política de pull.

## 4. Troca

Rode `scripts/promote.sh` pelo `systemd-run`, para a queda do SSH não interromper no meio. Ele publica o backup protegido, para a API, confere a cópia de corte restaurada, aplica o SQL e troca as imagens. Se falhar depois da parada, religa as imagens antigas. O banco nunca é revertido por ele.

Use sempre `--no-deps backend frontend`. O PostgreSQL usa outros arquivos de Compose e não pode ser recriado.

## 5. Conferência

- `scripts/smoke.py URL ARQUIVO_DE_CONTAS`. Se a conta de teste não entrar, não redefina senha nem gere token: registre que o login não foi verificado na VM.
- Início do login Google: 302 com o `redirect_uri` público.
- Logs sem erro, publicação de logs, temporizadores e APM ativos.
- Volte às imagens anteriores se prontidão, login ou registro de acesso falhar.

## 6. Encerramento

1. Guarde na pasta da release, só para `root`: cópia de corte, SQL, `old`, `new` e o log. Apague o resto.
2. Encerre a sessão, remova a entrada do Bastion e confirme que a lista voltou ao tamanho original.
3. Registre em `docs/validation/` o que foi ensaiado, o que foi feito e o que ficou sem verificar. Sem IP, OCID, conta ou dado de pessoa.
