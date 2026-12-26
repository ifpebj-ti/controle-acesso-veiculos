# Dados fictícios para demonstração local

O script `Initialize-DemoData.ps1` prepara um conjunto representativo do MVP por
meio dos endpoints normais da API. Ele não acessa o PostgreSQL diretamente, não
cria atalhos de autenticação e não contém credenciais ou dados pessoais reais.

## Proteções

- aceita somente `localhost`, `127.0.0.1` ou outro endereço IP de loopback;
- verifica `/health/ready` antes de escrever;
- solicita credenciais e três senhas locais de demonstração distintas como valores protegidos;
- provisiona cada conta com uma credencial temporária gerada pelo servidor e conclui a troca obrigatória pela API;
- não imprime senha, token ou corpo de erro HTTP;
- reutiliza contas e catálogos fictícios já existentes;
- preserva um acesso e um uso institucional abertos para a demonstração;
- preserva exemplos encerrados para consultas históricas e resumo diário.

Não use o script em ambiente institucional, compartilhado, de homologação real
ou produção. O banco local deve conter apenas dados fictícios e deve poder ser
descartado depois da apresentação.

## Pré-requisitos

1. Stack local iniciada e migrations aplicadas.
2. Administrador local criado pelo procedimento de bootstrap do README principal.
3. PowerShell 7 ou Windows PowerShell 5.1.

## Execução

A partir da raiz do repositório:

```powershell
./infrastructure/demo/Initialize-DemoData.ps1
```

O endereço padrão é `http://127.0.0.1:8080`. Se a API local usar outra porta:

```powershell
./infrastructure/demo/Initialize-DemoData.ps1 `
  -ApiBaseUrl http://127.0.0.1:5118
```

O primeiro prompt solicita o e-mail e a senha do Administrador local. Os três
prompts seguintes solicitam senhas locais de demonstração diferentes para Porteiro,
Vigilante e Setor de Transporte. Os valores ficam somente na memória do processo
e não devem ser colocados na linha de comando, em captura de tela, issue, commit
ou Wiki.

O Administrador cria as contas e faz consultas. Desde a #1104 ele não altera a
operação: Porteiro registra entradas, saídas e viagens; Setor de Transporte cadastra
frota, motorista e evento.

O script cria ou reutiliza:

- contas fictícias de Porteiro, Vigilante e Setor de Transporte;
- acesso geral encerrado e acesso geral aberto;
- dois veículos e um motorista institucional fictícios;
- uso institucional concluído e uso institucional aberto;
- evento vigente e acesso vinculado a uma placa autorizada.

Execute novamente contra o mesmo banco e informe as mesmas três senhas para
confirmar que o conjunto não é duplicado. Se uma conta fictícia existente não
aceitar a senha informada ou ainda exigir troca, o script usa a redefinição
administrativa auditada, recebe uma nova credencial temporária e conclui a troca
obrigatória sem imprimir nenhum dos valores.

## Validação automatizada

O workflow `.github/workflows/ci-demo-data.yml` protege este procedimento contra
alterações incompatíveis no backend, no Compose ou no próprio inicializador. Em
um ambiente inteiramente descartável, ele:

1. gera e mascara credenciais efêmeras;
2. constrói a imagem backend e inicia somente o PostgreSQL;
3. aplica as migrations versionadas;
4. provisiona o primeiro Administrador por `--bootstrap-admin`;
5. inicia a API e exige readiness saudável;
6. executa o inicializador duas vezes com as mesmas credenciais;
7. compara o resultado observável e falha se houver divergência;
8. remove containers, rede e volume mesmo quando uma etapa falha.

O job possui somente permissão de leitura no repositório, não publica imagem ou
banco e não usa ambiente compartilhado. Seu sucesso comprova repetibilidade
técnica com dados fictícios; não comprova aceitação de campos, regras, perfis ou
usabilidade pelos usuários do campus.

## Limpeza

Não existe exclusão física do conjunto pela API porque o histórico e a auditoria
devem ser preservados. Para descartar uma demonstração exclusivamente local,
encerre a stack e remova o volume somente depois de confirmar o projeto Compose
e que nenhum dado necessário está nele:

```powershell
docker compose --project-directory infrastructure/docker down --volumes
```

Essa operação apaga o banco local do Compose e não deve ser executada contra
ambiente compartilhado. O roteiro manual e os testes negativos continuam em
`src/backend/ControleAcessoVeiculos.API/ControleAcessoVeiculos.Homologation.http`.
