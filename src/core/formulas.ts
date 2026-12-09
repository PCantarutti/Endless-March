// ─────────────────────────────────────────────────────────────────────────────
// ★ TODAS as fórmulas de balanceamento do jogo, num lugar só.
// Cada fórmula tem comentário explicando a intenção. Os "botões" numéricos
// ficam em src/config/balance.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { BALANCE } from '../config/balance';
import type { HeroStats, ItemInstance, ResistKind, Slot, StatKey } from './types';
import { setBonuses } from '../data/sets';

/** resistência máxima: nunca imune */
export const RES_CAP = 0.75;
export const RES_STAT: Record<ResistKind, StatKey> = {
  poison: 'poisonRes', burn: 'burnRes', chill: 'chillRes', bleed: 'bleedRes', stun: 'stunRes',
};

/** XP necessário para sair do nível `level` pro seguinte. Crescimento exponencial suave. */
/** Pontos de atributo ganhos ao chegar em `level` (ver BALANCE.xp). */
export function pointsForLevel(level: number): number {
  const x = BALANCE.xp;
  return level >= x.lateFromLevel ? x.pointsPerLevelLate : x.pointsPerLevel;
}

/** Pontos livres nunca passam do que ainda cabe nos atributos (saves antigos). */
export function clampStatPoints(points: number, attributes: Record<string, number>): number {
  const room = Object.values(attributes).reduce((a, v) => a + Math.max(0, BALANCE.xp.maxAttribute - v), 0);
  return Math.max(0, Math.min(points, room));
}

export function xpToNext(level: number): number {
  const x = BALANCE.xp;
  const fade = level <= x.earlyPlateau ? 1 : Math.max(0, (x.earlyUntil - level) / (x.earlyUntil - x.earlyPlateau));
  const early = 1 + x.earlyMult * fade;
  return Math.round((x.base * Math.pow(x.growth, level - 1) + x.perLevel * level) * early);
}

/** Ouro dropped por um inimigo da fase `stage`, com variação. */
export function goldForKill(stage: number, variance: number, goldFind: number): number {
  const base = (BALANCE.gold.base + BALANCE.gold.perStage * stage) * BALANCE.gold.mult;
  const varied = base * (1 - BALANCE.gold.variance + variance * BALANCE.gold.variance * 2);
  return Math.max(1, Math.round(varied * (1 + goldFind / 100)));
}

/** HP do herói: base + 12 por ponto de vitalidade + upgrades. */
export function heroMaxHp(vitalidade: number): number {
  return Math.round(BALANCE.hero.baseHp + vitalidade * 12);
}

/** Dano do herói: base + 2 por força (upgrades multiplicam o total, ver computeHeroStats). */
export function heroDamage(forca: number): number {
  return Math.round(BALANCE.hero.baseDamage + forca * 2);
}

/** Upgrades de dano/vida: +X% do TOTAL (atributos + itens) por nível, para o
 *  ouro continuar valendo no fim do jogo (bônus fixo virava 1% e travava nos chefões). */
export const UPGRADE_PCT = { damage: 5, hp: 5 };

/**
 * Mitigação por armadura: redução = armor / (armor + 100).
 * Curva suave — nunca chega a 100% de redução, então sempre dá pra furar.
 */
export function armorMitigation(armor: number): number {
  return armor / (armor + 100);
}

/** Dano final depois da mitigação (mínimo 1). */
export function mitigate(damage: number, armor: number): number {
  return Math.max(1, Math.round(damage * (1 - armorMitigation(armor))));
}

/** Variância de dano: ±10% em volta do valor base. */
export function damageVariance(base: number, roll: number): number {
  return Math.max(1, Math.round(base * (0.9 + roll * 0.2)));
}

/** Chance de crítico do herói com sorte: sorte dá +0.1% por ponto. */
export function heroCritChance(baseCrit: number, sorte: number): number {
  return Math.min(0.75, baseCrit + sorte * 0.001);
}

/**
 * HP de inimigo em fase procedural: base * hpGrowth^(fase-1).
 * Exponencial suave — curva clássica de idle game.
 */
export function proceduralEnemyHp(baseHp: number, stage: number): number {
  const p = BALANCE.procedural;
  const early = Math.min(stage, p.hpLateFrom) - 1;
  const late = Math.max(0, stage - p.hpLateFrom);
  return Math.round(baseHp * Math.pow(p.hpGrowth, early) * Math.pow(p.hpGrowthLate, late));
}

/** Dano de inimigo em fase procedural: base * dmgGrowth^(fase-1). */
export function proceduralEnemyDamage(baseDmg: number, stage: number): number {
  const p = BALANCE.procedural;
  const early = Math.min(stage, p.hpLateFrom) - 1;
  const late = Math.max(0, stage - p.hpLateFrom);
  return Math.round(baseDmg * Math.pow(p.dmgGrowth, early) * Math.pow(p.dmgGrowthLate, late));
}

/** Multiplicador de HP/dano: chefão do bioma ou mini-chefe do fim de fase. */
export function bossMultiplier(isBoss: boolean, isElite: boolean): { hp: number; dmg: number } {
  if (isBoss) return BALANCE.stages.boss;
  if (isElite) return BALANCE.stages.elite;
  return { hp: 1, dmg: 1 };
}

