# Tokens semânticos do frontend

## Objetivo

Esta fundação separa a identidade visual do IFPE da finalidade de cada cor na
interface. Componentes devem consumir tokens semânticos; valores da paleta-base
ficam restritos à definição do tema e a usos institucionais explícitos.

Os tokens são ativados pelos modos Claro, Escuro e Automático da Issue #407 sem
redesenhar páginas. O tema claro usa fundo neutro desde a Issue #1066, no lugar
do creme do protótipo. Na Issue #1069, o tema escuro passou a usar um cinza com
pouco verde, em que o que está na frente é mais claro que o fundo. Os aliases antigos continuam somente como ponte de
compatibilidade para componentes remanescentes.

## Camadas

1. **Paleta-base:** valores institucionais e neutros, como os verdes do IFPE,
   o neutro claro do fundo e branco. Não devem ser usados diretamente por componentes comuns.
2. **Contrato semântico:** variáveis `--ui-*` em
   `src/frontend/src/styles/design-tokens.css`, redefinidas por tema.
3. **Utilitários de componente:** nomes Tailwind `bg-background`, `bg-surface`,
   `text-text`, `text-text-muted`, `border-border`, `bg-primary` e famílias de
   estado. A nomenclatura descreve função, não tonalidade.

Os aliases `ink`, `ink-soft`, `brand-dark`, `brand-soft` e `cream` são somente
uma ponte de compatibilidade. Eles devem desaparecer à medida que os componentes
forem migrados, sem uma substituição mecânica que crie combinações inválidas.

## Contrato mínimo

| Grupo          | Tokens                                                      |
| -------------- | ----------------------------------------------------------- |
| Estrutura      | `background`, `surface`, `surface-raised`, `surface-subtle` |
| Texto          | `text`, `text-muted`, `text-inverse`, `visual-text`         |
| Marca          | `brand-surface`                                             |
| Limites        | `border`, `border-strong`, `focus`, `line`                  |
| Navegação      | `nav-*`                                                     |
| Identidade     | `mark-barrier`, `mark-barrier-page`, `road-verge`           |
| Ação principal | `primary`, `primary-hover`, `primary-text`                  |
| Profundidade   | `overlay`, `shadow`                                         |
| Estados        | `success-*`, `warning-*`, `danger-*`, `disabled-*`          |

Cada família de estado possui superfície, texto e borda. O significado também
deve aparecer em texto ou nome acessível; cor sozinha não comunica estado.

`line` contorna cartões e separa linhas. É uma ajuda visual discreta, abaixo de
3:1, e não pode ser o único limite de um campo ou botão: nesses casos use `border`.

## Tipografia e identidade

Os textos usam Barlow, e os títulos e placas usam Barlow Semi Condensed. As duas
têm licença SIL OFL e são servidas pela própria aplicação, sem chamada externa.

O logotipo está em `SystemMark`. O traço da letra A é uma cancela subindo. O nome
DAT identifica a interface; o significado institucional da sigla segue pendente na
Issue #453. `text` identifica o dado e `text-muted` o rótulo
ou a explicação; os dois tons são distantes para que o dado apareça primeiro. Os
tamanhos `text-xs` e `text-sm` valem 13 e 15 px. A curva de estrada do login se repete no cabeçalho das páginas
(`PageHeader`). O movimento da cancela no login, a passagem do veículo
após registrar entrada ou saída (`GateScene`) e as transições entre páginas não
acontecem quando o dispositivo pede menos movimento.

## Matriz de contraste

