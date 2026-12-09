// ─────────────────────────────────────────────────────────────────────────────
// Conteúdo do Roguelike (MVP): habilidades manuais e relíquias.
// Valores de balanceamento gerais em config/rogue.ts.
// ─────────────────────────────────────────────────────────────────────────────

export type SkillTag = 'Físico' | 'Fogo' | 'Gelo' | 'Veneno' | 'Sangue' | 'Escudo' | 'Raio' | 'Crítico';

export interface SkillDef {
  id: string;
  name: string;
  tag: SkillTag;
  /** energia gasta (1..4); a Corrente sobe com custo exatamente +1 */
  cost: number;
  cooldown: number;
  /** damage: alvo mais próximo · aoe: todos perto · multi: os N mais próximos · heal: cura o herói */
  kind: 'damage' | 'aoe' | 'multi' | 'heal';
  /** multi: quantos alvos */
  targets?: number;
  /** crítico garantido */
  crit?: boolean;
  /** Curinga: custo "?" — vale o número que a Corrente precisa (rara, só na loja) */
  wild?: boolean;
  /** evolução: de qual habilidade vem e qual relíquia precisa (nível máximo + relíquia → baú de elite/chefe) */
  evolvedFrom?: string;
  evolveRelic?: string;
  /** mata na hora alvo abaixo desta fração da vida */
  executeBelow?: number;
  /** cura o herói ao usar (fração da vida máxima) */
  heal?: number;
  /** o próximo golpe depois desta habilidade é crítico garantido */
  nextCrit?: boolean;
  /** golpes em alvo congelado (lento + atordoado) estilhaçam em área */
  shatter?: boolean;
  /** × dano do herói (heal: fração da vida máxima) */
  mult: number;
  stun?: number;
  /** status no alvo: dano por tick = pct × dano do golpe */
  status?: { type: 'burn' | 'chill' | 'poison' | 'bleed'; pct: number; duration: number; tick: number };
  /** id de VFX que a BattleScene já conhece */
  vfx?: 'whirlwind' | 'power_strike';
  desc: string;
}

export const SKILLS: Record<string, SkillDef> = {
  block: {
    id: 'block', name: 'Bloqueio', tag: 'Escudo', cost: 1, cooldown: 5, kind: 'heal', mult: 0.08,
    desc: 'Recupera 8% da vida.',
  },
  ice_blade: {
    id: 'ice_blade', name: 'Lâmina de Gelo', tag: 'Gelo', cost: 1, cooldown: 3, kind: 'damage', mult: 1.2,
    status: { type: 'chill', pct: 40, duration: 3, tick: 99 }, desc: '1,2× dano e deixa o alvo lento.',
  },
  venom_stab: {
    id: 'venom_stab', name: 'Estocada Venenosa', tag: 'Veneno', cost: 1, cooldown: 3, kind: 'damage', mult: 1,
    status: { type: 'poison', pct: 0.25, duration: 5, tick: 1 }, desc: '1× dano + veneno por 5 s.',
  },
  power_strike: {
    id: 'power_strike', name: 'Golpe Poderoso', tag: 'Físico', cost: 2, cooldown: 4, kind: 'damage', mult: 2.2,
    vfx: 'power_strike', desc: '2,2× dano num alvo.',
  },
  flame_cut: {
    id: 'flame_cut', name: 'Corte Flamejante', tag: 'Fogo', cost: 2, cooldown: 4, kind: 'damage', mult: 1.6,
    status: { type: 'burn', pct: 0.2, duration: 3, tick: 0.5 }, vfx: 'power_strike', desc: '1,6× dano + queimadura.',
  },
  whirlwind: {
    id: 'whirlwind', name: 'Redemoinho', tag: 'Físico', cost: 3, cooldown: 6, kind: 'aoe', mult: 1.4,
    vfx: 'whirlwind', desc: '1,4× dano em todos por perto.',
  },
  blood_strike: {
    id: 'blood_strike', name: 'Golpe Sangrento', tag: 'Sangue', cost: 3, cooldown: 6, kind: 'damage', mult: 1.8,
    status: { type: 'bleed', pct: 0.3, duration: 3.2, tick: 0.8 }, desc: '1,8× dano + sangramento.',
  },
  shield_bash: {
    id: 'shield_bash', name: 'Escudada', tag: 'Escudo', cost: 2, cooldown: 5, kind: 'damage', mult: 1.3, stun: 1,
    vfx: 'power_strike', desc: '1,3× dano e atordoa 1 s.',
  },
  lightning: {
    id: 'lightning', name: 'Relâmpago', tag: 'Raio', cost: 3, cooldown: 6, kind: 'multi', targets: 3, mult: 1.3,
    vfx: 'whirlwind', desc: '1,3× dano em até 3 inimigos.',
  },
  precise_strike: {
    id: 'precise_strike', name: 'Golpe Preciso', tag: 'Crítico', cost: 2, cooldown: 5, kind: 'damage', mult: 1.2, crit: true,
    vfx: 'power_strike', desc: '1,2× dano, sempre crítico.',
  },
  wild_strike: {
    id: 'wild_strike', name: 'Golpe Curinga', tag: 'Físico', cost: 1, cooldown: 4, kind: 'damage', mult: 1.6, wild: true,
    vfx: 'power_strike', desc: 'Custo "?": vale o número que a Corrente pede. 1,6× dano.',
  },
  execute: {
    id: 'execute', name: 'Execução', tag: 'Físico', cost: 4, cooldown: 9, kind: 'damage', mult: 3.5, stun: 1.5,
    vfx: 'power_strike', desc: '3,5× dano e atordoa 1,5 s.',
  },
};

