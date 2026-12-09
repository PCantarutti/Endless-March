# Guia de Pixel Art — Endless March

Como criar ícones de UI, ícones de item e sprites de personagem **no mesmo estilo
do jogo**. Toda a arte vive **dentro do código**: ícones de UI e sprites são texto
(cada caractere é 1 pixel), e os itens 32x32 são **receitas de formas** que viram
texto do mesmo jeito.
Não existe arquivo de imagem, editor gráfico ou build de assets. Este guia vale
para pessoas e para qualquer IA: siga as regras ao pé da letra e o resultado
encaixa no resto da arte.

| O quê | Arquivo | Grade |
|---|---|---|
| Ícones de UI | `src/ui/pixelIcons.ts` (`ICONS`) | **12x12, exata**, 3 tons |
| Ícones de item (nome `i_*`) | `src/ui/itemRecipes.ts` (receitas) + `src/ui/itemArt.ts` (rasterizador); mapeamento em `ITEM_ICON` | **32x32**, 5 tons por material |
| Herói e inimigos (canvas Phaser) | `src/game/pixelSprites.ts` (`HERO`, `FAMILIES`) | livre (~8–18 linhas) |
| Cenário (parallax + chão por bioma) | `src/game/sceneryArt.ts` (`SCENES`) | tile 480 px de arte x 2 = 960 px |
| Teste de integridade | `src/__tests__/logic.test.ts` | — |

---

## 1. Formato

Um desenho é um array de strings. Cada string é uma linha e cada caractere é um pixel.

```ts
heart: [
  '............',
  '..kk....kk..',
  '.krrk..krrk.',
  'krwrrkkrrrrk',
  'krwrrrrrrrRk',
  'krrrrrrrrrRk',
  '.krrrrrrrRk.',
  '..krrrrrRk..',
  '...krrrRk...',
  '....krRk....',
  '.....kk.....',
  '............',
],
```

