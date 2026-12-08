# Endless March — memória do projeto

## Estado atual

**Etapa 5 concluída** (2026-12-07): upgrades com ouro (5, tabela
`src/config/upgrades.ts`, `buyUpgrade` + aba **Upgrades** no modal do herói);
prestígio (renascer rende 1 token/10 fases a partir da 30 → +5%/token em dano/vida/
ouro/XP; `economy.prestigeClaimed` anti-farm; modal 💀 com dupla confirmação);
modo compacto "taskbar" (toggle no save + `body.compact` + media query); PWA
(manifest + ícones do elmo via `tools/pwa/make_icons.py` seguindo PIXEL_ART.md +
`public/sw.js` registrado só em PROD); save v3 (migração v2→v3). Desbloqueio de
habilidades: já existia por nível — decisão, nada novo. Pós-pedido de UI: abas do
modal do herói só ícone + tooltip `[data-tip]` (CSS puro), modais do compacto com
margem, picture-in-picture da luta (`src/ui/pictureInPicture.ts`, ícone `pip`).
106 testes vitest passando.
**Etapa 4** (2026-12-07): mapa infinito (∞) liberado após 120/120 fases padrão —
pool universal, mini-chefe por fase, chefão a cada 10, recorde `endlessBest`; save v2.
Etapa 3: save completo (zod + versionamento + migração, backups rotativos,
exportar/importar com preview, reset duplo-confirmação) e progresso offline no Web
Worker com modal de resumo. Etapa 2: loot. Etapa 1: setup + core + combate.

**UI pixel art** (2026-12-07): ícones 12x12 em texto (`src/ui/pixelIcons.ts`) → data URL;
sprites de herói/inimigos gerados por família + cor do manifesto (`src/game/pixelSprites.ts`);
fontes Press Start 2P + VT323 (@fontsource). **Guia para criar arte nova: `PIXEL_ART.md`.** Lógica: pontos de atributo gastáveis,
auto-abrir baús, anel substitui o mais fraco, golem/buff atacam, DoT corre fora do combate.

## Decisões de arquitetura (não reverter sem motivo)

- **Phaser 3** para render; core em `src/core` sem nenhuma dependência de DOM/Phaser
  (roda em node → testes e, na Etapa 3, Web Worker).
- **Determinismo:** `Rng` (sfc32) com seed serializada no save; `fork(salt)` para
  sub-streams estáveis. O loot de baú usa `new Rng(seed|chest.id)` (independente do
  estado do rng global): o mesmo baú solta os mesmos itens em qualquer sessão.
- **Comandos do jogador** (openChest/equip/sell...) empurram eventos numa fila
  (`cmdEvents`) que o próximo `tick` despeja — HUD e cena recebem tudo pelo mesmo caminho.
- openChest é **transacional**: se o inventário não comportar, o baú não abre.
- **Core → eventos → views.** `GameCore.tick(dt)` devolve `CoreEvent[]`; views só leem.
  Velocidade do jogo multiplica o dt na view (a lógica não sabe da diferença).
- **Manifesto de assets** (`src/assets/manifest.ts`): core/dados só conhecem IDS.
  Placeholder → textura gerada em código. Trocar por spritesheet = editar o manifesto.
- **Save:** chave `th_save` + backups rotativos `th_save_b1..b3` (Etapa 3).
  Campo `version` + migração em cadeia + validação zod.
- Fases predefinidas: `src/data/stages.ts` (índice = fase-1). Procedurais: seed
  `stage-N-v2`, 15 fases por bioma: 1–14 terminam com mini-chefe, a 15ª com o chefão do bioma (com ataques especiais); ondas crescem a cada 2 fases.
- Escalonamento procedural só além das predefinidas (`stage > PREDEFINED_STAGES.length`)
  em `GameCore.trySpawn` — quando a lista predefinida crescer (30), o offset acompanha.
- **Mapa infinito (Etapa 4):** fases além de `STANDARD_TOTAL` (biomas × 15) são ∞;
  o modo é DERIVADO do número da fase (`isEndless`), sem campo de modo. Pool universal
  (`ALL_ENEMIES` em stageGen), seed `stage-N-v2-endless`, chefão a cada 10 fases,
  bioma cicla a cada 10. `travelToStage` em fase ∞ exige desbloqueio e sempre volta
  ao ∞-1 (corrida nova). Recorde em `progress.endlessBest`, atualizado em
  `GameCore.updateEndlessRecord()` (morte e clear).
- **Upgrades (Etapa 5):** tabela `src/config/upgrades.ts` (id = chave em
  `state.upgrades`; custo `baseCost * costGrowth^nível`). As fórmulas de
  `computeHeroStats` já liam `upgrades.hp/damage/attackSpeed/goldFind/speed` —
  o core só ganhou `buyUpgrade` e a UI a aba Upgrades.
