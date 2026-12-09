// ─────────────────────────────────────────────────────────────────────────────
// Balanceamento do modo Roguelike. Totalmente separado do modo idle
// (balance.ts): mexer aqui nunca muda a campanha, e vice-versa.
// Plano completo em ROGUELIKE.md.
// ─────────────────────────────────────────────────────────────────────────────

export const ROGUE = {
  hearts: 3,
  /** derrota fora do chefe: segue pro próximo nó com esta fração da vida máxima */
  lowHpAfterLoss: 0.25,
  /** derrota no chefe: recomeça a luta com esta fração (1 = vida cheia) */
  bossRetryHp: 1,

  /** herói no nível 1 (sem atributos nem itens do idle) */
  hero: {
    maxHp: 180, damage: 20, armor: 4, critChance: 0.05, critMult: 2, dodge: 0.03,
    attackSpeed: 1 / 1.1, moveSpeed: 198,
  },
  /** cada nível ganho na run */
  perLevel: { maxHp: 0.08, damage: 0.1 },
  /** XP para o próximo nível: base * nível^exp */
  xp: { base: 30, exp: 1.35 },
  /** XP por abate (× fase de dificuldade do nó) */
  xpPerKill: { normal: 6, elite: 25, boss: 80 },

  /** energia das habilidades manuais */
  energy: { max: 6, start: 3, regen: 1, perBasicHit: 0.25 },
  /** Corrente: custo exatamente +1 dentro de `window` s sobe o multiplicador */
  chain: { window: 3, mult: [1, 1.5, 2, 3, 4] },
  /** cada nível de habilidade: +% do multiplicador e −% do cooldown */
  skillLevel: { mult: 0.2, cooldown: 0.06, max: 5 },
  maxSkills: 4,
  /** espaços de relíquia (cheio: a nova troca por uma antiga) */
  relicSlots: 5,
  /** reações de status */
  reaction: {
    /** Derreter: explosão = × dano do herói, raio em px */
    melt: 2.5, meltRadius: 90,
    /** Hemorragia: × dano de veneno e sangramento */
    hemorrhage: 2,
    /** Esmagar: × no crítico em atordoado */
    crush: 2,
    /** Colapso: × todo dano com 3+ efeitos diferentes */
    collapse: 1.3,
    /** Isqueiro do Duelista: queimadura do crítico (fração do golpe por tick) */
    critBurn: 0.15,
  },

  /** mapa do ato: camadas entre a largada e o chefe, nós por camada */
  map: { layers: 7, minNodes: 2, maxNodes: 3 },
  /** chance de cada tipo de nó nas camadas do meio (o resto é luta).
   *  A camada `shopLayer` tem sempre uma loja. */
  nodeOdds: { elite: 0.15, rest: 0.1, shop: 0.1, forge: 0.08, event: 0.13, sanctuary: 0.05 },
  shopLayer: 3,
  /** camada (0-based) → "fase" do idle usada para a força dos inimigos */
  difficulty: [1, 3, 5, 7, 9, 10, 12],
  /** atos: biomas sorteáveis por ato e quanto a força sobe a cada ato */
  actBiomes: [['forest', 'cave'], ['desert', 'ice'], ['volcano', 'swamp']],
  actStep: 9,
  /** chance de edição rara (Brilhante/Amaldiçoado/Espelhado) */
  editionChance: { skill: 0.06, shopSkill: 0.1, item: { fight: 0.03, elite: 0.08, boss: 0.12 } },
  /** elites ganham um modificador */
  eliteMods: {
    /** escudo: fração da vida */
    shield: 0.4,
    /** regenera: fração da vida por segundo */
    regen: 0.02,
    /** explode ao morrer: fração da vida máxima do herói, raio em px */
    explode: 0.2, explodeRadius: 120,
  },
  /** baús: lutas comuns às vezes; chance de trinca forçada no chefe (as 3 faixas da mesma raridade) */
  chests: { fightChance: 0.6, bossTrinca: 0.25 },
  /** chefe do ato: força da fase */
  bossDifficulty: 12,
  /** ondas por luta e inimigos por onda */
  waves: { normal: 2, elite: 2, perWave: 3 },
  /** descanso: cura esta fração da vida máxima (ou melhora uma habilidade) */
  restHeal: 0.5,
  /** vencer uma luta cura esta fração da vida máxima */
  healAfterWin: 0.2,
  /** força dos inimigos no roguelike por cima da curva do idle (× vida, × dano) */
  enemy: { normal: { hp: 1, dmg: 1 }, elite: { hp: 0.8, dmg: 0.8 }, boss: { hp: 0.35, dmg: 0.35 } },

  /** ouro da run (zera no fim): por abate, por vitória e juros sobre o guardado */
  gold: {
    kill: { normal: 1, elite: 6, boss: 0 },
    win: { fight: 6, elite: 12 },
    /** ao vencer uma luta: +1 a cada `interestPer` guardados, no máximo `interestMax` */
    interestPer: 5, interestMax: 5,
  },
  /** loja: preços e reroll (começa em rerollBase e sobe +1 a cada uso, por loja) */
  shop: {
    skill: 14, wildSkill: 26, gem: 12, upgrade: 10, potion: 8, potionHeal: 0.35, rerollBase: 2,
    /** relíquia por raridade; vender devolve metade */
    relic: { common: 15, rare: 22, legendary: 32 },
  },
  /** pesos de raridade das relíquias por origem */
  relicWeights: {
    elite: { common: 60, rare: 35, legendary: 5 },
    shop: { common: 55, rare: 35, legendary: 10 },
    sanctuary: { common: 0, rare: 65, legendary: 35 },
    start: { common: 100, rare: 0, legendary: 0 },
  },
  /** subir de nível: pular a escolha dá este ouro */
  levelSkipGold: 8,
  /** Santuário: preço de um coração em ouro */
  sanctuaryHeartPrice: 25,
  /** levar um golpe de pelo menos esta fração da vida máxima quebra a Corrente */
  chainBreakHit: 0.1,

  /** equipamento da run (some no fim): força por raridade, afixos, encaixes, drops */
  items: {
    /** × do valor base (o RARO é 1) */
    rarity: { common: 0.5, uncommon: 0.75, rare: 1, epic: 1.35, legendary: 1.75 },
    /** o atributo principal vale mais que um afixo */
    mainMult: 1.5,
    affixes: { common: 0, uncommon: 1, rare: 1, epic: 2, legendary: 3 },
    sockets: { common: 0, uncommon: 1, rare: 1, epic: 1, legendary: 2 },
    /** gemas: valor do substatus (× de um item raro) */
    gemMult: 0.8,
    /** cada melhoria da Forja: +% em todos os atributos do item (máx. plusMax) */
    plusMult: 0.25, plusMax: 3,
    bagSize: 10,
    /** chance de cair item ao vencer e pesos de raridade por origem */
    dropChance: { fight: 0.6, elite: 1 },
    gemChance: { fight: 0.2, elite: 0.6 },
    weights: {
      fight: { common: 50, uncommon: 32, rare: 15, epic: 3, legendary: 0 },
      elite: { common: 0, uncommon: 25, rare: 50, epic: 20, legendary: 5 },
      shop: { common: 0, uncommon: 40, rare: 45, epic: 15, legendary: 0 },
      boss: { common: 0, uncommon: 0, rare: 45, epic: 40, legendary: 15 },
    },
    /** vender um item ao vendedor rende esta fração do preço de loja */
    sellFrac: 0.4,
    /** preço na loja por raridade */
    price: { common: 8, uncommon: 12, rare: 18, epic: 26, legendary: 40 },
  },

  /** pó (moeda permanente do roguelike, separado do idle) ganho no fim da run */
  dust: { perFight: 2, perElite: 6, perBoss: 25, perLevel: 1, victory: 30, perEndlessAct: 20 },
} as const;