// ── Evoluções (nível máximo + relíquia certa → o próximo baú de elite/chefe evolui) ──
Object.assign(SKILLS, {
  fire_tornado: {
    id: 'fire_tornado', name: 'Tornado Ígneo', tag: 'Fogo', cost: 3, cooldown: 6, kind: 'aoe', mult: 2,
    status: { type: 'burn', pct: 0.3, duration: 4, tick: 0.5 }, vfx: 'whirlwind',
    evolvedFrom: 'whirlwind', evolveRelic: 'eternal_ember', desc: '2× dano em todos por perto e deixa o chão em chamas (queimadura forte).',
  },
  seismic_hammer: {
    id: 'seismic_hammer', name: 'Martelo Sísmico', tag: 'Físico', cost: 2, cooldown: 5, kind: 'aoe', mult: 1.8, stun: 1.2, nextCrit: true,
    vfx: 'whirlwind', evolvedFrom: 'power_strike', evolveRelic: 'giant_glove', desc: '1,8× dano em todos, atordoa e o próximo golpe é crítico garantido.',
  },
  reap: {
    id: 'reap', name: 'Ceifa', tag: 'Físico', cost: 4, cooldown: 8, kind: 'damage', mult: 3.5, executeBelow: 0.2, heal: 0.1,
    vfx: 'power_strike', evolvedFrom: 'execute', evolveRelic: 'blood_chalice', desc: '3,5× dano, executa abaixo de 20% da vida e cura 10%.',
  },
  absolute_zero: {
    id: 'absolute_zero', name: 'Zero Absoluto', tag: 'Gelo', cost: 1, cooldown: 3, kind: 'damage', mult: 1.4, stun: 1,
    status: { type: 'chill', pct: 80, duration: 3, tick: 99 }, shatter: true,
    evolvedFrom: 'ice_blade', evolveRelic: 'polar_heart', desc: 'Congela o alvo; golpes em congelado estilhaçam em área.',
  },
} satisfies Record<string, SkillDef>);

/** Evolução pronta pra uma habilidade (base → evoluída), se houver. */
export function evolutionOf(baseId: string): SkillDef | undefined {
  return Object.values(SKILLS).find((s) => s.evolvedFrom === baseId);
}

