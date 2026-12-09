import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RECIPES, SFX_CHANNEL, randomVariation, PITCH_VAR, PITCH_VOL } from '../ui/audio';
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

  it('toda arma de monstro com lâmina tem som próprio', async () => {
    const { ENEMIES } = await import('../data/enemies');
    for (const e of Object.values(ENEMIES)) if (e.weapon && e.weapon !== 'blunt') expect(RECIPES[`sfx.${e.weapon}`], e.id).toBeDefined();
  });

  it('variação de tom por toque fica dentro de ±PITCH_VAR e varia entre toques', () => {
    const seq = [0, 1, 0.5, 0.25];
    let i = 0;
    const rnd = (): number => seq[i++ % seq.length];
    const a = randomVariation(rnd), b = randomVariation(rnd);
    expect(a.pitch).toBeCloseTo(1 - PITCH_VAR); expect(a.vol).toBeCloseTo(1 + PITCH_VOL);
    expect(b.pitch).toBeCloseTo(1); expect(b.vol).toBeCloseTo(1 - PITCH_VOL / 2);
  });

  // REGRA DO PROJETO (CLAUDE.md): todo som de combate tem pitch randomization.
  it('regra: só os avisos musicais ficam sem variação (fora do canal combate)', () => {
    expect(Object.keys(SFX_CHANNEL).sort()).toEqual(['sfx.chest', 'sfx.levelup']);
  });

  it('regra: o jogo de combate não toca som por fora do playSfx (tone/noise/arp/hum/tick não variam)', () => {
    const dirs = ['src/game', 'src/game/scenes', 'src/game/views', 'src/core'];
    for (const d of dirs) {
      for (const f of readdirSync(d).filter((x) => x.endsWith('.ts'))) {
        const src = readFileSync(join(d, f), 'utf8');
        const imp = src.match(/import\s*\{([^}]*)\}\s*from\s*'[./]*ui\/audio'/);
        const names = imp ? imp[1].split(',').map((x) => x.trim()) : [];
        expect(names.filter((n) => ['tone', 'noise', 'arp', 'hum', 'tick'].includes(n)), `${d}/${f}`).toEqual([]);
      }
    }
  });

  it('esquiva e todo status têm som', () => {
    for (const id of ['sfx.dodge', ...['poison', 'bleed', 'burn', 'chill', 'stun', 'shield'].map((k) => `sfx.st.${k}`)]) {
      expect(RECIPES[id]?.length, id).toBeGreaterThan(0);
    }
  });
});