/** Velocidade de ataque do herói em ataques/s: base + bônus de itens/upgrades. */
export function heroAttackSpeed(baseInterval: number, bonusPercent: number): number {
  return 1 / (baseInterval * (1 - Math.min(0.6, bonusPercent / 100)));
}

/**
 * Poder de um item pra comparação/auto-equip: soma ponderada dos atributos.
 * Cada stat tem um peso; afixos contam 80%.
 */
export function itemScore(statValues: { stat: string; value: number }[]): number {
  const weights: Record<string, number> = {
    damage: 4, damagePct: 15, hp: 0.5, armor: 1, critChance: 6, critMult: 4, dodge: 5,
    attackSpeed: 5, lifeSteal: 5, goldFind: 1.5, chestChance: 4, luck: 2,
    moveSpeed: 1, xpGain: 1,
    poisonRes: 1.5, burnRes: 1.5, chillRes: 1.5, bleedRes: 1.5, stunRes: 1.5,
  };
  let score = 0;
  for (const { stat, value } of statValues) {
    score += (weights[stat] ?? 1) * value;
  }
  return Math.round(score * 10) / 10;
}

/**
 * Soma os bônus de todos os itens equipados (atributo principal + afixos).
 * Unidades: critChance/dodge/critMult em percentual (divididos por 100 ao
 * aplicar); attackSpeed/moveSpeed/lifeSteal/goldFind/chestChance em %;
 * hp/damage/armor/luck em valor absoluto.
 */
export function equipmentBonus(equipment: Record<Slot, ItemInstance | null>): Partial<Record<StatKey, number>> {
  const sum: Partial<Record<StatKey, number>> = {};
  const add = (stat: StatKey, value: number) => {
    sum[stat] = (sum[stat] ?? 0) + value;
  };
  for (const item of Object.values(equipment)) {
    if (!item) continue;
    add(item.mainStat.stat, item.mainStat.value);
    for (const a of item.affixes) add(a.stat, a.value);
  }
  // bônus de conjunto: 2/4/6 peças do mesmo set
  for (const b of setBonuses(Object.values(equipment))) add(b.stat, b.value);
  return sum;
}

/**
 * Stats derivados do herói: base + atributos + upgrades + equipamento.
 * `prestigeTokens` dá o bônus permanente do prestígio: +perTokenPct% de dano,
 * vida e XP por token (e o mesmo em ouro encontrado), aplicado por cima de tudo.
 */
export function computeHeroStats(
  attributes: { forca: number; agilidade: number; vitalidade: number; sorte: number },
  level: number,
  upgrades: Record<string, number>,
  bonus: Partial<Record<StatKey, number>> = {},
  prestigeTokens = 0,
): HeroStats {
  const h = BALANCE.hero;
  const b = bonus;
  const pMult = 1 + (BALANCE.prestige.perTokenPct * prestigeTokens) / 100;
  return {
    maxHp: Math.round((heroMaxHp(attributes.vitalidade) + (b.hp ?? 0)) * pMult * (1 + (UPGRADE_PCT.hp * (upgrades.hp ?? 0)) / 100)),
    damage: Math.round((heroDamage(attributes.forca) + (b.damage ?? 0)) * pMult * (1 + (UPGRADE_PCT.damage * (upgrades.damage ?? 0)) / 100)
      * (1 + (b.damagePct ?? 0) / 100)),
    armor: Math.round(attributes.vitalidade + (b.armor ?? 0)),
    critChance: Math.min(0.75, heroCritChance(h.baseCritChance, attributes.sorte) + (b.critChance ?? 0) / 100),
    critMult: h.baseCritMult + (b.critMult ?? 0) / 100,
    dodge: Math.min(0.4, h.baseDodge + attributes.agilidade * 0.002 + (b.dodge ?? 0) / 100),
    attackSpeed: heroAttackSpeed(h.baseAttackInterval, (upgrades.attackSpeed ?? 0) * 2 + (b.attackSpeed ?? 0))
      * (1 + attributes.agilidade * h.agiAttackSpeed),
    lifeSteal: b.lifeSteal ?? 0,
    goldFind: (upgrades.goldFind ?? 0) * 5 + (b.goldFind ?? 0) + BALANCE.prestige.perTokenPct * prestigeTokens,
    chestChance: (b.chestChance ?? 0) + (upgrades.chestChance ?? 0) * 0.25,
    luck: attributes.sorte + (b.luck ?? 0),
    moveSpeed: h.moveSpeed * Math.pow(1 + Math.min(h.moveSpeedMaxPct,
      attributes.agilidade + (upgrades.speed ?? 0) * 2 + (b.moveSpeed ?? 0)) / 100, h.moveSpeedCurve),
    xpGain: 1 + (b.xpGain ?? 0) / 100 + (BALANCE.prestige.perTokenPct * prestigeTokens) / 100,
    res: Object.fromEntries((Object.keys(RES_STAT) as ResistKind[]).map((k) =>
      [k, Math.min(RES_CAP, (b[RES_STAT[k]] ?? 0) / 100)])) as Record<ResistKind, number>,
  };
}