import { describe, it, expect } from 'vitest';
import { RECIPES } from '../ui/audio';
import { SPECIAL_BASE } from '../data/specials';
import { projectileArt } from '../game/vfxArt';

describe('Som dos especiais', () => {
  it('todo especial tem som próprio e nenhum repete o de outro', () => {
    const ids = Object.keys(SPECIAL_BASE).map((k) => `sfx.sp.${k}`);
    for (const id of ids) expect(RECIPES[id]?.length, id).toBeGreaterThan(0);
    expect(new Set(ids.map((id) => JSON.stringify(RECIPES[id]))).size).toBe(ids.length);
  });

  it('todo tipo de ataque de longe tem som de disparo', () => {
    for (const a of ['melee', 'ranged', 'aoe', 'buff', 'poison', 'bleed', 'stun', 'shield', 'deathExplode', 'burn', 'chill']) {
      expect(RECIPES[`sfx.shot.${projectileArt(a).element}`], a).toBeDefined();
    }
  });
});
