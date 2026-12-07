# Taskbar Hero — memória do projeto

## Estado atual

**Etapa 3 concluída** (2026-12-07): save completo (zod + versionamento + migração,
backups rotativos, exportar/importar com preview, reset duplo-confirmação) e
progresso offline no Web Worker com modal de resumo. 68 testes vitest passando.
Etapa 2: loot (baús, raridades, afixos, modal de inventário). Etapa 1: setup + core
+ combate automático + manifesto com placeholders + HUD.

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

## Próximas etapas

4. Procedurais na prática + mais conteúdo de inimigos
5. Progressão/upgrades/prestígio/PWA/modo compacto
6. Polimento (frames de impacto sincronizados, sons, balanceamento)

## Comandos

- `npm run dev` / `npm test` / `npm run build` (dist com `base: './'`)