- **Prestígio:** tokens = `floor(highestStage/10) - floor(prestigeClaimed/10)`,
  gate `BALANCE.prestige.minStage` (30); bônus aplicado em `computeHeroStats`
  (5º parâmetro `prestigeTokens`, +5%/token em dano/vida/ouro/XP). `doPrestige`
  zera herói/ouro/upgrades/inventário/equipamento/fases e MANTÉM endlessBest,
  automação, opções e meta (recorde ∞ é troféu).
- **PWA:** `public/manifest.webmanifest` + `public/sw.js` (bumpar VERSION apaga
  caches; navegação rede-primeiro, assets cache-primeiro); registro em main.ts só
  `import.meta.env.PROD`; ícones regeneráveis com
  `python tools/pwa/make_icons.py` (arte em texto no script, paleta do jogo).
- **Compacto:** `settings.compact` no save; classe `body.compact` aplicada no
  boot e no toggle das Opções (que salva na hora). Modais no compacto usam
  `calc(100vw - 32px)` — nunca 100vw (some com a margem do mixin e estoura).
- **Tooltips de UI:** padrão `[data-tip]` em CSS puro (::after + setinha ::before,
  contorno pixel). Botão hoverado precisa de `z-index` próprio, senão o ::after é
  recortado pelo irmão seguinte.
- **PiP da luta:** `src/ui/pictureInPicture.ts` — canvas Phaser via
  `captureStream(30)` → `<video>` escondido → `requestPictureInPicture`. Ao
  sair (leavepictureinpicture) o stream é descartado e refeito na próxima entrada.

## Pegadinhas já corrigidas (não repetir)

- `CharacterView.setHp` NÃO pode reler `hpFill.width` como base (encolhimento
  cumulativo) — guarda `barW0`.
- Barra de HP posiciona pela altura COM scale do sprite (`spriteH * scaleVal`).
- Teste de morte: herói com 1hp morre só se o HP for forçado durante `phase === 'fighting'`
  (fora do combate a regen cura antes do inimigo chegar).
- Phaser não passa data para a primeira cena: core via `src/game/gameRef.ts`.
- Herói é recriado no evento `stage.started` (a morte destruiu a view).
- **Bug do herói invisível (corrigido):** tween de morte roda em tempo real, respawn em
tempo de jogo — em 2x/4x o respawn chegava antes do tween completar, `isDestroyed()`
dava false e o tween pendente destruía a view nova. Correção: tween de morte escala
com `timeScale` (= speed do jogo) E a cena usa a flag `heroPendingRespawn` (marcada em
`unit.died` do herói) em vez de confiar em `isDestroyed()` no momento do respawn.
- **Loop infinito na migração (corrigido):** o `while` da cadeia de versões PRECISA
  reler `data.version` a cada volta (o step migra o campo); usar uma cópia local
  congelada trava o vitest para sempre.
- zod: nullable é `.nullable()` (não existe `.null()`); e `z.enum(arr)` só infere
  literais se o cast for tupla de literais (`as [SlotT, ...SlotT[]]`).
- PowerShell: `cmd | Select-Object -First N` corta o pipeline e deixa o processo
  de cima travado (vitest/tsc parecem "hanging"); redirecionar p/ arquivo e ler.
- `createNewGame()` devolve o **estado**, não o core: nos testes use
  `new GameCore(createNewGame(seed))`.
- Autosave em `beforeunload`/`visibilitychange`: limpar o localStorage e dar reload
  **regrava** o estado em memória. Para resetar em teste, mude o estado em memória,
  empurre `state.dirty` em `cmdEvents` e aguarde o save.
- `.map-title` depende do banner de pergaminho via `background-image`; em fundo
  escuro (aba ∞) o texto `--ink` fica invisível — a aba ∞ usa a faixa `--ribbon`.
- **Smoke test no navegador suja o save do usuário** (autosave grava o estado em
  memória): para limpar, `new window.core.constructor()` + `replaceState(fresh.state)`
  e recarregar — o unload salva o estado NOVO (limpar localStorage sozinho não
  resolve; já está anotado acima sobre o antesunload regravar).
- `browser_click` com `[data-act="x"]` pode casar 2 elementos (HUD + modal):
  escopo pelo container (ex.: `.modal-panel.prest [data-act="prestige"]`).
- Vite avisa "chunk > 500 kB" no stderr; no PowerShell isso aparece como
  "NativeCommandError" mesmo com exit code 0 — julgar pelo exit code.

## Próximas etapas

6. Polimento (frames de impacto sincronizados, sons, balanceamento; ataque
   ranged/aoe/shield/explodeOnDeath com visual; balanceamento fino do ∞)

## Comandos

- `npm run dev` / `npm test` / `npm run build` (dist com `base: './'`)