- `.` é transparente.
- Qualquer outro caractere é uma cor da paleta (seção 2).
- Um caractere fora da paleta aparece **magenta (#ff00ff)**. Se aparecer magenta, é erro de digitação.

### Regras de tamanho (obrigatórias)

- **Ícones de UI: exatamente 12x12.** Exceção só com entrada em `ICON_SIZE`
  (`pixelIcons.ts`): hoje só o `loop` (24x24), a referência do Pedro, cujas setas
  somem em 12x12.
- **Ícones de item (`i_*`): 32x32**, gerados por receita (seção 4.2). Não se
  digita a grade de 32 à mão.
- O teste em `logic.test.ts` exige 12x12 na UI, 32x32 nos itens e que todo item
  use um ícone `i_`.
- **Densidade de referência:** itens têm bem mais detalhe que a UI, como nos RPGs
  pixel do gênero: 32px de arte, 5 tons por material, várias peças (lâmina,
  guarda, cabo, gema…), mostrados em 64px (2x). Botões e marcadores usam 12px com 3 tons.
- **Sprites (`HERO`/`FAMILIES`):** todas as linhas de um desenho devem ter o
  mesmo comprimento. Altura e largura são livres; veja na seção 5 como a escala é calculada.
- Conte os caracteres de cada linha antes de salvar. É o erro mais comum.
  Escreva o desenho em linhas separadas e confira se as colunas ficam alinhadas.

---

## 2. Paleta

Use **só** estas cores. Nunca escreva hex direto no desenho; para mudar a cor,
use override (seção 4).

### Ícones (`PALETTE` em `pixelIcons.ts`)

| Char | Cor | Uso |
|---|---|---|
| `k` | `#1a1220` | **contorno** (quase preto arroxeado) |
| `w` | `#f4f4f4` | brilho / branco |
| `s` | `#c7cfdd` | metal claro (lâmina, prata) |
| `g` | `#7d8597` | metal médio / sombra do metal |
| `d` | `#464c5c` | metal escuro / interior |
| `y` | `#ffd23f` | ouro / amarelo |
| `o` | `#c98a1b` | sombra do ouro |
| `b` | `#8a5a2b` | couro / madeira |
| `B` | `#5a3818` | sombra do couro |
| `r` | `#e43b44` | vermelho |
| `R` | `#9e2835` | sombra do vermelho |
| `G` | `#63c74d` | verde |
| `u` | `#3c9cff` | azul |
| `U` | `#1f5fa8` | sombra do azul |
| `p` | `#b55dd8` | roxo |
| `c` | `#7fe3ff` | ciano / vidro |
| `n` | `#e8b796` | pele |
| `x` | `#e43b44` | **coringa**: cor de gema, feita para ser trocada por override |

### Rampas de material dos itens (`RAMPS` em `itemArt.ts`)

Cada material tem 5 tons: **brilho, luz, base, sombra, sombra profunda**. O
rasterizador escolhe o tom sozinho; você só escolhe o material.

| Material | Rampa (chars) | Cores |
|---|---|---|
| `metal` | `w 1 s g d` | branco → `#e2e8f0` → `#c7cfdd` → `#7d8597` → `#464c5c` |
| `gold` | `w 2 y o O` | branco → `#fff09a` → `#ffd23f` → `#c98a1b` → `#7a4f10` |
| `leather` | `n l b B j` | `#e8b796` → `#b07a45` → `#8a5a2b` → `#5a3818` → `#3a2410` |
| `red` | `w q r R z` | … → `#e43b44` → `#9e2835` → `#5a1420` |
| `blue` | `w c u U Z` | … → `#3c9cff` → `#1f5fa8` → `#0f2f5a` |
| `green` | `w h G H J` | … → `#63c74d` → `#2f7a2a` → `#1a4a1a` |
| `purple` | `w v p P Q` | … → `#b55dd8` → `#6a2a8a` → `#3a1050` |
| `bone` | `w w a A 3` | branco → `#efe6c8` → `#c9b98a` → `#9a8a5a` |
| `dark` | `d d D k k` | interior escuro (capuz, viseira, sola) |
| `gem` | `w i x X X` | gema genérica, para recolorir por override (`i`, `x`, `X`) |

As cores extras ficam em `ITEM_PALETTE` (`itemArt.ts`) e são somadas à `PALETTE`.

### Sprites (`pixelSprites.ts`)

Valem as cores fixas `k w s g d y b u U n`, mais estas duas:

| Char | Cor |
|---|---|
| `e` | `#1a1220` (olho escuro) |
| `r` | `#ff3b3b` (olho vermelho / brilho maligno) |

E **três cores derivadas da cor do inimigo** (o campo `color` do placeholder no manifesto):

| Char | Significado |
|---|---|
| `m` | cor principal do inimigo |
| `M` | `m` escurecida 40% (sombra) |
| `L` | `m` clareada 35% (luz) |

Com isso um único molde serve para vários inimigos: o slime verde, o slime de
lava e qualquer slime futuro usam o mesmo desenho.

---

## 3. Regras de estilo (o que faz parecer "do jogo")

1. **Contorno fechado com `k`.** Toda forma é cercada por `k`, com 1 pixel de espessura e sem buracos.
   Os pixels internos nunca tocam o transparente diretamente.
2. **A luz vem de cima e da esquerda.**
   - Brilho (`w`, ou a versão clara da cor) fica no **topo-esquerda** da forma.
   - Sombra (a versão escura: `o`, `B`, `R`, `U`, `g`, `M`) fica na **base-direita**.
   - Exemplos: a moeda tem `w` no canto superior esquerdo e `o` embaixo à direita; o coração tem `w` em cima à esquerda e `R` na borda direita.
3. **Tons por material:** 3 nos ícones de UI (luz, base, sombra) e 5 nos itens
   (automático pela rampa). Nada de degradê suave nem dithering.
4. **Sem pixels soltos.** Cada pixel colorido encosta em outro do mesmo grupo.
   No 12x12 não há espaço para detalhes de 1 pixel isolado, exceto o brilho `w` e os olhos.
5. **Silhueta primeiro.** O ícone precisa ser reconhecível só pelo contorno `k`.
   Desenhe a silhueta e depois preencha.
6. **Centralize.** Formas simétricas ficam centradas no eixo do meio (5.5 no 12x12; x = 16 nas receitas 32x32).
   Na vertical, deixe no máximo 1 linha vazia em cima e/ou embaixo.
7. **Ocupe o quadro.** Use de 10 a 12 px de largura ou altura no ícone 12x12, e de 26 a 30 px na receita 32x32 (deixe 1px de margem para o contorno).
   Ícones pequenos ficam inconsistentes ao lado dos outros.
8. **Objetos diagonais** (espada, por exemplo) vão do canto inferior esquerdo ao superior direito.
9. **Sprites de inimigo são desenhados olhando para a ESQUERDA** (o código espelha).
   **O herói é desenhado olhando para a DIREITA.** Os pés tocam a última linha.
10. **Olhos:** em sprites, use 1 pixel `e` ou `r`, ou o par `we` (brilho + pupila).

### Checklist antes de salvar

- [ ] 12x12 exato (UI), receita dentro de 1..30 (item `i_`) ou todas as linhas do mesmo tamanho (sprite)
- [ ] Contorno `k` fechado
- [ ] Luz em cima à esquerda, sombra embaixo à direita
- [ ] Só caracteres da paleta
- [ ] Reconhecível pela silhueta
- [ ] `npx vitest run` passa

---

## 4. Como adicionar

### 4.1 Ícone de UI

1. Desenhe em `ICONS` (em `src/ui/pixelIcons.ts`) com um nome curto: `potion: [...]`.
2. Use no HTML da UI com o helper:

```ts
import { icon } from './pixelIcons';
icon('potion', 24);                 // <img> pixelado com 24px
icon('potion', 24, { r: '#3c9cff' }); // override de cor (troca o char 'r')
```

**Tamanhos:** use sempre múltiplos do tamanho nativo, assim cada pixel do
desenho vira 1, 2, 3… pixels de tela, sem distorção.

- UI (12px): `12` dentro de botões, `24` no HUD e em toasts, `36` em cards, `96` em destaque.
- Itens (32px): `32` em toasts, `48` (1,5x) na grade, nos slots equipados e no
  detalhe, que é a escala compacta da UI, `64` no loot e `128` em destaque. Fora
  o `48` da UI compacta, use múltiplos inteiros de 32.

### 4.2 Ícone de item novo (receita 32x32)

Itens não são digitados pixel a pixel: são uma **receita** em
`src/ui/itemRecipes.ts`. O rasterizador (`itemArt.ts`) transforma a receita em
grade 32x32 em quatro passos:

1. Pinta cada **camada** (forma + material) como uma **peça separada**, na ordem
   da lista: a última fica por cima.
2. **Sombreia cada peça** com a rampa do material: luz na borda de cima e da
   esquerda, sombra na de baixo e da direita, sombra profunda no canto inferior
   direito, brilho no canto superior esquerdo, e faixas de 2px em peças grossas.
   Como cada peça é sombreada sozinha, a guarda de uma espada já sai com volume
   próprio sobre a lâmina.
3. Contorna tudo com **1px de `k`** (só por fora).
4. Aplica os **detalhes** `[x, y, char]` por cima: brilhos `w`, costuras,
   rebites, olhos, gravações.

**Formas disponíveis** (coordenadas em pixels, de 0 a 31, centro do pixel = +0,5):

| Forma | Uso |
|---|---|
| `rect(x, y, w, h)` | faixas, cintos, cabos retos |
| `ellipse(cx, cy, rx, ry?)` | gemas, pomos, cúpulas, discos |
| `poly([x,y], …)` | lâminas, escudos, roupas, qualquer silhueta |
| `capsule([x1,y1], [x2,y2], r)` | cabos, dedos, correntes, guardas, linhas grossas |
| `and(a, b)` / `or(a, b)` / `not(a)` | recortes: anel = `and(elipse, not(elipse menor))`; faixa só dentro do escudo = `and(rect, poly)` |

**Opções da camada:** `mat` (material da rampa), `erase: true` (abre um buraco,
como uma gola ou o rosto do elmo) e `flat: n` (pinta tudo com o tom `n` da
rampa, sem sombra, para sulcos e frestas).

```ts
i_dagger: {
  layers: [
    { shape: poly([16, 1.5], [19.5, 6], [19.5, 18], [12.5, 18], [12.5, 6]), mat: 'metal' }, // lâmina
    { shape: rect(15.5, 6, 1, 11), mat: 'metal', flat: 3 },                             // sulco
    { shape: capsule([8, 19.5], [24, 19.5], 1.7), mat: 'gold' },                        // guarda
    { shape: rect(14, 21, 4, 6), mat: 'leather' },                                      // cabo
    { shape: ellipse(16, 28.5, 2.8, 2.3), mat: 'gold' },                                // pomo
    { shape: ellipse(16, 28.5, 1.2), mat: 'red' },                                      // gema
  ],
  details: [
    ...dots('w', [[14, 6], [14, 7], [14, 8]]),   // fio de luz na lâmina
    ...dots('B', [[14, 22], [15, 23]]),          // tiras do cabo
  ],
},
```

**Como montar uma receita boa (o que dá o nível de detalhe):**

- Divida o objeto em **3 a 7 peças** com materiais diferentes (por exemplo: lâmina, sulco,
  guarda, cabo, pomo, gema). O volume e o contraste vêm da separação das peças.
- Ordem: o que fica **atrás primeiro** (cabo do machado, depois a lâmina, depois as braçadeiras).
- Deixe **1px livre** em toda a volta (as formas ficam entre 1 e 30) para o contorno caber.
- Use **detalhes** para o que a forma não dá: 1 a 2 brilhos `w` na borda iluminada,
  costuras e tiras com o tom de sombra (`B`, `R`, `O`), olhos, rebites.
- Peças finas (1–2px) quase não ganham sombra: para destacar, use `flat`.
- Ajuste olhando: abra o jogo e veja os ícones grandes (ver "Conferir" abaixo).

**Passos para adicionar o item:**

1. Crie a base em `src/data/items.ts` (o campo `glyph` é legado e a UI não usa mais).
2. Escreva a receita `i_<nome>` em `RECIPES` (`itemRecipes.ts`), **ou** reaproveite
   uma existente com override de cor.
3. Em `ITEM_ICON` (em `pixelIcons.ts`), liste as **aparências** da base. Cada item
   que cair no jogo usa sempre a mesma, sorteada pelo hash do id
   (`itemIcon(base, tamanho, item.id)`):

```ts
staff_fire: [['i_staff'], ['i_staff_orb'], ['i_staff', GREEN_TO_RED]],
ring_ice:   [['i_ring', GEM_BLUE], ['i_ring_signet', GEM_BLUE], ['i_ring_twin']],
```

4. O teste em `logic.test.ts` exige **pelo menos 2 aparências por base**, grade 32x32 e ícones `i_`.

**Variedade de verdade = silhueta diferente.** Cor diferente não conta como
variação nova; ela entra só como 3ª ou 4ª opção. Cada base precisa de pelo menos
2 formatos distintos. Referência do que já existe:

| Base | Formatos |
|---|---|
| espada | longa, larga, curva (cimitarra), amaldiçoada |
| machado | de batalha, de duas lâminas, machadinha com martelo |
| adaga | reta, ondulada (kris), de osso |
| capuz/chapéu | capuz, chapéu de mago, chapéu de caçador com pena |
| elmo | fechado, com chifres, com pluma, de nasal com cota de malha |
| diadema | coroa, tiara, coroa de louros |
| torso leve | gibão, brigantina tachonada, capa |
| peitoral | couraça, escamas, com espinhos, real |
| túnica | túnica, manto longo |
| luvas | luva, braçadeira, garra de metal |
| botas | bota alta, sapatos, grevas |
| anel | com pedra, com sinete, duplo |
| amuleto | presa, caveira, olho, sol, gema gota, gema losango |

**Geradores paramétricos** (`itemRecipes.ts`): para criar muitas variações de uma
família sem reescrever tudo, use `sword({...})`, `dagger({...})`, `helm({...})`
e `plate({...})`. Mudar comprimento, largura, curva, guarda, materiais, chifres
ou pluma já gera outra silhueta:

```ts
i_sword_curved: sword({ len: 24, w: 2.2, tip: 5, curve: 2.2, guardW: 5,
  blade: 'metal', guard: 'gold', grip: 'red', pommel: 'gold' }),
i_helm_horned: helm({ horns: 'bone', band: 'leather', ridge: 'metal' }),
```

Para formatos novos que não cabem num gerador, escreva a receita direto
(veja `i_wizard_hat`, `i_claw`, `i_sun`…). `star(cx, cy, pontas, rExt, rInt)` faz estrelas e sóis.

**Recolorações por override** (complemento das silhuetas, não substituto). Troque
os chars da rampa inteira, não só um. As prontas ficam no topo de `ITEM_ICON`
(`IRON`, `BLACK_LEATHER`, `RED_LEATHER`, `GREEN_CLOTH`, `PURPLE_CLOTH`,
`SILVER`, `COPPER`, `GEM_*`, `GREEN_TO_*`, `BLUE_TO_*`, `PURPLE_TO_*`, `OBSIDIAN`):

| Variante | Override |
|---|---|
| Couro → ferro | `IRON` = `{ n: '#f4f4f4', l: '#e2e8f0', b: '#c7cfdd', B: '#7d8597', j: '#464c5c' }` |
| Ouro → cobre | `{ 2: '#f5b07a', y: '#e08a4a', o: '#b0602a', O: '#7a3a18' }` |
| Ouro → prata | `{ 2: '#e2e8f0', y: '#c7cfdd', o: '#7d8597', O: '#464c5c' }` |
| Gema azul | `{ i: '#7fe3ff', x: '#3c9cff', X: '#1f5fa8' }` |
| Gema verde | `{ i: '#a8e66b', x: '#63c74d', X: '#2f7a2a' }` |
| Baú comum → raro (UI) | `{ b: '#3c9cff', B: '#1f5fa8' }` |

Escreva uma receita nova quando a **silhueta** for diferente. Mudança só de cor é override.

**Conferir:** com `npm run dev` aberto, cole no console do navegador:

```js
const m = await import('/src/ui/pixelIcons.ts?t=' + Date.now());
document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:0;z-index:999;background:#2b2420;display:flex;flex-direction:column;gap:4px;padding:8px">${Object.values(m.ITEM_ICON).map((vs) => `<div>${vs.map(([n, o]) => m.icon(n, 64, o)).join('')}</div>`).join('')}</div>`);
```

### 4.3 Inimigo novo (sprite)

1. Adicione o inimigo em `data/enemies.ts` e o placeholder no manifesto
   (`enemyChar('#cor', w, h)` em `src/assets/manifest.ts`). A cor vira `m`/`M`/`L`.
2. Se o id contém uma palavra que já tem família, **não precisa fazer mais nada**.
   As regras estão em `familyOf()`:

| Palavra no id | Família |
|---|---|
| `slime` | slime |
| `wolf` | beast (quadrúpede) |
| `bat` | flyer |
| `spider`, `scorpion` | spider |
| `cobra`, `worm` | worm |
| `mushroom` | mushroom |
| `shard` | shard (cristal) |
| `golem`, `yeti`, `titan`, `demon`, `elemental` | brute (grandão) |
| qualquer outra | humanoid |

3. Para uma família nova: desenhe em `FAMILIES` usando `m`/`M`/`L`
   (com `L` em cima à esquerda e `M` embaixo à direita), **olhando para a
   esquerda**, e adicione a regex em `familyOf()`.

### 4.4 Arte "de verdade" (opcional)

**Inimigos com arte estática:** `python tools/enemies/build.py <pasta_dos_jpg>` remove
o fundo branco, recorta, reduz para a densidade do cavaleiro (exibido em 1,5x) e salva
`public/assets/enemies/<id>.png` olhando para a direita (`FLIP` espelha as que vieram
viradas). O id entra em `ENEMY_ART` (`src/assets/manifest.ts`) e o sprite gerado em
código deixa de ser usado; inimigos com spritesheet própria (golem) são pulados.


Uma spritesheet PNG declarada no manifesto (`kind: 'spritesheet'`) tem prioridade
sobre o sprite gerado. Veja "Como adicionar um sprite animado" no README.

---

## 5. Como renderiza (para entender, não precisa mexer)

- **Itens:** no carregamento, `itemRecipes.ts` passa cada receita por
  `rasterize()` (de `itemArt.ts`) e entrega grades 32x32 de texto, que entram em `ICONS`.
- **Ícones:** `iconUrl()` desenha o array num `<canvas>` do tamanho do desenho (1 char = 1 px),
  gera um data URL e guarda em cache. O `<img>` é ampliado pelo CSS com
  `image-rendering: pixelated` (classe `.px-icon`).
- **Sprites:** `pixelSpriteCanvas()` desenha com **escala inteira**
  `s = round(alturaAlvo / linhas)`. A altura-alvo é o `h` do manifesto
  (inimigos usam 2x). O canvas vira textura Phaser em `AssetLoader.createPlaceholders`.
  A barra de HP usa o tamanho real da textura.

---

## 6. Moldura pixel da UI (CSS)

A UI não usa `border-radius` nem bordas CSS comuns. Painéis, botões e células
usam o mesmo **mixin de box-shadow** de `src/ui/style.css`, que desenha um
contorno de 3px com **cantos recortados** e um bevel interno:

```css
box-shadow:
  -3px 0 0 0 var(--ol), 3px 0 0 0 var(--ol),          /* contorno lateral */
  0 -3px 0 0 var(--ol), 0 3px 0 0 var(--ol),          /* contorno vertical (cantos ficam vazios) */
  inset 3px 3px 0 0 var(--hi),                        /* luz: topo-esquerda */
  inset -3px -3px 0 0 var(--sh);                      /* sombra: base-direita */
