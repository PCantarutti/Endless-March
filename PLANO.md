# Endless March — Plano e Progresso

> Fonte única da verdade do que o jogo é, do que já foi construído e do que falta.
> Atualizado ao fim de cada etapa. **Última atualização: 07/12/2026 (Etapa 5 concluída).**

## 1. Visão

Endless March é um jogo idle web: o herói anda sozinho para a direita, encontra
inimigos, luta automaticamente e avança de fases. O jogador não controla o combate —
gerencia equipamento, inventário e upgrades. 100% client-side: site estático,
save no localStorage, sem backend.

## 2. Arquitetura (decidida — não reverter sem motivo)

- **Stack:** Vite + TypeScript, Phaser 3 (render, pixelArt), vitest (testes do core),
  zod (validação do save), matter-js (física da pilha de baús). HUD e modais em HTML/CSS por cima do canvas.
- **Core puro** em `src/core`, sem nenhuma dependência de DOM/Phaser:
  `GameCore.tick(dt) → CoreEvent[]`. As views assinam eventos e **nunca** alteram estado.
- **Determinismo:** RNG sfc32 com seed serializada no save; `fork(salt)` para
  sub-streams estáveis. Loot de baú usa `Rng(seed|chest.id)` — o mesmo baú solta os
  mesmos itens em qualquer sessão.
- **Manifesto de assets** (`src/assets/manifest.ts`): core/dados só conhecem ids;
  placeholder é textura gerada em código; trocar por spritesheet = editar o manifesto.
- **Comandos do jogador** (abrir baú, equipar…) empurram eventos numa fila
  (`cmdEvents`) que o próximo tick despeja — HUD e cena recebem tudo pelo mesmo caminho.
- **Save:** chave `th_save` + backups rotativos `th_save_b1..b3` + órfão
  `th_save_corrupt`; campo `version` + cadeia de migração + validação zod.
- **Opções à parte:** `EM_settings` (fora do save e do arquivo exportado). Reset, import e
  save corrompido não mexem nelas; save antigo que ainda traz as opções dentro é migrado.
- Velocidade do jogo (1x/2x/4x) multiplica o dt **na view**; a lógica não sabe da diferença.
- **Sem barra de rolagem nativa em lugar nenhum** (a branca do navegador quebra a pixel
  art): regra global no topo de `src/ui/style.css` e `src/dev/itemEditor.css`; rolagem por
  roda/toque/teclado. Nunca reativar — `noScrollbar.test.ts` falha se alguém reativar.

### Mapa de pastas

| Pasta | Papel |
| --- | --- |
| `src/core` | lógica pura: GameCore, combat, rng, items, loot, formulas, offline, stageGen |
| `src/data` | conteúdo: enemies, stages, biomes, abilities, items, affixes |
| `src/config` | tabelas balanceáveis: `balance.ts`, `loot.ts` |
| `src/game` | Phaser: BattleScene + views (CharacterView, Parallax, FloatingText, VFX) |
| `src/ui` | DOM: hud, inventoryModal, settingsModal, offlineModal, style.css |
| `src/save` | schema, migrate, save, io, offlineClient |
| `src/workers` | `offline.worker.ts` (simulação offline fora da thread da UI) |
| `src/assets` | manifesto de imagens e sons |
| `src/__tests__` | testes vitest do core |

## 3. Status das etapas

### ✅ Etapa 1 — Fundação e combate automático

- [x] Projeto Vite + TS + Phaser 3 (pixelArt, Scale.FIT, `base: './'` para subpasta)
- [x] Core puro determinístico: `tick(dt) → CoreEvent[]`
- [x] RNG sfc32 com `fork(salt)` e snapshot/restore
- [x] Manifesto de assets com placeholders (texturas geradas em código) + fallbacks
- [x] 5 fases predefinidas, 8 biomas com parallax pixel art (3 camadas + chão), 48 tipos de inimigo
      (40 comuns + 8 chefes) com AttackKind
- [x] Combate automático: esquiva → crítico → variância ±10% → mitigação por armadura;
      roubo de vida, dano ao longo do tempo, stun
- [x] 3 habilidades com cooldown (golpe poderoso, rodopio, cura)
- [x] CharacterView: máquina de estados de animação (death > hit > attack > walk > idle),
      barra de HP, name tag
- [x] HUD: fase, bioma, ouro, nível, barra de XP, velocidade 1x/2x/4x, toasts
- [x] Morte → respawn no início da fase mantendo ouro/XP/itens; tween de morte escala
      com a velocidade do jogo (bug do herói invisível corrigido)

### ✅ Etapa 2 — Loot e inventário

