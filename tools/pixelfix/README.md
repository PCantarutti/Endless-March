# Reconstrução de pixel art (`tools/pixelfix`)

A arte de itens, monstros e do cavaleiro foi feita por IA: imagens grandes que
*parecem* pixel art (blocos de ~5–12 px de tela por pixel de arte), em JPEG, com
bordas borradas e grade levemente irregular. Reduzir essas imagens com `resize`
mistura blocos vizinhos e dá cores intermediárias e contorno sujo. Era esse o
motivo da arte "em baixa resolução" no jogo.

Estes scripts **acham a grade de pixels da imagem e leem 1 cor por pixel de
arte**, reconstruindo a pixel art como ela foi pensada. Depois desenham essa arte
no tamanho em que o jogo vai mostrar, com cada pixel de arte do mesmo tamanho.

| Arquivo | O que faz |
|---|---|
| `regrid.py` | Núcleo: acha a grade, lê a arte nativa, mede a confiança, desenha em outra resolução |
| `../items/regrid_items.py` | Itens: folhas de 24 itens → `public/assets/items/<set>_<tipo>.png` |
| `../monsters/build.py` | Monstros: 3 folhas por monstro (andar, atacar, parado) → `public/assets/monsters/<id>.png` + `src/assets/monsters.json`. Também o golem (arte própria, `../golem/build.py`) |
| `../knight/build_v2.py` | Cavaleiro → `public/assets/heroes/knight.png` + `knight_portrait.png` + `src/assets/heroes.json` |
| `vitePlugin.ts` | Endereços `/__dev/sprite/*` das telas de dev (só no `npm run dev`) |
| `original/` | Sprites e `monsters.json` **de antes** da reconstrução. Nunca mudam |

Requisitos: Python 3 com `Pillow`, `numpy` e `scipy`. Rode sempre da raiz do projeto.

---

## Como funciona (`regrid.py`)

1. **Perfil de bordas.** Soma a diferença de cor entre colunas vizinhas (e entre
   linhas). As bordas entre pixels de arte viram picos que se repetem a cada *passo*.
2. **Passo e fase** (`find_step`, `find_phase`). Testa passos de 4 a 16 px (em
   0,02) e fases de 0,25 px. A nota de um passo é *borda nas linhas da grade*
   menos *a maior borda dentro das células* (a 1/3, 1/2 e 2/3 da célula). Um
   passo 2×, 3× ou 4× o real cai em bordas de verdade dentro da célula e perde
   pontos, e um passo menor que o real põe linhas no meio dos blocos. X e Y
   pontuam juntos, porque pixel de arte é quadrado.
3. **Leitura** (`grid_sample`). Cada célula vira 1 pixel: mediana das cores do
   **miolo** da célula (os 50% centrais, longe da borda borrada). A célula é
   transparente se menos da metade dela for arte. Devolve também a origem da
   grade, para saber onde cada pixel de arte fica na imagem.
4. **Confiança** (`grid_confidence`). Borda nas linhas ÷ maior borda dentro das
   células, no pior eixo. Pixel art limpa dá > 10 (folhas de itens: ~300;
   monstros "parados": 8–55). IA já reduzida e borrada fica perto de 1.
5. **Paleta** (`quantize`, `quantize_many`). Median cut sem dither para tirar o
   ruído de JPEG. `quantize_many` usa uma paleta só para vários frames, para a
   animação não piscar de cor. Nos itens é usada (24 cores). Nos monstros e
   heróis está **desligada** (`COLORS = 0`): o median cut apagava cores pequenas
   (olhos, joias, faíscas), e o PNG final já sai com paleta de 256 cores (octree).
6. **Desenho** (`render`). Desenha a arte nativa numa grade de saída qualquer,
   com supersample 8×8 e média. É a imagem ideal naquela resolução: cada pixel de
   arte sai do mesmo tamanho (± a borda), com silhueta de alfa binário.

Uso avulso, para uma imagem qualquer com fundo magenta ou transparente:

```powershell
python tools/pixelfix/regrid.py entrada.png saida.png --scale 8 --colors 24
```

---

## Itens — `tools/items/regrid_items.py`

```powershell
python tools/items/regrid_items.py [pasta_folhas] [--preview] [--only <set>_<tipo>] [--out pasta]
```

- **Entrada:** `~/Downloads/Assets/<Tipo>_<Tipo>_<Tipo> (1|2).jpg`, com fundo
  magenta, 8 colunas (sets) e 3 linhas (tipos). Cada folha é uma grade uniforme
  de 240×134 pixels de arte (~11,47 px cada); a folha inteira é reconstruída de uma vez.