/** Classe Cavaleiro (única por enquanto): habilidades iniciais e afinidade. */
export const KNIGHT_START = ['block', 'power_strike'];
/** Afinidade do Cavaleiro: toda habilidade de Escudo também cura esta fração da vida. */
export const KNIGHT_SHIELD_HEAL = 0.03;

/** Quando uma relíquia de soma/multiplica vale. */
export type RelicWhen = 'always' | 'skill' | 'poisoned' | 'twoStatus' | 'chilled' | 'burning' | 'lowHp' | 'lastHeart' | 'boss';

/**
 * Relíquias (5 espaços, disparam da esquerda pra direita, como os jokers do
 * Balatro): 'soma' adiciona dano ao golpe, 'mult' multiplica o que já somou,
 * 'regra' muda uma regra ou dá atributo. A ordem importa: soma antes do
 * multiplicador rende mais.
 */
export interface RelicDef {
  id: string;
  name: string;
  desc: string;
  family: 'soma' | 'mult' | 'regra';
  rarity: 'common' | 'rare' | 'legendary';
  when?: RelicWhen;
  /** soma: dano adicionado (× tags diferentes na barra se perTag, × elites mortos se perElite) */
  add?: number;
  perTag?: boolean;
  perElite?: boolean;
  /** mult: fator; perFight soma isto ao fator a cada luta vencida na run */
  mult?: number;
  perFight?: number;
  /** +corações máximos (e −% de vida máxima) */
  hearts?: number;
  /** +espaços de habilidade */
  skillSlots?: number;
  /** golpes recebidos não quebram a Corrente */
  chainGuard?: boolean;
  /** contra chefes a Corrente começa em ×1,5 */
  chainBoss?: boolean;
  // regras e atributos
  hpPct?: number;
  atkSpeedPct?: number;
  crit?: number;
  lifeSteal?: number;
  energyMax?: number;
  energyRegenPct?: number;
  chainWindow?: number;
  chainRefund?: number;
  rule?: 'poisonIsBleed' | 'critBurn';
}

