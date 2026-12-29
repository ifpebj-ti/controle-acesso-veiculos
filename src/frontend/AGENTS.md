# Instruções do frontend

Valem para todo trabalho em `src/frontend` e complementam o `AGENTS.md` da raiz. Raíssa responde por frontend, UX, IHC e acessibilidade.

O teste de toda decisão: **uma pessoa na portaria, com um carro na cancela e outro atrás, faz isto certo, rápido e sem manual?**

## Antes de editar

1. Leia a issue e ache a tela em `docs/development/project-map.md`.
2. Leia o contrato real: o endpoint em `src/backend`, o schema do serviço e o documento em `docs/development`, se houver. Não invente endpoint, campo ou permissão.
3. Procure o que já resolve parte do problema em `components/ui`, `lib` e na própria feature.
4. Abra a tela atual com a skill `testar-tela`. Guarde a captura para comparar.

Se a tela depende de mudança no backend, registre a dependência na issue e combine com o responsável. Não contorne pela interface. Uma tela provisória é identificada como tal e usa só dados fictícios.

## Onde cada coisa fica

| Lugar                 | Conteúdo                                                                 |
| --------------------- | ------------------------------------------------------------------------ |
| `pages/`              | Uma tela por rota. Junta as partes; não guarda regra de negócio.         |
| `features/<assunto>/` | Componentes, hooks, regras puras, schemas e chamadas daquele assunto.    |
| `components/ui/`      | Peças sem assunto: `Button`, `TextField`, `SelectField`, `ContentState`. |
| `lib/` e `services/`  | Hora do campus, cliente HTTP e leitura de erros.                         |
| `routes/`             | Rotas, proteção por perfil e nomes do menu em `routeMetadata.ts`.        |
| `styles/`             | Tokens e estilos compartilhados.                                         |

- Componente mostra, hook coordena, função pura decide, serviço conversa com a API. Regra em função pura é fácil de testar.
- Extraia quando houver duas responsabilidades ou um segundo uso. Não crie abstração para um uso imaginado.
- Dependência nova exige motivo, licença, tamanho e manutenção avaliados no PR.

## Dados e sessão

- Toda chamada usa `services/api.ts`. Ele cuida de token, renovação e sessão encerrada.
- Valide a resposta com Zod no serviço. Resposta fora do formato é erro, não dado parcial na tela.
- Traduza falhas com `describeApiError`. Não mostre mensagem técnica.
- O token de acesso vive só em memória. No navegador ficam apenas preferências e prazos sem dado pessoal. Guardar qualquer outra coisa pede decisão registrada.
- Esconder botão ou rota orienta a pessoa, mas quem autoriza é o servidor. Trate 401 e 403 mesmo assim.
- Não coloque placa, nome ou documento em URL da página, console ou texto de erro técnico.

## Leitura, gravação e resposta que não chega

- Toda consulta tem carregando, vazio, erro com nova tentativa e sucesso. "Não consegui conferir" nunca aparece como "não há nada".
- Descarte a resposta antiga quando a pessoa já pediu outra coisa. Resposta atrasada não muda a tela, o foco nem o que foi digitado.
- Bloqueie o segundo envio enquanto o primeiro espera.
- Sem resposta a uma gravação, o resultado é **desconhecido**. Diga isso, consulte de novo e mostre o que encontrou. Não reenvie sozinho. Use a mesma chave se o contrato tiver chave de repetição.
- Em 409, mantenha o que foi digitado, mostre o estado atual e ofereça o próximo passo.
- Ação que encerra, exclui ou desativa pede confirmação com o nome do que será afetado: `useConfirmation` ou o diálogo próprio do fluxo, como `AccessExitDialog`.
- Toda gravação já desiste em 30 segundos (`services/api.ts`). Não repita o limite no pedido; declare outro só com o motivo escrito. A consulta feita depois dela usa `checkAfterWrite`.

## Data e hora

- Use `lib/campusTime` para mostrar, ler e enviar horário. O fuso é o do campus, não o do aparelho.
- "Hoje" muda à meia-noite do campus. Teste a virada do dia.
- Prazo e atraso comparam com a hora do servidor. O relógio do aparelho pode estar errado.

## Tela e texto

