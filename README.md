# Taskbar Hero

Jogo idle web estilo "Taskbar Hero": um herói anda sozinho para a direita, encontra inimigos,
luta automaticamente e avança de fases. O jogador não controla o combate — gerencia equipamento,
inventário e upgrades. 100% client-side, save no localStorage.

**Status:** Etapas 1–3 concluídas (core + combate + loot/inventário + save/offline).
Etapas seguintes: procedurais/chefes → progressão/PWA → polimento.

## Inventário e loot (Etapa 2)

- Tecla **I** ou o botão 🎒 no HUD abre o modal (o jogo continua rodando por baixo).
- Esquerda: boneco com 8 slots + atributos totais; direita: grid com filtros por
  slot/raridade, ordenação (raridade, ilvl, poder, recentes), tooltip comparativo
  (verde/vermelho por atributo vs o equipado), clique seleciona + duplo clique
equipa, vender/desmanchar/travar, venda em massa por raridade e expansão com ouro.
- Aba **Baús**: baús fechados acumulam (3% por kill, raro garantido no fim da fase);
  "Abrir todos" com animação de brilho na cor da raridade.
- Automação: auto-equipar se o "poder" (soma ponderada dos atributos) for maior e
  auto-vender abaixo da raridade escolhida — aplicados no momento do loot.
- Loot 100% determinístico por `(seed do jogo, id do baú)`: o mesmo baú sempre
  solta os mesmos itens, em qualquer sessão.
- Tabelas de balanceamento em `src/config/loot.ts`; bases e afixos em `src/data/`.

## Save e progresso offline (Etapa 3)

- Autosave a cada 10s, em eventos importantes (fase, baú, equipar…) e no unload/
  `visibilitychange`. Chave `th_save` + backups rotativos `th_save_b1..b3`.
- Save validado com zod na carga; campo `version` + cadeia de migração
  (`src/save/migrate.ts`). Corrompido → vai para o órfão `th_save_corrupt` e o
  jogo oferece começar do zero sem apagar nada.
- Configurações (⚙ no HUD): exportar `.json` com data/hora no nome, importar com
  preview (fase/nível/data) antes de sobrescrever, teto de offline e reset com
  confirmação dupla.
- Progresso offline: o MESMO core roda em passos de 0.25s dentro de um Web Worker
  (`src/workers/offline.worker.ts`); o modal de boas-vindas mostra o resumo
  (kills, ouro, XP, níveis, baús, mortes). 12h de simulação ≈ 74ms de CPU.
  Também dispara quando a aba volta de segundo plano por muito tempo.

## Pixel art

Toda a arte (ícones de UI, itens, herói e inimigos) é texto no código, sem arquivos de imagem.
Para criar arte nova no mesmo estilo, siga o guia **[PIXEL_ART.md](PIXEL_ART.md)**.

## Stack