- **Recorte:** componentes conexos na arte nativa. Itens encostados são separados
  por erosão até sobrarem 24 núcleos. Brilhos soltos a até 2 px vão para o item;
  mais longe disso é ruído do vizinho.
- **Nome do arquivo:** coluna → set pelo grupo A/B (`GROUPS`, `A_SHEET`).
  `cotadeferro` vira `cota`.
- **Saída:** quadrado com a arte centrada e 4% de margem (o mesmo enquadramento
  de antes, então os ajustes de `itemData.json` continuam valendo), ampliado
  **×8 por vizinho mais próximo** (`SCALE`).
- **Exibição:** o CSS reduz com suavização (`.px-icon.item-art { image-rendering: auto }`).
  Assim todo pixel de arte sai do mesmo tamanho em qualquer tamanho de ícone, sem
  as colunas repetidas que o `pixelated` deixava. Os canvas dos baús continuam
  com o `drawImage` de sempre.
- `--preview` grava `tools/items/regrid_preview.png` (antes × depois).
- `--only` gera só esse item (lê só a folha dele). `--out` grava numa pasta à
  parte sem mexer no jogo (é o que a tela de dev usa).

## Monstros — `tools/monsters/build.py`

```powershell
python tools/monsters/build.py [--res 1.5] [--only id,id] [--out pasta] [zip ...]
```

- **Entrada:** `~/Downloads/sprite sheet andando.zip`, `sprite sheet atacando.zip`
  e `assets parados.zip`. Cada imagem é achada pelo hash em `SHEETS`.
- Por monstro saem 9 frames: 0–3 andando, 4–7 atacando, 8 parado. `split()` separa
  os frames; a âncora é o centro do corpo, com o pé na última linha.
- **Grade ou não:** cada folha tem seu próprio passo (os "parados" vieram em
  1024 px e são grade limpa; muitas de andar/atacar vieram reduzidas e borradas).
  Se o passo achado ficar abaixo de 15,5 px (encostado no fim da busca, 16, é
  ruído casando por acaso) e a confiança mediana da folha for **≥ `GRID_MIN` (1.3)**,
  usa a reconstrução;
  abaixo disso, forçar uma grade piora a arte, então a folha é **reduzida por
  área** direto na resolução final (sem posterizar). As duas formas convivem no
  mesmo monstro.
- **Tamanho:** a altura do corpo em *unidades de arte* vem da caixa do inimigo em
  `src/data/enemies.ts` (`SIZE`, `MIN_H`), igual a antes. O manifesto desenha com
  escala 2.
- **Resolução (`--res`, `RES`):** px da textura por unidade de arte.
  - `2` = 100%: 1 texel = 1 px do jogo (escala de tela 1). Acima disso não ganha
    nada, porque o Phaser desenha na resolução interna do jogo.
  - `1.5` = **75%: o padrão validado**, o que está no jogo hoje. Escala de tela
    1,333: o jogo desenha por vizinho mais próximo, então 1 em cada 3 texels sai
    duplicado.
  - `1` = 50%: a mesma resolução dos sprites antigos, mas com a arte reconstruída.
- **Saída:** a folha em 1 linha, gravada como **PNG de paleta 256 cores**
  (`save_png`, ~5× menor que RGBA e igual a olho). A entrada do monstro em
  `monsters.json` traz `fw`, `fh`, `res`, `hitbox` (em unidades de arte) e `attackFps`.
- **Golem de Pedra (`rock_golem`):** não vem dos zips. Está em `CUSTOM`, que aponta
  para `tools/golem/build.py`: esse módulo recorta os quadros de `src_walk.webp` e
  `src_slam.jpg` (fundo branco) e diz a altura (`BODY_H = 48` unidades). Saem 8
  quadros (0–3 andando, 4–7 golpe, sem "parado"); as animações dele ficam em
  `GOLEM_ANIMS` no manifesto. Monstro novo com arte própria: um módulo com
  `BODY_H` e `parts()` + uma linha em `CUSTOM` (e `CUSTOM_ANIMS` se os quadros fugirem do padrão).
- `--only` gera só esses ids e atualiza só a entrada deles em `monsters.json`.
  `--out` grava `<id>.png` + `<id>.json` numa pasta à parte, sem mexer no jogo.
- Leva ~12 s por monstro (~10 min todos).

## Heróis — `tools/knight/build_v2.py` (cavaleiro)

```powershell
python tools/knight/build_v2.py [--res 2] [--out pasta]
```