- [x] 18 bases de item (8 slots) e 16 afixos com peso e slots permitidos
- [x] 5 raridades (comum → lendário) com cores/brilho; 0 a 4 afixos por item
- [x] Baús: comum (3% por kill) e raro (garantido no fim da fase); tabelas em
      `src/config/loot.ts` (pesos, mínimo por raridade, valores de venda/desmanche)
- [x] Loot determinístico por `(seed, id do baú)`; `openChest` transacional:
      inventário cheio → o baú não abre (nada é perdido)
- [x] Comandos: equipar/desequipar, vender, desmanchar, travar, venda em massa por
      raridade, expansão do inventário com ouro
- [x] Automação: auto-equipar se o "poder" for maior; auto-vender abaixo da raridade
      escolhida — aplicados no momento do loot
- [x] Stats derivados somam equipamento (atributo principal + afixos)
- [x] Modal (tecla **I** / botão 🎒): boneco com 8 slots + atributos totais, grid com
      filtros e ordenação, tooltip comparativo verde/vermelho, ações por item,
      aba de baús com "Abrir todos" e animação de abertura na cor da raridade
- [x] HUD: 🎒 com badge contando baús fechados

### ✅ Etapa 3 — Save e progresso offline

- [x] Schema zod do save completo + campo `version` + cadeia de migração +
      validação na carga (save inválido nunca entra no jogo)
- [x] SaveManager: backups rotativos `b1..b3`; corrompido vira órfão
      `th_save_corrupt` e o jogo oferece começar do zero **sem apagar o backup**
- [x] Autosave: a cada 10s, em eventos importantes (fase, baú, equipar), no unload
      e ao esconder a aba
- [x] Modal de configurações (⚙): exportar `.json` com data/hora no nome, importar
      com preview (fase/nível/data) antes de sobrescrever, teto de offline (4–48h),
      reset com confirmação dupla
- [x] Progresso offline: `simulateOffline` roda o MESMO core em passos de 0.25s
      dentro de Web Worker; modal de boas-vindas com o resumo (kills, ouro, XP,
      níveis, baús, mortes). 12h simuladas ≈ 74ms de CPU. Também dispara quando a
      aba volta de segundo plano por muito tempo
- [x] `GameCore.replaceState` para aplicar import/simulação sem recriar a cena

### ✅ Etapa 4 — Mapa infinito e conteúdo

- [x] Mapa infinito (∞): fases além de `STANDARD_TOTAL` (8 biomas × 15 = 120),
      liberado ao concluir todos os mapas padrão; cada entrada começa corrida
      nova do ∞-1 (`travelToStage` redireciona)
- [x] Pool universal: todo inimigo comum dos biomas aparece nas fases ∞
      (teste cobre 400 fases); mini-chefe no fim de toda fase; chefão de bioma
      a cada 10 fases; bioma/parallax cicla a cada 10; seed `stage-N-v2-endless`
- [x] Recorde: `progress.endlessBest`, salvo em **toda morte** e no clear, nunca
      regrediu; visível no modal do mapa e no HUD (`rec ∞-N`)
- [x] Aba **∞** no modal de mapa: recorde, posição atual, entrar/voltar; cadeada
      até 120/120; título na faixa vermelha do tema (seguindo `PIXEL_ART.md`)
- [x] Save v2 com a **primeira migração real** da cadeia (v1 → v2 ganha
      `endlessBest: 0`), testada com save v1 autêntico
- [x] Toast de desbloqueio do infinito + toast de morte no ∞ anunciando o recorde
- [x] Chefe-por-fase e chefão-por-mapa: já existiam; a Etapa 4 conferiu via
      testes (mini-chefe em toda fase, chefão com ataques especiais)
- [ ] Balanceamento fino do ∞ (tempo de kill, curva de loot) — acompanhar na Etapa 6
- [x] AttackKind visuais extras (ranged/aoe/shield/explodeOnDeath) — feito na Etapa 6

### ✅ Etapa 5 — Progressão e meta

- [x] Level up: gastar pontos de atributo — interface no modal do herói (Status →
      Atributos com botão +; badge pulsante no HUD quando há pontos). O plano
      citava `spendStatPoint` no core, que já existia
- [x] Painel de upgrades comprados com ouro: 5 upgrades (dano, vida, velocidade
      de ataque, ouro encontrado, movimento) em `src/config/upgrades.ts`,
      `GameCore.buyUpgrade` e aba **Upgrades** no modal do herói
- [x] Prestígio: renascer rende tokens (1 a cada 10 fases alcançadas, a partir da
      fase 30) → bônus permanente de +5%/token em dano, vida, ouro e XP;
      `economy.prestigeClaimed` impede farmar a mesma fase; modal com
      confirmação dupla (botão 💀 no HUD) e `GameCore.doPrestige`
