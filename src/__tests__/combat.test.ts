import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { resolveDamage } from '../core/combat';
import { GameCore, createNewGame } from '../core/GameCore';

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
describe('Efeitos no herói acabam', () => {
  it('queimadura vence e sai da lista (antes ficava até o fim da fase)', () => {
    const core = new GameCore(createNewGame('burn-ends'));
    core.enterDevLab();
    core.labSpawn('imp');
    let burned = false;
    for (let i = 0; i < 200 && !burned; i++) { core.tick(0.1); burned = core.heroEffects().some((s) => s.type === 'burn'); }
    expect(burned).toBe(true);
    core.labOpts.enemiesAttack = false; // ninguém reaplica
    for (let i = 0; i < 60; i++) core.tick(0.1);
    expect(core.heroEffects()).toHaveLength(0);
  });
});

describe('Herói morto não age', () => {
  it('no instante da morte não ataca, não se cura e fica em "renascendo"', () => {
    const core = new GameCore(createNewGame('morte'));
    for (let i = 0; i < 400 && core.world.phase !== 'fighting'; i++) core.tick(0.1);
    core.state.hero.hp = 1;
    (core as unknown as { stats: { lifeSteal: number } }).stats.lifeSteal = 50;
    let died = false;
    for (let i = 0; i < 300 && !died; i++) {
      const ev = core.tick(0.1);
      const at = ev.findIndex((e) => e.type === 'hero.died');
      if (at >= 0) {
        died = true;
        expect(ev.slice(at).some((e) => e.type === 'combat.started' && e.actor === 'hero')).toBe(false);
        expect(core.state.hero.hp).toBe(0);
        expect(core.world.phase).toBe('respawning');
      }
    }
    expect(died).toBe(true);
  });
});
