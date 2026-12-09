// Textos curtos da abertura de baús.
import type { ChestItemInfo, StatKey } from '../core/types';

const STAT_SHORT: Partial<Record<StatKey | 'power', string>> = {
  damage: 'ATK', damagePct: 'ATK%', hp: 'VIDA', armor: 'DEF', critChance: 'CRIT', critMult: 'CRIT×',
  dodge: 'ESQ', attackSpeed: 'VEL.ATK', lifeSteal: 'ROUBO', goldFind: 'OURO', chestChance: 'BAÚ',
  luck: 'SORTE', moveSpeed: 'VEL', xpGain: 'XP', power: 'PODER',
};

/** "+12 ATK" verde / "-3 ATK" vermelho / "= ATK" cinza. */
export function deltaText(info: ChestItemInfo): [string, string] {
  const s = STAT_SHORT[info.stat] ?? info.stat.toUpperCase();
  const v = Number(info.delta.toFixed(1));
  if (v > 0) return [`+${v} ${s}`, '#5ee06a'];
  if (v < 0) return [`${v} ${s}`, '#ff5a5a'];
  return [`= ${s}`, '#9a93b8'];
}