- Uma ação principal por tela, visível sem rolar no celular. O resto é secundário.
- Não peça o que o sistema já sabe. Sugestão preenche o campo, mostra de onde veio e continua editável. Ela não autoriza a entrada nem confirma quem dirige.
- Ao trocar pessoa ou placa, limpe os dados herdados da escolha anterior.
- O mesmo nome para a mesma ação no botão, na confirmação, na mensagem e no histórico. Use as palavras da portaria.
- Mensagem de erro diz o que houve e o que fazer. Campo opcional vem depois do obrigatório ou recolhido.
- Use os tokens de `docs/development/frontend-design-tokens.md`, nunca cor solta. Tema claro e escuro têm a mesma hierarquia.
- Para julgar a aparência, siga a skill `critica-visual`. Preserve a identidade do IFPE.

## Teclado, foco e acessibilidade

A meta é WCAG 2.2 AA.

- HTML nativo primeiro. Todo campo tem rótulo visível; placeholder não é rótulo.
- Tudo funciona só com teclado, na ordem em que se lê.
- Depois de cada ação, o foco vai para a próxima coisa útil: o primeiro campo com erro, a mensagem de resultado ou o botão que abriu o diálogo. Ele nunca se perde no `body` nem sai do campo em que a pessoa digita.
- O foco sobrevive à troca de layout, como girar o aparelho.
- Estado aparece em texto ou forma, não só em cor. Mudança importante é anunciada uma vez, sem repetir a cada consulta.
- Alvo de toque confortável e animação que respeita `prefers-reduced-motion`.

## Regras do domínio que a tela precisa respeitar

A matriz `docs/architecture/transport-authorization-matrix.md` decide quem faz o quê.

- Porteiro e Vigilante registram entradas e saídas e têm as mesmas funções. Transporte também registra saídas e viagens da frota e conduz o processo: frota, eventos, pré-cadastros, correções, folhas de papel e relatórios. **Transporte não registra entrada geral.** Administrador cuida de contas e consulta o restante.
- Quem pede uma correção não decide a própria correção.
- A entrada geral exige condutor, placa, objetivo e categoria. Documento e detalhes complementares são opcionais no contrato atual. Pessoa, veículo, vínculo, categoria e objetivo são coisas diferentes. Não transforme formulários de pessoas fora do núcleo do MVP em abas do registro geral.
- Veículo institucional tem fluxo próprio de saída, quilometragem, motorista e retorno. Não é uma categoria da entrada geral.
- O servidor impede dois acessos abertos para o mesmo veículo. Não estenda essa regra a pessoa ou vínculo pela tela.
- A saída de um acesso geral é registrada por uma pessoa. O único alerta por prazo é o da entrada rápida (#1129), autorizado por José Ernandes em 27/12/2026 e descrito em `docs/development/exit-deadline-contract.md`; os tempos oferecidos ainda serão confirmados com a portaria. Não crie outro alerta por prazo, previsão, encerramento automático ou política de retenção sem contrato e validação institucional.
- Regra ainda não confirmada por Eurico, porteiros ou vigilantes é hipótese. Registre assim na issue, não na tela.

## Testes

- Teste o que a pessoa vê e faz, buscando por papel e nome acessível. Confira também o corpo enviado à API.
- Uma correção vem com um teste que falha sem ela. Desfaça a correção e confirme.
- Cubra erro, resposta atrasada, clique duplo e o perfil sem permissão, não só o caminho feliz.
- Use dados fictícios e relógio controlado. Não espere tempo real.
- Não apague teste nem reduza limite para passar. Se o comportamento esperado mudou, explique no PR.

## Conferência antes do PR

Dentro de `src/frontend`:

```sh
npm ci
npx vitest run src/features/access-records   # durante o trabalho
npm run lint
npm run build
npx prettier --check <arquivos alterados>
```

1. Rode a skill `validar-mudanca`. Ela inclui a cobertura geral e a das áreas críticas, de 90%.
2. Rode a skill `testar-tela` nos temas claro e escuro, no celular, no desktop e em 720 px, que equivale a 200% de zoom. Use `--axe` e **abra as imagens**.
3. Percorra a tarefa só com o teclado e conte teclas e cliques antes e depois.
4. Atualize `src/frontend/README.md` ou o contrato em `docs/` se o comportamento mudou.

No relatório, separe o que foi testado com API simulada, com API real e com pessoas. Aparelho físico e leitor de tela são verificações à parte: se não foram feitas, diga.