- [x] Modo compacto "taskbar": toggle nas Opções (vale no save, classe
      `body.compact` aplicada no boot) + media query para janela estreita
- [x] PWA: `manifest.webmanifest` + ícones 192/512/maskable (pixel art do elmo
      seguindo o `PIXEL_ART.md`, gerados por `tools/pwa/make_icons.py`) +
      service worker `public/sw.js` (pré-cache do shell, rede-primeiro na
      navegação, cache-primeiro nos assets; registrado só em produção)
- [x] Save **v3** com a migração v2→v3 (`economy.prestigeClaimed: 0`), testada
      com save v2 autêntico
- [x] Decisão — progressão de desbloqueio de habilidades: **nada novo**; o
      desbloqueio por nível já existe (`ABILITIES.unlockLevel` filtrado no core)
- [x] Pós-pedido (UI): abas do modal do herói viraram **só ícone com tooltip**
      (padrão `[data-tip]`, contorno pixel + setinha) — em janela estreita nada
      é cortado; modais do compacto agora têm **margem** (antes `100vw` estourava
      a janela); **picture-in-picture** da tela de combate (canvas →
      `captureStream` → janela flutuante do sistema, botão de monitor no HUD)

### ✅ Etapa 6 — Polimento (concluída)

- [x] Balanceamento (pedido do Pedro): iLevel dos itens de baú vem de uma
      **rampa linear até o teto** (`chestIlvlCap`): fase 1 → nível 1, sobe ~1 a
      cada 1,15 fases e **atinge o nível 100 na fase 115** (∞ sempre no teto);
      knobs em `LOOT.ilvlCap` (`max: 100`, `fullStage: 115`)
- [x] Valor de **venda/desmanche escala forte com a raridade**: curva
      `rarityValueMult` 1x → 11x (antes 1x → 4,2x linear) + frações 0.55/0.75;
      comum ficou ~10% melhor, lendário ~3x melhor
- [x] **Frames de impacto**: hitstop curto (35ms hit / 55ms crit, throttle
      150ms anti-st stutter) + shake de câmera em crítico; flash já existia
- [x] **VFX por tipo de ataque**: projétil com cor por elemento (burn/chill/
      poison/bleed) p/ inimigos ranged, anel expansivo em aoe (inimigo e
      whirlwind), explosão com anel+shake em deathExplode; novo `vfx.aoe`
- [x] **Sons procedurais** (WebAudio, `src/ui/audio.ts`): bips chiptune por
      evento (hit/crit/morte/explosão/baú/levelup/chefão), throttle por id,
      toggle **Sons** nas Opções (`settings.muted` salvo), unlock na 1ª
      interação (autoplay) e suspend com a aba oculta
- [x] Sprites reais no lugar dos placeholders, via manifesto (spritesheet/atlas) JÁ FEITO
- [x] **Telemetria por fase** (`src/game/telemetry.ts`): tempo, kills, mortes,
      dano dado/recebido, ouro/h e baús — `window.telemetry.dump()` em DEV
      (console.table); não persiste no save
- [x] **Mobile/touch**: `touch-action: manipulation` + alvos maiores em
      `@media (pointer: coarse)`; segundo plano: áudio suspende + RAF do Phaser
      pausa sozinho (simulação offline já cobria o intervalo)
- [x] Pós-pedido (posicionamento): **ranged nascem atrás da fila melee**
      (`rangedSpawnBack` 150px), param no alcance e **seguram a posição** —
      nunca recuam; quem avança é o herói. Luta engaja ranged do alcance próprio
- [x] Pós-pedido (ferramenta): **laboratório de VFX** — fase dev 900 com um
      inimigo de cada AttackKind (`window.vfxLab()` / `window.exitVfxLab()`)

### ✅ Etapa 7 — Abertura de baús (palco sobre a janela de combate)

- [x] Commit no core ao abrir (`openChest` → `info`): coleção `base|raridade` (NOVO! ou pó
      [1,3,10,30,100]), delta vs equipado no mesmo slot; save ganhou `collection` e
      `economy.dust` (default, sem migração)
- [x] Baú **lendário** (fim de fase de chefão, além do raro): 3 faixas armas/armaduras/
      relíquias, faixa 3 Épico+ (`LOOT.legendary`)
- [x] Overlay `ChestStage`: canvas pixel (escala inteira) + canvas de texto; baús fechados
      caem do topo nas LATERAIS da janela de combate com física de corpo rígido
      (matter-js, `chestPile.ts`): giram, quicam e se amontoam; clique abre
- [x] Animações: comum, raro (suspense/silhueta), lendário (roletas, final inédito), LEVA
      (≤8) e ESTEIRA (9–40, resumo, tooltip, segurar 0.5s pula); >40 = esteiras em fila