margin: 3px;                                          /* espaço para o contorno */
```

Para um elemento novo, **não escreva bordas**: adicione o seletor à lista do mixin
no topo do CSS e ajuste só as variáveis:

- `--ol`: cor do contorno. Raridade e destaque trocam só isto (`.r-epic`, `.toast-chest`…).
- `--hi` / `--sh`: luz e sombra do bevel. Para um campo "afundado" (grid, slot),
  inverta: `--hi: var(--sh); --sh: #2a2140;`.

**Tema (fim de `style.css`, bloco "Tema dark fantasy"):** é original e segue
convenções do gênero RPG. Não copie a UI de nenhum jogo existente.

- Painéis grandes (`.modal-panel`, `.hud`): moldura dupla de pedra
  (`--stone-hi`/`--stone`) com rebites dourados 6x6 nos cantos.
- Título: faixa vermelha (`--ribbon`) com pontas em degraus de 4px e texto em `--gold`.
- Cabeçalho: treliça diagonal escura de 4px. Botão fechar vermelho com X dourado.
- Pergaminho (`--parch` + tinta `--ink`) para blocos de leitura (atributos, status).
- Slots de item: contorno **e** fundo escuro tingidos pela raridade.
- Janela do herói em **dois painéis lado a lado** (`.panel-row`): à esquerda,
  **Status** (ficha em pergaminho + atributos); à direita, **Herói**, com o boneco
  (2 colunas de slots de 54px de cada lado do retrato pixel do herói; ícones de item em 48px) e o inventário embaixo. Em
  telas estreitas (< 1000px) os painéis empilham.