Usa as mesmas funções dos monstros (`regrid_sheets`, `compose`, `save_png`), com
os zips `download (1..4).zip`. Saída em `public/assets/heroes/`: `knight.png`
(20 frames) e `knight_portrait.png` (frame 0 recortado, retrato do inventário),
e a entrada `knight` em `src/assets/heroes.json`: `fw`, `fh`, `res` e `portrait`.
Hoje está em `res` 2 (100%): quadro 142×111.

Todo o jogo lê o herói desse JSON (`HEROES`, `heroSheetUrl`, `heroPortraitUrl` em
`src/assets/manifest.ts`): o manifesto, o menu inicial, o retrato do inventário e o
herói animado do modo rogue. Mudar a resolução não exige mexer em código.

**Novo herói:** um script de build no mesmo formato (grava `<id>.png`,
`<id>_portrait.png` e `<id>.json` com `--out`), a linha dele em `HERO_SCRIPTS`
(`vitePlugin.ts`), o nome em `NAMES` (`src/dev/heroEditor.ts`) e o personagem
`hero.<id>` no manifesto.

---

## Como o jogo usa `res`

- `CharacterDef.res` (manifesto) e `monsters.json` → `res`: texels por unidade de arte.
- `CharacterView` desenha a textura com `scale / res`. `scale`, `hitbox`,
  `offsetY` e os ajustes da tela de dev continuam em unidades de arte, então nada
  do que foi ajustado muda com a resolução.
- O mesmo vale para o contato dos efeitos com os pixels (`bodyPointOnPixels`).
- Sprite sem `res` (os originais) = 1, o comportamento antigo.

---

## Telas de dev (ajuste com prévia)

Em `npm run dev`:

- **`items.html`:** abra um sprite; a seção *Reconstruir sprite* fica no fim do painel.
- **`monsters.html`:** abra um monstro; a seção recolhível *Reconstruir sprite*
  fica abaixo de *Sprite*. O resumo dela diz se o monstro está "original" ou
  "reconstruído". Inclui o golem.
- **`heroes.html`:** lista os heróis de `heroes.json` (hoje só o cavaleiro);
  escolha um e a seção aparece ao lado. Aplicar e restaurar também trocam o retrato.

Cada seção mostra **Original | Atual (no jogo) | Prévia**. Nos monstros aparece a
folha inteira no tamanho do combate, desenhada como o Phaser desenha.

| Botão | Efeito |
|---|---|
| Resolução (monstros e heróis) | 100% / **75% (padrão)** / 50% → `--res 2 / 1.5 / 1` |
| Gerar prévia | Roda o script com `--only` + `--out` numa pasta temporária. Não muda o jogo |
| Aplicar prévia | Pede confirmação e copia a prévia para `public/assets/...`. Monstros/heróis também gravam a entrada em `monsters.json`/`heroes.json` |
| Restaurar original | Pede confirmação e copia de `tools/pixelfix/original/` (PNGs + entrada original do JSON) |

- **Monstros e heróis:** aplicar ou restaurar muda o JSON e o Vite recarrega a
  página. A prévia gerada se perde no recarregamento; para aplicar de novo, gere outra.
- **Itens:** a página não recarrega, e a miniatura da grade já mostra o sprite novo.
- **Pasta das prévias:** `%TEMP%/endless-march-sprite/<item|monster|hero>/`.

Endereços (`vitePlugin.ts`, só no servidor dev):

```
POST /__dev/sprite/preview {kind: 'item'|'monster'|'hero', id, res?}
POST /__dev/sprite/apply   {kind, id}
POST /__dev/sprite/restore {kind, id}
GET  /__dev/sprite/file/<preview|original>/<kind>/<id>.png
GET  /__dev/sprite/original-meta/<monster|hero>
```

O `id` só aceita `[a-z0-9_]`, e o Python é chamado como `python` (precisa estar no PATH).

## Originais (`original/`)

Cópia dos sprites do commit anterior à reconstrução: 384 itens (64×64), 48
monstros (golem incluso) com o `monsters.json` original, e o cavaleiro (`heroes/`,
folha 70×55 + retrato) com o `heroes.json` original. O golem original era
`public/assets/enemy_rock_golem.png` (128×144, escala 1); na convenção nova ele
equivale a `res` 2 com escala 2, e é assim que está registrado aqui. Ficam fora de `public/` para não irem no
build de produção (3,8 MB); o servidor dev serve as imagens direto daqui. **Não
edite nem regere esta pasta:** é a referência para comparar e para restaurar.

## Limites conhecidos

- As folhas de IA precisam existir em `~/Downloads` (os caminhos estão nos scripts).
- `GRID_MIN` é um limiar empírico. Se uma folha nova ficar ruidosa (grade errada),
  suba o valor; se ficar borrada demais (deveria ter usado a grade), desça.
