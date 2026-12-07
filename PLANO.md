# Taskbar Hero — Plano e Progresso

> Fonte única da verdade do que o jogo é, do que já foi construído e do que falta.
> Atualizado ao fim de cada etapa. **Última atualização: 07/12/2026 (Etapa 3 concluída).**

## 1. Visão

Jogo idle web estilo "Taskbar Hero": o herói anda sozinho para a direita, encontra
inimigos, luta automaticamente e avança de fases. O jogador não controla o combate —
gerencia equipamento, inventário e upgrades. 100% client-side: site estático,
save no localStorage, sem backend.

## 2. Arquitetura (decidida — não reverter sem motivo)

- **Stack:** Vite + TypeScript, Phaser 3 (render, pixelArt), vitest (testes do core),
  zod (validação do save). HUD e modais em HTML/CSS por cima do canvas.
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
- Velocidade do jogo (1x/2x/4x) multiplica o dt **na view**; a lógica não sabe da diferença.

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

### ⬜ Etapa 4 — Fases procedurais e conteúdo

- [ ] Validar a geração procedural na prática (o gerador já existe em `stageGen`:
      seed `stage-N-v2`, 15 fases por bioma: 1–14 terminam com mini-chefe, a 15ª com o chefão do bioma; ondas crescem a cada 2 fases)
      e balancear o escalonamento além das fases predefinidas
- [ ] Chefes com padrões de ataque reais (hoje: ciclo simples de 3 golpes) —
      ataques telegrafados, fases de luta
- [ ] Conferir todos os AttackKind em combate E visual: melee, ranged, aoe, buff,
      dot, stun, shield, explodeOnDeath
- [ ] Inimigos de elite: diferenciação visual + loot melhor
- [ ] Mais inimigos por bioma (pools já existem em `data/biomes.ts`; meta: 15+
      comuns ativos no conteúdo)
- [ ] Variação de paleta/parallax por bioma nas fases procedurais
- [ ] Balanceamento: tempo de kill por fase, curva de drop de baús, dificuldade
      dos chefes

### ⬜ Etapa 5 — Progressão e meta

- [ ] Tela de level up: gastar pontos de atributo (o core tem `spendStatPoint`;
      falta a interface)
- [ ] Painel de upgrades comprados com ouro (o core tem `buyUpgrade`; falta a tela):
      dano, vida, velocidade, ouro encontrado…
- [ ] Prestígio: renascer com tokens e bônus permanentes (o core tem stub
      `doPrestige`; falta UI e balanceamento)
- [ ] Modo compacto "taskbar": toggle + layout para janela estreita
      (CSS `body.compact` existe parcialmente)
- [ ] PWA: manifest + service worker (instalável, cache offline)
- [ ] Decidir se entra progressão de desbloqueio de habilidades nesta etapa

### ⬜ Etapa 6 — Polimento

- [ ] Frames de impacto sincronizados (pausa/flash no hit casado com o evento de dano)
- [ ] Mais partículas e VFX por tipo de ataque
- [ ] Sons: player ligado ao `audioManifest` + mute nas configurações
      (`settings.muted` existe, implementação não)
- [ ] Sprites reais no lugar dos placeholders, via manifesto (spritesheet/atlas)
- [ ] Balanceamento global com telemetria de jogo
- [ ] Mobile/touch e performance com a aba em segundo plano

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
- Build não aceita top-level await → boot inteiro dentro de `async function boot()`.
- Phaser não passa data para a primeira cena → core compartilhado via `gameRef.ts`.

## 5. Comandos e estado atual

- `npm run dev` — servidor de desenvolvimento
- `npm test` — vitest (**68 testes** passando)
- `npm run build` — build estático em `dist/`
- Saves no localStorage: `th_save`, backups `th_save_b1..b3`, órfão `th_save_corrupt`

## 6. Como atualizar este arquivo

Ao fechar uma etapa: marque os checkboxes dela como `[x]`, mova o que houver de
novo (bugs, decisões) para as seções próprias e atualize a linha de "Última
atualização" no topo.