Os valores abaixo foram calculados pela luminância relativa definida na WCAG
2.2. O projeto adota pelo menos 4,5:1 para texto normal e 3:1 para foco, bordas
essenciais e demais informações visuais necessárias. Referências:
[contraste mínimo](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
e [contraste não textual](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).

### Claro

| Combinação prevista                    |   Razão |
| -------------------------------------- | ------: |
| `text` / `background`                  | 13,36:1 |
| `text` / `surface`                     | 14,44:1 |
| `text-muted` / `background`            |  6,14:1 |
| `text-muted` / `surface`               |  6,63:1 |
| `primary-text` / `primary`             |  6,38:1 |
| `primary-text` / `primary-hover`       |  8,55:1 |
| `border` / `background`                |  3,97:1 |
| `border` / `surface`                   |  4,29:1 |
| `border-strong` / `background`         |  6,67:1 |
| `focus` / `background`                 |  6,74:1 |
| `focus` / `surface`                    |  7,28:1 |
| `success-text` / `success-surface`     |  7,27:1 |
| `success-border` / `success-surface`   |  3,81:1 |
| `warning-text` / `warning-surface`     |  7,23:1 |
| `warning-border` / `warning-surface`   |  4,16:1 |
| `danger-text` / `danger-surface`       |  8,18:1 |
| `danger-border` / `danger-surface`     |  4,53:1 |
| `disabled-text` / `disabled-surface`   |  5,28:1 |
| `disabled-border` / `disabled-surface` |  3,22:1 |
| `nav-text` / `nav-surface`             | 10,41:1 |
| `nav-text` / `nav-hover`               |  7,91:1 |
| `nav-text-muted` / `nav-surface`       |  6,70:1 |
| `nav-active-text` / `nav-active`       | 10,49:1 |
| `nav-focus` / `nav-surface`            |  7,86:1 |

### Escuro

| Combinação prevista                    |   Razão |
| -------------------------------------- | ------: |
| `text` / `background`                  | 15,84:1 |
| `text` / `surface`                     | 14,39:1 |
| `text-muted` / `background`            |  9,51:1 |
| `text-muted` / `surface`               |  8,64:1 |
| `primary-text` / `primary`             |  8,06:1 |
| `primary-text` / `primary-hover`       |  9,61:1 |
| `border` / `background`                |  5,35:1 |
| `border` / `surface`                   |  4,86:1 |
| `border-strong` / `background`         | 10,28:1 |
| `focus` / `background`                 | 12,73:1 |
| `focus` / `surface`                    | 11,57:1 |
| `success-text` / `success-surface`     |  9,23:1 |
| `success-border` / `success-surface`   |  4,56:1 |
| `warning-text` / `warning-surface`     | 10,37:1 |
| `warning-border` / `warning-surface`   |  5,71:1 |
| `danger-text` / `danger-surface`       |  9,88:1 |
| `danger-border` / `danger-surface`     |  4,42:1 |
| `disabled-text` / `disabled-surface`   |  6,25:1 |
| `disabled-border` / `disabled-surface` |  3,18:1 |
| `nav-text` / `nav-surface`             | 13,54:1 |
| `nav-text` / `nav-hover`               | 11,14:1 |
| `nav-text-muted` / `nav-surface`       |  7,92:1 |
| `nav-active-text` / `nav-active`       |  7,56:1 |
| `nav-focus` / `nav-surface`            | 11,05:1 |

### Gráficos

`data-1` a `data-6` são usadas nessa ordem: verde, azul, dourado, verde-água,
roxo e coral. Entradas usam `data-1` e saídas usam `data-2`. Cada cor tem pelo
menos 3:1 sobre `surface`. Entre cores seguidas na lista, a diferença simulada para
protanopia e deuteranopia é de pelo menos 10 (ΔE OKLab × 100) nos dois temas.
Mudar uma cor ou a ordem exige nova medição. A legenda com nome e valor continua
obrigatória.

Na rosca com seis itens, coral e verde se encontram e podem parecer iguais para
quem tem daltonismo. Por isso as fatias têm um espaço entre si. A partir do
sétimo item a cor é neutra, e a legenda identifica cada um.

Essas razões validam somente as combinações indicadas. Opacidade, mistura de
cores, imagens ou sobreposição podem alterar o resultado e exigem nova medição.
Em especial, `text-muted` não deve ser colocado diretamente sobre o antigo
verde suave sem comprovação específica.

## Inventário de migração

Na criação desta fundação, o código de produção ainda continha:

- 22 linhas com hexadecimal direto em 9 arquivos, fora dos arquivos de tokens;
- 90 ocorrências de `bg-white`;
- 80 ocorrências de `bg-cream`;
- 168 ocorrências de famílias diretas `red`, `amber`, `emerald` ou `slate`.

Esse inventário é uma linha de base, não uma autorização para substituição em
massa. A migração deve ocorrer por componente e preservar hierarquia, contraste,
estados, foco, responsividade e regras de negócio.

## Restrições de segurança e implementação

- tokens e preferência visual não carregam identidade ou autorização;
- JWT, senha, credencial, e-mail, perfil e dados pessoais não pertencem ao tema;
- somente `light`, `dark` ou `system` pode ser persistido na chave não sensível e
  versionada `ifpe.vehicle-access.appearance.v1`;
- o bootstrap externo de mesma origem aplica `data-theme` e `color-scheme` antes
  do módulo da aplicação, sem liberar script inline na CSP;
- preferência corrompida ou storage indisponível volta para `system` com fallback
  claro seguro e sem bloquear a interface;
- a autorização da API e as capacidades de rota não podem depender de aparência;
- nova combinação deve ser medida antes de entrar no contrato recomendado.