- Paleta quente: pedra/marrom para fundos, vermelho-ferrugem para botões,
  âmbar (`--accent`) para ação principal e aba ativa, azul só na barra de XP.

Outras regras da UI:

- **Fontes:** `var(--title)` (Press Start 2P) para títulos, números e botões,
  em tamanhos 7–13px (múltiplos pequenos). `var(--body)` (VT323) para texto,
  em 15–20px.
- **Animação:** sempre com `steps(n)`, sem easing suave. Exceção: abrir/fechar
  dos modais (`.modal-overlay`, `src/ui/modalFx.ts`) é suave, com leve passada do tamanho. Pisca com
  `@keyframes blink` e quica com `bob`. Anime só `transform`/`opacity`, nunca `width`/`margin`.
- **Destaque de evento:** use o contorno colorido (`--ol`). Não use faixa lateral grossa.
- **Cores de raridade:** `--r-common` cinza, `--r-uncommon` verde, `--r-rare` azul,
  `--r-epic` roxo, `--r-legendary` laranja. Em texto use as classes `.t-<raridade>`.

---

## 7. Prompt pronto para outra IA

> **Item:** crie o ícone de item "<objeto>" no projeto Endless March seguindo
> `PIXEL_ART.md`, seção 4.2. Escreva uma receita `i_<nome>` em `RECIPES`
> (`src/ui/itemRecipes.ts`) com 3 a 7 camadas de formas (`poly`, `ellipse`,
> `capsule`, `rect`, `and`/`or`/`not`). Cada camada leva um material de `RAMPS`
> (`metal`, `gold`, `leather`, `red`, `blue`, `green`, `purple`, `bone`, `dark`,
> `gem`). Coloque as camadas na ordem de trás para frente, dentro de 1..30, e
> centralize em x = 16 se for simétrico. Acrescente `details` com brilhos `w` na
> borda de cima à esquerda e costuras com o tom de sombra. Mapeie a base em
> `ITEM_ICON` (`src/ui/pixelIcons.ts`) como uma nova aparência da base, com
> silhueta diferente das que já existem. Rode `npx vitest run` e confira os ícones
> grandes no navegador com o snippet da seção 4.2.
>
> **Ícone de UI:** crie o ícone "<objeto>" como um array de exatamente 12 strings
> de 12 caracteres em `ICONS` (`src/ui/pixelIcons.ts`). Use só chars da paleta,
> `k` para o contorno fechado, `.` para transparente, luz em cima à esquerda,
> sombra embaixo à direita e 3 tons por material.

