import { describe, it, expect, vi } from 'vitest';
vi.mock('../ui/audio', () => ({ tone: () => {}, noise: () => {} }));
import { ChestPile } from '../ui/chestPile';
import type { ChestInstance } from '../core/types';

// Pilha cheia em "tela cheia": abrir 2 baús do meio não pode fazer os baús
// longe deles pularem (antes, acordar a pilha inteira fazia todos quicarem).
function run(seed: number) {
  let s = seed; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pile = new ChestPile({ dust: () => {} } as never);
  pile.setBins({ x0: 90, x1: 390, top: 170, floor: 262, W: 480, ceiling: 24 });
  const chests: ChestInstance[] = Array.from({ length: 300 }, (_, i) => ({ id: `c${i}`, kind: 'common' }) as ChestInstance);
  for (let t = 0; t < 1500; t++) {
    pile.sync(chests); pile.step(1 / 60);
  }
  const bodies = () => [...(pile as unknown as { bodies: Map<string, Matter.Body> }).bodies.values()] as (Matter.Body & { chestId: string })[];
  const sleeping0 = bodies().filter((b) => b.isSleeping).length;
  const sorted = bodies().sort((a, b) => a.position.y - b.position.y);
  const picks = sorted.slice(Math.floor(sorted.length * 0.6), Math.floor(sorted.length * 0.6) + 2);
  const far = bodies().filter((b) => picks.every((p) => Math.hypot(b.position.x - p.position.x, b.position.y - p.position.y) > 70));
  const ref = new Map(far.map((b) => [b.chestId, { ...b.position }]));
  const shown = new Set(bodies().map((b) => b.chestId));
  const keep = chests.filter((c) => shown.has(c.id) && !picks.some((p) => p.chestId === c.id));
  let maxUp = 0;
  for (let t = 0; t < 120; t++) {
    pile.sync(keep, shown.size);
    pile.step(1 / 60);
    for (const b of far) maxUp = Math.max(maxUp, -b.velocity.y);
  }
  const moved = far.filter((b) => Math.hypot(b.position.x - ref.get(b.chestId)!.x, b.position.y - ref.get(b.chestId)!.y) > 3).length;
  return { total: shown.size, sleeping0, far: far.length, moved, maxUp: +maxUp.toFixed(2) };
}

describe('pilha de baús', () => {
  it('abrir baús no meio não faz a pilha inteira pular', () => {
    for (const seed of [7, 42, 1234]) {
      const r = run(seed);
      expect(r.sleeping0).toBe(r.total); // a pilha assenta e dorme
      expect(r.maxUp).toBeLessThan(2); // ninguém longe pula (passo variável dava ~35)
    }
  });
});

describe('agarrar baú (botão direito)', () => {
  it('o baú agarrado segue o mouse e solta', () => {
    const pile = new ChestPile({ dust: () => {} } as never);
    pile.setBins({ x0: 90, x1: 390, top: 170, floor: 262, W: 480, ceiling: 24 });
    const chests = [{ id: 'a', kind: 'common' }] as ChestInstance[];
    for (let t = 0; t < 300; t++) { pile.sync(chests); pile.step(1 / 60); }
    expect(pile.grab('a', 50, 60)).toBe(true);
    for (let t = 0; t < 60; t++) pile.step(1 / 60);
    const b = (pile as unknown as { bodies: Map<string, Matter.Body> }).bodies.get('a')!;
    expect(Math.hypot(b.position.x - 50, b.position.y - 60)).toBeLessThan(8);
    pile.release();
    expect(pile.holding).toBe(false);
  });
});