export const RELICS: Record<string, RelicDef> = {
  // + soma
  whetstone: { id: 'whetstone', rarity: 'common', name: 'Pedra de Amolar', family: 'soma', add: 6, when: 'always', desc: '+6 de dano em todo golpe.' },
  war_hammer: { id: 'war_hammer', rarity: 'common', name: 'Martelo de Guerra', family: 'soma', add: 18, when: 'skill', desc: '+18 de dano nas habilidades.' },
  venom_needle: { id: 'venom_needle', rarity: 'common', name: 'Agulha Envenenada', family: 'soma', add: 14, when: 'poisoned', desc: '+14 de dano em alvo envenenado.' },
  prism: { id: 'prism', rarity: 'rare', name: 'Prisma', family: 'soma', add: 5, perTag: true, when: 'always', desc: '+5 de dano por tag diferente na barra.' },
  // × multiplica
  executioner: { id: 'executioner', rarity: 'rare', name: 'Olho do Carrasco', family: 'mult', mult: 1.5, when: 'twoStatus', desc: '×1,5 de dano em alvo com 2+ efeitos.' },
  frost_gem: { id: 'frost_gem', rarity: 'common', name: 'Gema Gelada', family: 'mult', mult: 1.4, when: 'chilled', desc: '×1,4 de dano em alvo lento.' },
  cold_blood: { id: 'cold_blood', rarity: 'rare', name: 'Sangue Frio', family: 'mult', mult: 1.6, when: 'lowHp', desc: '×1,6 de dano em alvo abaixo de 30% da vida.' },
  last_breath: { id: 'last_breath', rarity: 'rare', name: 'Último Suspiro', family: 'mult', mult: 1.8, when: 'lastHeart', desc: '×1,8 de dano com 1 coração.' },
  // regras
  red_toxin: { id: 'red_toxin', rarity: 'rare', name: 'Toxina Rubra', family: 'regra', rule: 'poisonIsBleed', desc: 'Veneno também conta como Sangramento (Hemorragia só com veneno).' },
  duel_lighter: { id: 'duel_lighter', rarity: 'rare', name: 'Isqueiro do Duelista', family: 'regra', rule: 'critBurn', desc: 'Críticos põem Queimadura no alvo.' },
  broken_link: { id: 'broken_link', rarity: 'common', name: 'Elo Partido', family: 'regra', chainWindow: 5, desc: 'A Corrente aguenta 5 s entre golpes (em vez de 3).' },
  combo_crown: { id: 'combo_crown', rarity: 'rare', name: 'Coroa do Combo', family: 'regra', chainRefund: 3, desc: 'Completar a Corrente (×4) devolve 3 de energia.' },
  mana_crystal: { id: 'mana_crystal', rarity: 'common', name: 'Cristal de Mana', family: 'regra', energyMax: 1, energyRegenPct: 0.25, desc: '+1 de energia máxima e +25% de regeneração.' },
  fangs: { id: 'fangs', rarity: 'common', name: 'Presas', family: 'regra', lifeSteal: 8, desc: '8% do dano vira vida.' },
  mail: { id: 'mail', rarity: 'common', name: 'Cota de Malha', family: 'regra', hpPct: 0.25, desc: '+25% de vida máxima.' },
  gloves: { id: 'gloves', rarity: 'common', name: 'Luvas Ágeis', family: 'regra', atkSpeedPct: 0.15, desc: '+15% de velocidade de ataque.' },
  // crescem durante a run (premiam pegar cedo)
  hunter_trophy: { id: 'hunter_trophy', rarity: 'rare', name: 'Troféu do Caçador', family: 'soma', add: 4, perElite: true, when: 'always', desc: '+4 de dano por elite morto nesta run.' },
  hourglass: { id: 'hourglass', rarity: 'legendary', name: 'Ampulheta', family: 'mult', mult: 1, perFight: 0.05, when: 'always', desc: '×1 de dano, +0,05 a cada luta vencida nesta run.' },
  // corações e Corrente
  stone_heart: { id: 'stone_heart', rarity: 'legendary', name: 'Coração de Pedra', family: 'regra', hearts: 1, hpPct: -0.2, desc: '+1 coração máximo (e um a mais agora), −20% de vida máxima.' },
  focus_helm: { id: 'focus_helm', rarity: 'rare', name: 'Elmo do Foco', family: 'regra', chainGuard: true, desc: 'A Corrente não cai ao receber golpe.' },
  war_banner: { id: 'war_banner', rarity: 'rare', name: 'Estandarte', family: 'regra', chainBoss: true, desc: 'Contra chefes a Corrente começa em ×1,5.' },
  extra_sheath: { id: 'extra_sheath', rarity: 'legendary', name: 'Bainha Extra', family: 'regra', skillSlots: 1, desc: '+1 espaço de habilidade (tecla 5).' },
  // relíquias de evolução (cada uma tem efeito próprio e libera uma evolução)
  eternal_ember: { id: 'eternal_ember', rarity: 'rare', name: 'Brasa Eterna', family: 'mult', mult: 1.25, when: 'burning', desc: '×1,25 de dano em alvo queimando. Redemoinho no nível máximo + esta: evolui em Tornado Ígneo.' },
  giant_glove: { id: 'giant_glove', rarity: 'rare', name: 'Luva do Gigante', family: 'soma', add: 10, when: 'skill', desc: '+10 de dano nas habilidades. Golpe Poderoso no nível máximo + esta: evolui em Martelo Sísmico.' },
  blood_chalice: { id: 'blood_chalice', rarity: 'rare', name: 'Cálice de Sangue', family: 'regra', lifeSteal: 5, desc: '5% do dano vira vida. Execução no nível máximo + esta: evolui em Ceifa.' },
  polar_heart: { id: 'polar_heart', rarity: 'rare', name: 'Coração Polar', family: 'mult', mult: 1.25, when: 'chilled', desc: '×1,25 de dano em alvo lento. Lâmina de Gelo no nível máximo + esta: evolui em Zero Absoluto.' },
  hawk_eye: { id: 'hawk_eye', rarity: 'common', name: 'Olho de Falcão', family: 'regra', crit: 0.1, desc: '+10% de chance de crítico.' },
};