- [Vite](https://vitejs.dev/) + TypeScript
- [Phaser 3](https://phaser.io/) para renderização (pixelArt)
- [Vitest](https://vitest.dev/) para testes do core
- HTML/CSS para HUD e modais
- Sem backend: `dist/` é um site estático

## Setup

```bash
npm install
npm run dev        # http://localhost:5173
```

## Testes

```bash
npm test           # roda uma vez
npm run test:watch # modo watch
```

Cobrem o core (RNG determinística, combate, geração procedural de fases, simulação,
integridade do manifesto de assets). O core não depende de DOM/Phaser — roda em node puro.

## Build e deploy

```bash
npm run build      # gera dist/ estática
npm run preview    # serve o dist localmente
```

O Vite está configurado com `base: './'`, então o `dist/` funciona em qualquer subpasta
(`exemplo.com/jogo/`) sem configuração extra. Qualquer servidor estático serve:

- **nginx:** copie `dist/` para `/var/www/html/`
- **GitHub Pages:** `npx gh-pages -d dist` (ou action)
- **Cloudflare Pages / Vercel / Netlify:** aponte para o repo, build command `npm run build`, output `dist`

## Arquitetura

```
src/
├── core/          # LÓGICA PURO — zero DOM/Phaser, RNG seedado, determinístico
│   ├── GameCore.ts     # tick(dt) → eventos; comandos do jogador
│   ├── rng.ts          # RNG sfc32 com fork() por salt
│   ├── formulas.ts     # ★ todas as fórmulas de balanceamento (comentadas)
│   ├── combat.ts       # resolução de golpe: esquiva→crítico→variância→armadura
│   ├── stageGen.ts     # fases predefinidas + procedurais (seed = nº da fase)
│   └── ...
├── data/          # CONTEÚDO: inimigos, biomas, fases, habilidades (dados puros)
├── config/        # balance.ts — constantes globais (chance de baú, tetos...)
├── assets/        # manifest.ts — ★ manifesto central de sprites/VFX/fundos (só ids)
├── game/          # RENDERIZAÇÃO Phaser — só LÊ o estado do core, nunca altera
│   ├── scenes/BattleScene.ts
│   └── views/          # CharacterView (máquina de estados de animação), Parallax, VFX
├── ui/            # HUD e modais em DOM
└── __tests__/     # vitest
```

**Regra de dependência:** `data`/`config` não importam `game`/`ui`; `core` só conhece
**ids** do manifesto (nunca caminhos de arquivo); views assinam eventos do core.
Um teste garante que todo id usado nos dados existe no manifesto.

### Loop

`GameCore.tick(dt)` avança a simulação e devolve `CoreEvent[]`
(`enemy.spawned`, `damage.dealt`, `combat.started`, `unit.died`, `stage.completed`,
`chest.dropped`, `hero.leveledUp`...). A `BattleScene` consome os eventos e espelha
o estado nas views. Velocidade 1x/2x/4x multiplica o `dt` — a lógica não sabe da diferença.

### Controles

- Teclas `1` / `2` / `4`: velocidade do jogo (ou botões no HUD)
- O jogo continua rodando com modais abertos (por design)

## Como adicionar um sprite animado

Tudo passa pelo **manifesto** (`src/assets/manifest.ts`). O core e os dados só conhecem ids.

1. **Coloque o arquivo** em `public/assets/` (ex.: `public/assets/hero_knight.png` —
   spritesheet horizontal, ou atlas JSON da TexturePacker/Aseprite).
2. **Edite a entrada** no manifesto, trocando o placeholder pela fonte real:

```ts
'hero.knight': {
  source: {
    kind: 'spritesheet',
    file: 'assets/hero_knight.png',   // relativo a public/
    frameWidth: 48,                   // tamanho de cada frame
    frameHeight: 48,
  },
  anchor: { x: 0.5, y: 1 },   // pivot: 0.5/1 = centralizado, pé no chão
  scale: 2,
  offsetX: 0, offsetY: 0,     // ajuste fino de posicionamento
  flipX: false,               // true se a arte vier virada pro lado errado
  hitbox: { w: 20, h: 40 },   // área de colisão/alcance (px, alinhada ao anchor)
  animations: {
    // índices das frames na spritesheet + fps + loop
    idle:   { frames: [0, 1, 2, 3],     fps: 6,  loop: true },
    walk:   { frames: [4, 5, 6, 7],     fps: 10, loop: true },
    attack: { frames: [8, 9, 10, 11],   fps: 12, loop: false,
              hitFrame: 2,              // frame em que o golpe "acerta"
              returnTo: 'idle' },       // volta pra qual anim ao terminar
    hit:    { frames: [12],             fps: 8,  loop: false },
    death:  { frames: [13, 14, 15, 16], fps: 8,  loop: false },
    // extras opcionais: attack2, cast, special, spawn, stunned
  },
},
```

3. **Nada mais muda.** Nomes de animação esperados: `idle`, `walk`, `attack`, `cast`,
   `hit`, `death` (+ extras). Fallback automático: `attack2`→`attack`, `cast`→`attack`,
   `stunned`→`hit`, qualquer uma→`idle`; sprite inexistente → placeholder magenta
   (aviso no console só em dev).

Para atlas (TexturePacker/Aseprite): `source: { kind: 'atlas', file: '...', json: '...' }`.

**Fundos de bioma:** `manifest.backgrounds['biome.X'].layers` — cada camada tem
`texture`, `speed` (parallax: 0 = parado, 1 = junto com a câmera) e `tile: true`.

**VFX:** `manifest.vfx['vfx.X']` — partículas (`{ kind:'particles', color, count, life, speed, gravity }`)
ou spritesheet. A cena dispara por id nos eventos do core.

**Item icons:** `manifest.itemIcons` mapeia base do item → arquivo; `_fallback` para o resto.

## Balanceamento

- Constantes (chances, tetos, velocidades): `src/config/balance.ts`
- Fórmulas (XP, dano, escalonamento procedural, mitigação): `src/core/formulas.ts`
- Conteúdo (inimigos, fases, biomas, habilidades): `src/data/`

## Mapa infinito (∞)

Ao concluir as 120 fases padrão (8 biomas × 15), a aba **∞** do mapa de fases
(tecla M) é liberada. Cada entrada começa uma corrida nova do ∞-1:

- todos os inimigos comuns dos biomas aparecem, em ondas que crescem sem limite;
- toda fase fecha com um mini-chefe; a cada 10 fases, um chefão de bioma;
- o **recorde** (`endlessBest`) é salvo em toda morte e aparece no mapa e no HUD;
- o save é a versão 2: saves v1 migram sozinhos ao carregar.

## Roadmap (entregas por etapa)

- [x] **1.** Setup + core + combate automático + manifesto com placeholders
- [x] **2.** Loot: baús, raridades, afixos, modal de inventário/equipamento
- [x] **3.** Save: localStorage, autosave, versionamento, exportar/importar, progresso offline
- [x] **4.** Mapa infinito (∞) liberado após 120/120 fases: pool universal de
       inimigos, mini-chefe por fase, chefão a cada 10, recorde salvo em toda morte
- [ ] **5.** Progressão: níveis, upgrades, prestígio, modo compacto, PWA
- [ ] **6.** Polimento: animações, partículas, sons, balanceamento