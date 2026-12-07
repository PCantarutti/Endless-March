import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';

describe('Rng determinística', () => {
  it('mesma seed → mesma sequência', () => {
    const a = new Rng('seed-123');
    const b = new Rng('seed-123');
    for (let i = 0; i < 100; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('seeds diferentes → sequências diferentes', () => {
    const a = new Rng('seed-a');
    const b = new Rng('seed-b');
    let same = 0;
    for (let i = 0; i < 50; i++) {
      if (a.next() === b.next()) same++;
    }
    expect(same).toBeLessThan(5);
  });

  it('next() fica em [0,1)', () => {
    const rng = new Rng(42);
    for (let i = 0; i < 1000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int() respeita limites', () => {
    const rng = new Rng('limites');
    for (let i = 0; i < 500; i++) {
      const v = rng.int(3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('fork() é estável: mesmo salt → mesma sequência', () => {
    const base = new Rng('mundo');
    // gasta rolls aleatórios no rng base antes de criar o fork
    for (let i = 0; i < 37; i++) base.next();
    const f1 = base.fork('loot');
    const f2 = base.fork('loot');
    for (let i = 0; i < 50; i++) {
      expect(f1.next()).toBe(f2.next());
    }
  });

  it('forks com salts diferentes divergem', () => {
    const base = new Rng('mundo2');
    const f1 = base.fork('a');
    const f2 = base.fork('b');
    let diffs = 0;
    for (let i = 0; i < 20; i++) {
      if (f1.next() !== f2.next()) diffs++;
    }
    expect(diffs).toBeGreaterThan(15);
  });

  it('weighted() respeita pesos (distribuição aproximada)', () => {
    const rng = new Rng('pesos');
    const items = ['a', 'b'];
    const counts: Record<string, number> = { a: 0, b: 0 };
    for (let i = 0; i < 10_000; i++) {
      counts[rng.weighted(items, [9, 1])]++;
    }
    // 90% esperado; aceita 85–95%
    expect(counts.a / 10_000).toBeGreaterThan(0.85);
    expect(counts.a / 10_000).toBeLessThan(0.95);
  });

  it('snapshot/restore continua a sequência', () => {
    const rng = new Rng('snap');
    for (let i = 0; i < 20; i++) rng.next();
    const snap = rng.snapshot();
    const expected: number[] = [];
    for (let i = 0; i < 20; i++) expected.push(rng.next());

    const restored = Rng.restore('snap', snap);
    for (let i = 0; i < 20; i++) {
      expect(restored.next()).toBe(expected[i]);
    }
  });

  it('shuffle é determinístico e preserva elementos', () => {
    const arr = [1, 2, 3, 4, 5, 6, 7, 8];
    const s1 = new Rng('baralho').shuffle(arr);
    const s2 = new Rng('baralho').shuffle(arr);
    expect(s1).toEqual(s2);
    expect([...s1].sort()).toEqual([...arr].sort());
  });
});