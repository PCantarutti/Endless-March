// ─────────────────────────────────────────────────────────────────────────────
// Constantes globais de balanceamento.
// As FÓRMULAS (como os números derivam) ficam em src/core/formulas.ts.
// Aqui ficam só os "botões" que dá pra girar pra balancear o jogo.
// ─────────────────────────────────────────────────────────────────────────────

export const BALANCE = {
  /** Chance de cada inimigo morto dropar um baú comum. */
  chestDropChance: 0.03,

  /** Velocidades de jogo disponíveis (multiplicadores de dt). */
  speeds: [1, 2, 4] as const,

  /** Herói */
  hero: {
    baseHp: 100,
    baseDamage: 8,
    baseArmor: 0,
    baseCritChance: 0.05,
    baseCritMult: 2.0,
    baseDodge: 0.02,
    /** Intervalo base entre ataques, em segundos. */
    baseAttackInterval: 1.1,
    /** Pixels por segundo que o herói anda (velocidade base; +agilidade melhora).
     *  198 = o antigo +100% (70 × 2^1,5): a base antiga era lenta demais. */
    moveSpeed: 198,
    /** Velocidade em que a animação de andar foi desenhada (passos 1x). */
    walkAnimSpeed: 70,
    /** Curva do bônus de velocidade: (1 + bônus%)^curva. 1,5 → +100% = 2,8x, +300% = 8x
     *  (linear deixava +300% lento demais na tela). */
    moveSpeedCurve: 1.5,
    /** agilidade: +velocidade de ataque por ponto, multiplicada DEPOIS do teto de 60%
     *  (o upgrade Golpes Rápidos sozinho já chega no teto; assim a agilidade vale) */
    agiAttackSpeed: 0.002,
    /** Teto do bônus somado de velocidade de movimento (agilidade + upgrade + itens), em %. */
    moveSpeedMaxPct: 300,
    /** Distância em px em que o herói para pra lutar. */
    attackRange: 26,
    /** Alcançe dos inimigos à distância. */
    enemyRangedRange: 170,
    /** Regen fora de combate: fração do HP máximo por segundo. */
    outOfCombatRegen: 0.08,
    /** Segundos sem levar dano até a regen voltar. */
    regenDelay: 2.5,
    /** Pausa entre ondas, em segundos. */
    wavePause: 1.2,
    /** Pausa ao completar uma fase, em segundos. */
    stagePause: 2.0,
    /** Pausa ao renascer após morrer, em segundos. */
    respawnPause: 1.5,
    /** Pausa ao dropar um baú, em segundos. */
    chestPause: 1.2,
    /** Distância que o herói percorre por fase (px). */
    stageWalkDistance: 1400,
    /** Distância entre spawns de inimigos (px). */
    enemySpacing: 130,
    /** Extra de distância ATRÁS dos melee onde os ranged nascem e esperam
     *  (estratégia: fila de frente = melee, atiradores no fundo). */
    rangedSpawnBack: 150,
    /** Distância à frente do herói onde o próximo inimigo aparece (px).
     *  Fora da tela: a câmera deixa o herói em 35% de 960px → borda direita a
     *  ~624px; +margem p/ meia largura do maior sprite (chefe ~56px). */
    spawnAhead: 700,
  },

  /** XP e ouro */
  xp: {
    /** XP para o próximo nível: base × growth^(nível-1) + perLevel × nível.
     *  A parcela linear pesa no começo (antes o herói chegava ao nível 5 ainda na
     *  1ª fase) e some no fim (o exponencial domina perto do nível 100). */
    base: 25,
    growth: 1.206,
    perLevel: 80,
    /** começo mais lento: o custo é multiplicado por 1 + earlyMult até o nível
     *  earlyPlateau e depois cai em linha reta até ×1 no earlyUntil. Meta medida
     *  em simulação: nível 50 em ~24h e nível 100 em ~120h de jogo contínuo. */
    earlyMult: 120,
    earlyPlateau: 50,
    earlyUntil: 70,
    /** nível máximo do herói */
    maxLevel: 100,
    /** pontos de atributo: 4 por nível até o 84 e 3 depois → 83×4 + 16×3 = 380,
     *  exatamente os 4 atributos de 5 a 100 no nível 100 (nada sobra) */
    pointsPerLevel: 4,
    pointsPerLevelLate: 3,
    lateFromLevel: 85,
    /** teto de cada atributo */
    maxAttribute: 100,
  },

  /** Escalonamento por fase (15 fases por bioma). */
  procedural: {
    /** HP do inimigo = base * hpGrowth^(fase-1). */
    hpGrowth: 1.07,
    /** a partir do mapa 5 a vida quase não cresce mais: o herói no máximo
     *  (5.900 de dano, sem crítico) mata um comum do mapa 8 em ~6 golpes. A dificuldade do fim
     *  vem do dano dos inimigos, não de esponjas de vida. */
    hpLateFrom: 61,
    hpGrowthLate: 1.0161,
    /** Dano do inimigo = base * dmgGrowth^(fase-1). */
    dmgGrowth: 1.04,
    /** a partir da fase do hpLateFrom o dano cresce mais rápido: a dificuldade do fim
     *  é sobreviver (golpes fortes), não matar esponjas de vida */
    dmgGrowthLate: 1.101,
  },

  /** Estrutura das fases */
  stages: {
    /** ondas = baseWaves + ceil(faseNoBioma / 2) + volta do ciclo (até maxWaves) */
    baseWaves: 2,
    maxWaves: 12,
    /** inimigos por onda = 2 + faseNoBioma/4 + volta (até maxPerWave) */
    maxPerWave: 6,
    /** multiplicadores do chefão (fase 15) e do mini-chefe (fim das outras) */
    boss: { hp: 4.5, dmg: 2 },
    elite: { hp: 4, dmg: 1.5 },
    /** segundos que o lacaio invocado fica parado no círculo antes de andar/atacar
     *  (= duração do círculo 'rune' na BattleScene: 3 quadros × 4 voltas a 8 fps) */
    summonHold: 1.5,
    /** px entre as costas de quem invoca e o 1º lacaio */
    summonGap: 16,
    /** segundos entre ataques especiais do chefão */
    specialEvery: 7,
  },

  /** Ouro */
  gold: {
    /** Ouro por kill = (base + porFase * fase) * mult * variação.
     *  Meta: ~5 mil acumulados na fase 1-5 e ~1 milhão perto do bioma 5 (fase 61). */
    base: 10,
    perStage: 0.05,
    mult: 4,
    variance: 0.3,
    /** Chance de dropar baú comum. */
    chestDropChance: 0.03,
  },

  /** Prestígio (Etapa 5): renascer com tokens = bônus permanente. */
  prestige: {
    /** fase mínima para o 1º token (o resto está em loot.ts: tokens = fase/10) */
    minStage: 30,
    /** % de bônus permanente por token (dano, vida, ouro e XP) */
    perTokenPct: 5,
  },

  /** Save / offline (usado a partir da Etapa 3). */
  save: {
    autosaveMs: 10_000,
    offlineCapHours: 12,
    backups: 3,
  },
} as const;