---

## 8. Herói: spritesheet a partir de arte própria

O cavaleiro **não** é gerado por código como os inimigos: ele vem da arte do
autor (`tools/knight/src.webp`, pixel art ampliada com ~16px por pixel) e vira
`public/assets/hero_knight.png` com:

```bash
python tools/knight/build.py     # precisa de Pillow e numpy
```

O script acha a grade de pixels, reduz para 58x72, limpa a paleta e monta 33
frames de 96x112 (corpo centrado, pés na última linha; o espaço de cima é para a espada erguida):

| Animação | Frames | Como é feita |
|---|---|---|
| `idle` | 0–5 | tronco desce 1px (respiração), capa balança |
| `walk` | 6–13 | 8 quadros (contato, desce, passagem, sobe por perna): perna da frente avança, a que passa sobe 4px, corpo quica e inclina, braço da espada balança em contraponto, capa ondula para trás |
| `attack` | 14–21 | braço (braço, cotoveleira, antebraço, mão) e espada separados da arte; o braço gira no ombro e a espada no punho, numa reamostragem **RotSprite** (8x com Scale2x); a ombreira fica no ombro; atrás da lâmina entra o quadril/escudo da **arte de referência sem espada** (`tools/knight/hips_ref.jpg`, alinhada pixel a pixel por `6_ref.py`); atrás do braço, capa reconstruída; o rastro de corte sai da ponta; impacto no frame 4 |
| `hit` | 22–24 | recuo do tronco (o jogo também pisca o sprite) |
| `death` | 25–32 | cambaleia, joelhos cedem, ajoelha apoiado na espada cravada no chão, solta a espada e tomba **para a frente** (lado do inimigo; RotSprite -25° e -60°) até ficar **de bruços**: o quadro deitado usa uma vista de costas gerada da silhueta (`back_view`: capacete sem visor, capa cobrindo o tronco) girada 90°. O chão é medido pelo **corpo**, não pelo escudo (`put_on_ground` ignora pixels marcados como escudo), então nada flutua; a espada fica deitada atrás e o escudo fica sob o corpo |