/** Reações de status (o motor das sinergias). Valores em config/rogue.ts. */
export const REACTIONS = {
  melt: { name: 'DERRETER', color: 0xff9a3d, desc: 'Queimadura + Lentidão: explode em área e consome os dois.' },
  hemorrhage: { name: 'HEMORRAGIA', color: 0xe43b44, desc: 'Veneno + Sangramento: o dano dos dois dobra.' },
  crush: { name: 'ESMAGAR', color: 0xffd23f, desc: 'Crítico em alvo atordoado: ×2.' },
  collapse: { name: 'COLAPSO', color: 0xb55dd8, desc: '3 efeitos diferentes: o alvo recebe +30% de todo dano.' },
} as const;

/** Eventos de texto (nó "?"): cada opção tem um efeito resolvido em session.ts. */
export interface EventOption { label: string; desc: string; effect: string; cost?: number; off?: boolean }
export interface EventDef { id: string; title: string; text: string; options: EventOption[] }

export const EVENTS: EventDef[] = [
  {
    id: 'potion', title: 'Poção estranha',
    text: 'Um frasco borbulha sozinho no meio da trilha. Cheira a ferro e a promessas.',
    options: [
      { label: 'Beber', desc: '50%: +20% de vida máxima. 50%: perde 30% da vida.', effect: 'potion' },
      { label: 'Seguir', desc: 'Nada acontece.', effect: 'none' },
    ],
  },
  {
    id: 'altar', title: 'Altar de sangue',
    text: 'Uma pedra coberta de runas pede algo que bate dentro do seu peito.',
    options: [
      { label: 'Oferecer um coração', desc: '−1 ❤. Escolha 1 de 3 amuletos.', effect: 'altar' },
      { label: 'Seguir', desc: 'Nada acontece.', effect: 'none' },
    ],
  },
  {
    id: 'merchant', title: 'Mercador ferido',
    text: 'Um mercador encostado numa rocha estende a mão. "Me ajuda e eu te pago."',
    options: [
      { label: 'Dar 10 de ouro', desc: 'Ganha uma gema à escolha (1 de 3).', effect: 'merchant', cost: 10 },
      { label: 'Seguir', desc: 'Nada acontece.', effect: 'none' },
    ],
  },
  {
    id: 'chest', title: 'Baú enferrujado',
    text: 'A fechadura está podre. Dá pra arrombar, mas a tampa range como armadilha.',
    options: [
      { label: 'Arrombar', desc: '60%: 25 de ouro. 40%: perde 20% da vida.', effect: 'chest' },
      { label: 'Seguir', desc: 'Nada acontece.', effect: 'none' },
    ],
  },
  {
    id: 'spring', title: 'Fonte clara',
    text: 'Água fria escorre de uma rocha. O silêncio aqui é quase um descanso.',
    options: [
      { label: 'Beber', desc: 'Recupera 40% da vida.', effect: 'spring' },
      { label: 'Encher o cantil', desc: '+12 de ouro (vende pra próxima caravana).', effect: 'canteen' },
    ],
  },
  {
    id: 'trainer', title: 'Velho mestre',
    text: '"Esse golpe está torto", diz um velho de espada cega. "Por um trocado eu conserto."',
    options: [
      { label: 'Pagar 15 de ouro', desc: 'Melhora uma habilidade à escolha.', effect: 'trainer', cost: 15 },
      { label: 'Seguir', desc: 'Nada acontece.', effect: 'none' },
    ],
  },
];