- [x] Clique acelera 5x / fecha; fecha sozinho (idle AFK); raro+ pausa a simulação
      (`gameRef.paused`); itens voam pra mochila (máx. 12), pó entra na chegada,
      badge de itens novos e contador de pó no HUD, botão de mudo no HUD
- [x] **Trinca** (3 faixas do lendário com a mesma raridade): 4º item bônus da mesma
      raridade, nível máximo do baú, base diferente das 3 (sorteado no core, antes da
      animação); quase-trinca (feixe + "FALTA 1!" + coração mais rápido); pulsos, 4ª faixa
      e final em 4 colunas. Nível do item junto da raridade nas revelações ("ÉPICO NV97")
- [x] **Vários lendários** (botão "Lendários", abrir sozinho, cliques seguidos): 1 = lendário
      normal; 2 a 5 = **MESA** (uma linha de caça-níquel por baú); 6+ = **MÁQUINA** (esteira
      alimentando um gabinete pixel art: letreiro com lâmpadas, alavanca, portinha do bônus,
      vidro nas 4 janelas, bandeja de moedas). `src/ui/chestLegendMass.ts`
- [x] Faixas do lendário sorteiam entre TODAS as bases (sem rótulos ARMA/ARMADURA/RELÍQUIA)
- [x] Aba de baús do modal do herói removida (os baús vivem na tela; "Abrir sozinho"
      segue no cartão de Automação)
- [x] Tooltip único pro jogo todo (`src/ui/tooltip.ts`): todo `[data-tip]`/`[title]` no balão
      pixel; fora dos painéis, não pisca quando o modal re-renderiza com o combate
- [x] Segurar "+" de atributo / comprar upgrade repete cada vez mais rápido (`HOLD` no modal)
- [x] **Loop de fase (farm):** botão ↻ no canto de cima à direita da janela de combate e
      "Repetir fase" no mapa; só em fase concluída. Ligado, ao concluir a fase o herói recomeça
      a mesma (`progress.loop`, `GameCore.setLoop/canLoop/loopActive`)
- Knobs: `src/config/chests.ts` (timings, cores, pó, pilha, fly) e `LOOT.legendary`
- Dev: `dropChests(n, kind)`, `devTrinca()` (ou BAÚS → Trinca), `chestStage`, `chestSfx`

## 4. Bugs já corrigidos (não repetir)

- **Herói invisível após morrer:** tween de morte em tempo real vs respawn em tempo
  de jogo — em 2x/4x o respawn chegava antes do tween completar. Correção: tween
  escala com a velocidade do jogo + flag `heroPendingRespawn` na cena.
- `CharacterView.setHp` não pode reler a largura da barra como base (encolhimento
  cumulativo) — guarda `barW0`.
- Barra de HP posicionada pela altura COM scale do sprite.
- **Loop infinito na migração de save:** o `while` da cadeia de versões precisa
  reler `data.version` a cada volta (o step migra o campo); cópia local congelada
  trava o vitest para sempre.
- zod: nullable é `.nullable()` (não existe `.null()`); `z.enum(arr)` só infere
  literais se o cast for tupla de literais.
- PowerShell: `cmd | Select-Object -First N` corta o pipeline e deixa o processo de
  cima travado (vitest/tsc parecem "hanging") — redirecionar para arquivo e ler.
- **Save descartado por uma opção:** um script de teste gravou `settings.compact = undefined`
  (variável da página perdida num reload do Vite) e o zod recusou o save INTEIRO. Agora os
  campos de `settings` têm `.catch(padrão)` no schema: preferência estragada nunca custa o
  progresso. Ao testar no console, nunca restaure estado a partir de variável de `window`.
- **Modal do inventário travando (21 fps):** capacidade inflada pra 99999 num teste de dev →
  99999 células por render. Agora `GameCore.sanitizeInventory` recalcula a capacidade
  (iniciais + 4 por expansão) ao carregar/trocar o estado.
- Build não aceita top-level await → boot inteiro dentro de `async function boot()`.
- Phaser não passa data para a primeira cena → core compartilhado via `gameRef.ts`.

## 5. Comandos e estado atual

- `npm run dev` — servidor de desenvolvimento
- `npm test` — vitest (**168 testes** passando)
- `npm run build` — build estático em `dist/`
- Saves no localStorage: `th_save`, backups `th_save_b1..b3`, órfão `th_save_corrupt`
- `python tools/pwa/make_icons.py` — regera os ícones PWA (arte em texto no script)

## 6. Como atualizar este arquivo

Ao fechar uma etapa: marque os checkboxes dela como `[x]`, mova o que houver de
novo (bugs, decisões) para as seções próprias e atualize a linha de "Última
atualização" no topo.