Regras para mexer: nunca redesenhe a arte do autor dentro do script, só mova as
partes inteiras (camadas definidas por máscaras em `5_frames.py`) ou gire com
RotSprite. Se trocar a arte, revise as máscaras das partes e os componentes da
braço/espada (`knight_sword.py`, ângulos dos frames em `5_frames.py`) e confira os índices/fps em `src/assets/manifest.ts`.

---

## 9. Cenário (parallax de cada bioma)

Cada bioma (`data/biomes.ts`) tem 3 camadas de parallax + chão, todas geradas em
`src/game/sceneryArt.ts` e registradas como textura em `AssetLoader.createPlaceholders`:

| Índice | Camada | Velocidade | Altura | Névoa |
|---|---|---|---|---|
| 0 | longe (céu, lua/sol, montanhas) | 0.2 | 240 px | 25% |
| 1 | meio (árvores, pirâmides, estalactites…) | 0.5 | 198 px | 10% |
| 2 | perto (arbustos, pedras, cristais…) | 1.0 | 90 px | — |
| 3 | chão (cobertura + terra + pedrinhas) | 1.0 | 60 px | — |

- **Escala:** 1 pixel = 2 px de tela (o herói usa 1,5). As receitas são escritas
  numa grade lógica de 320 colunas e rasterizadas 1,5x mais fina (480 colunas).
