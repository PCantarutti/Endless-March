import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { resolveDamage } from '../core/combat';

describe('resolveDamage (combate)', () => {
  it('sem crítico nem esquiva: dano dentro da variância ±10% e mitigação', () => {
    const rng = new Rng('dano-fixo');
    // força rolls: usa muitos ataques e confere faixa
    for (let i = 0; i < 200; i++) {
      const res = resolveDamage(rng, {
        baseDamage: 100, critChance: 0, critMult: 2, dodgeChance: 0, armor: 0,
      });
      expect(res.kind).toBe('hit');
      expect(res.amount).toBeGreaterThanOrEqual(90);
      expect(res.amount).toBeLessThanOrEqual(110);
    }
  });

  it('armadura 100 reduz dano pela metade', () => {
    const rng = new Rng('armadura');
    let sum = 0;
    const n = 2000;
    for (let i = 0; i < n; i++) {
      sum += resolveDamage(rng, {
        baseDamage: 100, critChance: 0, critMult: 2, dodgeChance: 0, armor: 100,
      }).amount;
    }
    const avg = sum / n;
    expect(avg).toBeGreaterThan(45);
    expect(avg).toBeLessThan(55);
  });

  it('esquiva 100% sempre devolve dodge com dano 0', () => {
    const rng = new Rng('esquiva-total');
    for (let i = 0; i < 100; i++) {
      const res = resolveDamage(rng, {
        baseDamage: 50, critChance: 0, critMult: 2, dodgeChance: 1, armor: 0,
      });
      expect(res.kind).toBe('dodge');
      expect(res.amount).toBe(0);
    }
  });

  it('crítico 100% sempre crítico com ~2x dano', () => {
    const rng = new Rng('crit-total');
    for (let i = 0; i < 100; i++) {
      const res = resolveDamage(rng, {
        baseDamage: 100, critChance: 1, critMult: 2, dodgeChance: 0, armor: 0,
      });
      expect(res.kind).toBe('crit');
      expect(res.amount).toBeGreaterThanOrEqual(180);
      expect(res.amount).toBeLessThanOrEqual(220);
    }
  });

  it('dano mínimo é 1 (armadura nunca zera tudo)', () => {
    const rng = new Rng('min-dano');
    for (let i = 0; i < 100; i++) {
      const res = resolveDamage(rng, {
        baseDamage: 5, critChance: 0, critMult: 2, dodgeChance: 0, armor: 10_000,
      });
      expect(res.amount).toBe(1);
    }
  });

  it('é determinística: mesma seed + mesmos inputs → mesma sequência', () => {
    const run = () => {
      const rng = new Rng('sim-combate');
      const out: number[] = [];
      for (let i = 0; i < 300; i++) {
        out.push(resolveDamage(rng, {
          baseDamage: 20, critChance: 0.2, critMult: 2, dodgeChance: 0.1, armor: 5,
        }).amount);
      }
      return out;
    };
    expect(run()).toEqual(run());
  });
});