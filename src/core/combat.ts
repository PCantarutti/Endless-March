// ─────────────────────────────────────────────────────────────────────────────
// Resolução de um golpe: esquiva → crítico → variância → mitigação por armadura.
// Função pura (recebe o rng), testável isoladamente.
// ─────────────────────────────────────────────────────────────────────────────

import type { Rng } from './rng';
import type { DamageKind } from './events';
import { damageVariance, mitigate } from './formulas';

export interface AttackInput {
  baseDamage: number;
  critChance: number;
  critMult: number;
  dodgeChance: number;
  armor: number;
}

export interface AttackResult {
  amount: number;
  kind: DamageKind;
}

export function resolveDamage(rng: Rng, input: AttackInput): AttackResult {
  // 1. esquiva
  if (rng.chance(input.dodgeChance)) {
    return { amount: 0, kind: 'dodge' };
  }
  // 2. crítico
  const isCrit = rng.chance(input.critChance);
  // 3. variância ±10%
  let dmg = damageVariance(input.baseDamage, rng.next());
  if (isCrit) dmg = Math.round(dmg * input.critMult);
  // 4. mitigação por armadura
  return { amount: mitigate(dmg, input.armor), kind: isCrit ? 'crit' : 'hit' };
}