- **Objetos** são receitas como as dos itens (`rect`, `ellipse`, `poly`, `capsule`,
  `and`/`or`/`not`), com 3 tons por material (`MATS`), contorno `k` e luz em cima à esquerda.
- **Morros/montanhas** usam `ridge(g, top(x), mat, opts)`: a função precisa ser
  periódica em 320 (use `wave`/`tri` com períodos que dividem 320: 320, 160, 80, 64, 40, 32…).
- **Cores:** `L m M` = cor da camada (`palette.far/mid/near/ground`); `T N E` = `palette.near`
  (material `alt`); o resto é a `PALETTE`. Lava (`y o`), sol, lua e cristais não recebem névoa.
- **Céu:** é a única exceção à regra de não usar degradê. Ele é um degradê vertical
  liso de `palette.sky` (topo) até `palette.horizon`, gerado em `ParallaxView`.
- **Bioma novo:** adicione uma entrada em `SCENES` com os 4 pintores. O teste em
  `manifest.test.ts` exige arte para todo bioma e só chars da paleta.

---

## 10. VFX (golpes, status, especiais)

Todos os VFX ficam em `src/game/vfxArt.ts` e são **32x32 por quadro**, feitos
com as mesmas receitas dos itens (seção 4.2): formas + material da rampa de 5 tons,
contorno `k` e retoques `w`. Cada arte é um gerador `(elemento, quadro) => Recipe`
registrado em `GEN` com o número de quadros.

- **Energia** (fogo, magia, impacto): peças aninhadas, da borda escura para o
  miolo claro (`flat: 1`) e um núcleo branco (`core()`), para dar brilho.
- **Elemento → material** em `EL` (fogo `red`+`gold`, gelo `blue`, veneno `green`,
  sangue `red`, arcano `purple`, pedra `leather`).
- **Projéteis apontam para a esquerda.** Projétil e faísca são exibidos em
  escala 1; auras de status de 0,5 a 1 (pelo tamanho do corpo); especiais de 2 a 4,5.
- **Status persistentes** (`views/StatusAuras.ts`): enquanto o efeito durar, vários
  pontos `[altura, frente]` do corpo recebem a aura em loop.
- **Especiais de chefão**: `playSpecial()` em `BattleScene.ts`, disparado no
  quadro de impacto do golpe do chefão.
- Ver tudo: Mapa → Campo de treino (só em `npm run dev`), botões de especiais e
  lista de inimigos. O teste `vfxLab.test.ts` exige 32x32, contorno e só chars da paleta.
