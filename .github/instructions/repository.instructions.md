---
applyTo: "**"
---

# Diretrizes do repositório

O fluxo completo está no `AGENTS.md` da raiz. Aqui fica o mínimo que toda mudança cumpre.

## Mudança

- Trabalhe na issue atual, em branch própria. Nunca faça commit direto na `main`.
- Faça mudanças pequenas, revisáveis e testáveis. Não refatore área alheia à tarefa.
- Não remova arquivo, teste, workflow ou regra de segurança sem aprovação explícita.
- Não faça push, merge, rebase ou force push sem autorização compatível com a solicitação atual. O merge é sempre de uma pessoa.

## Pull request

- Referencie a issue e liste as validações executadas e o que ficou sem testar.
- Informe dependências adicionadas, com o motivo.
- Não reduza cobertura nem remova teste para a pipeline passar.

## Dados

- Nunca crie, exponha, altere ou versione segredos: senha, token, chave privada, connection string real ou credencial, em código, documentação, log ou exemplo.
- Não use dados pessoais reais em testes, seeds, capturas ou exemplos.
- Mantenha `.env` fora do Git e os arquivos de exemplo sem valores sensíveis.
