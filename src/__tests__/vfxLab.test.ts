// Laboratório de VFX (fase 900) + posicionamento estratégico dos ranged:
// nascem atrás da fila melee e engajam a distância (não esperam chegar perto).
import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import { VFX_LAB_STAGE, VFX_LAB_ROSTER } from '../core/vfxLab';
import { enemyById } from '../data/enemies';
import type { WorldEnemy } from '../core/types';
import { VFX_ARTS, vfxFrames } from '../game/vfxArt';
import { PALETTE } from '../ui/pixelIcons';

function makeCore(seed: string): GameCore {
  return new GameCore(createNewGame(seed));
}

function fakeEnemy(over: Partial<WorldEnemy> & { typeId: string; x: number }): WorldEnemy {
  const defaults: Omit<WorldEnemy, 'typeId' | 'x'> = {
    uid: 99, hp: 50, maxHp: 50, damage: 5,
    attackTimer: 5, attackInterval: 1.8,
    ranged: false, isBoss: false, isElite: false,
    effects: [], specialTimer: 99,
  };
  return { ...defaults, ...over };
}

describe('Laboratório de VFX (fase 900)', () => {
  it('enterDevLab abre vazio; labSpawn/roster enfileiram; exitDevLab volta à fase anterior', () => {
    const core = makeCore('lab');
    core.state.progress.stage = 12;
    expect(core.enterDevLab()).toBe(true);
    expect(core.state.progress.stage).toBe(VFX_LAB_STAGE);
    expect(core.world.totalWaves).toBe(1);
    expect(core.world.spawnQueue).toEqual([]);
    core.labSpawnRoster();
    expect(core.world.spawnQueue.map((q) => q.typeId)).toEqual([...VFX_LAB_ROSTER]);
    expect(core.world.spawnQueue.every((q) => q.isElite)).toBe(true);
    const boss = core.world.spawnQueue.find((q) => q.typeId === 'boss_goblin_king');
    expect(boss?.isBoss).toBe(true);
    // o roster cobre os golpes com VFX próprio
    const kinds = new Set(VFX_LAB_ROSTER.map((id) => enemyById(id).attack));
    expect(kinds.has('ranged')).toBe(true);
    expect(kinds.has('aoe')).toBe(true);
    expect(kinds.has('deathExplode')).toBe(true);
    expect(kinds.has('shield')).toBe(true);
    expect(kinds.has('stun')).toBe(true);
    expect(core.exitDevLab()).toBe(true);
    expect(core.state.progress.stage).toBe(12);
  });

  it('lab: vida infinita segura o herói, ele não ataca, e o lab nunca termina', () => {
    const core = makeCore('lab-loop');
    core.enterDevLab();
    core.labSpawn('dark_acolyte');
    core.labSpawn('bandit');
    const x0 = core.world.heroX;
    const maxHp = core.state.hero.hp;
    let hits = 0;
    for (let i = 0; i < 600; i++) {
      hits += core.tick(0.1).filter((e) => e.type === 'damage.dealt' && e.target === 'hero' && e.kind !== 'heal').length;
    }
    expect(hits).toBeGreaterThan(5);
    expect(core.state.hero.hp).toBe(maxHp);
    expect(core.world.heroX).toBe(x0);
    expect(core.world.enemies.every((e) => e.hp === e.maxHp)).toBe(true);
    const gold = core.state.economy.gold, xp = core.state.hero.xp, kills = core.state.meta.totalKills;
    const evs = [...core.tick(0)];
    core.labKillAll();
    evs.push(...core.tick(0.1));
    expect(core.world.enemies).toHaveLength(0);
    // campo de treino não dá recompensa nenhuma
    expect(core.state.economy.gold).toBe(gold);
    expect(core.state.hero.xp).toBe(xp);
    expect(core.state.meta.totalKills).toBe(kills);
    expect(evs.some((e) => e.type === 'chest.dropped' || e.type === 'gold.gained' || e.type === 'xp.gained')).toBe(false);
    expect(core.state.progress.stage).toBe(VFX_LAB_STAGE);
  });

  it('fase 900 não polui o recorde do infinito', () => {
    const core = makeCore('lab-record');
    const best0 = core.state.progress.endlessBest;
    core.enterDevLab();
    core.updateEndlessRecord();
    expect(core.state.progress.endlessBest).toBe(best0);
  });
});

describe('Campo de treino: só nasce o que foi pedido', () => {
  it('chefão com Invocação não traz monstros extras', () => {
    const core = makeCore('lab-summon');
    core.enterDevLab();
    core.labSpawn('boss_lich');
    for (let i = 0; i < 1200; i++) core.tick(0.1);
    expect(core.world.enemies.map((e) => e.typeId)).toEqual(['boss_lich']);
    expect(core.world.spawnQueue).toHaveLength(0);
  });
});

describe('Golpes especiais novos', () => {
  it('chuva de gelo, meteoro, chuva ácida e relâmpago ferem e aplicam o efeito', () => {
    const want: Record<string, string> = { iceRain: 'chill', meteor: 'burn', acidRain: 'poison', lightning: 'stun' };
    for (const [kind, effect] of Object.entries(want)) {
      const core = makeCore(`sp-${kind}`);
      core.enterDevLab();
      core.labSpawn('boss_void_demon');
      for (let i = 0; i < 40 && core.world.enemies.length === 0; i++) core.tick(0.1);
      expect(core.labSpecial(kind as never)).toBe(true);
      const ev = core.tick(0.01);
      expect(ev.some((e) => e.type === 'boss.special'), kind).toBe(true);
      expect(ev.some((e) => e.type === 'damage.dealt' && e.target === 'hero'), kind).toBe(true);
      expect(core.heroEffects().some((s) => s.type === effect), kind).toBe(true);
    }
  });
});

describe('VFX pixel art 32x32', () => {
  it('todo quadro é 32x32, tem contorno e só usa chars da paleta', () => {
    const chars = new Set([...Object.keys(PALETTE), '.']);
    for (const art of VFX_ARTS) {
      for (const el of ['fire', 'ice', 'poison', 'blood', 'arcane', 'hit']) {
        const frames = vfxFrames(art, el);
        expect(frames.length, art).toBeGreaterThan(0);
        for (const rows of frames) {
          expect(rows.length, art).toBe(32);
          for (const row of rows) {
            expect(row.length, art).toBe(32);
            for (const ch of row) expect(chars.has(ch), `${art}: '${ch}'`).toBe(true);
          }
          expect(rows.join('').includes('k'), `${art} sem contorno`).toBe(true);
        }
      }
    }
  });
});

describe('Ranged: posição estratégica atrás dos melee', () => {
  it('no mesmo lote, o ranged nasce MAIS atrás que o melee', () => {
    const core = makeCore('ranged-spawn');
    core.world.phase = 'walking';
    core.world.spawnQueue = [{ typeId: 'bandit', isBoss: false, isElite: false }, { typeId: 'dark_acolyte', isBoss: false, isElite: false }];
    core.world.enemies = [];
    core.world.spawnTimer = 0;
    let guard = 0;
    while (core.world.enemies.length < 2 && guard++ < 200) core.tick(0.1);
    expect(core.world.enemies).toHaveLength(2);
    const melee = core.world.enemies.find((e) => e.typeId === 'bandit')!;
    const ranged = core.world.enemies.find((e) => e.typeId === 'dark_acolyte')!;
    // rangedSpawnBack (150) > enemySpacing (130) → sempre mais atrás
    expect(ranged.x - melee.x).toBeGreaterThan(0);
  });

  it('a luta engaja ranged a distância (alcance próprio), sem esperar chegarem ao corpo a corpo', () => {
    const core = makeCore('ranged-engage');
    core.world.spawnQueue = [];
    core.world.enemies = [fakeEnemy({ typeId: 'dark_acolyte', x: core.world.heroX + 150, ranged: true })];
    core.tick(0.1);
    expect(core.world.phase).toBe('fighting');
  });

  it('melee só engaja de perto (comportamento antigo intacto)', () => {
    const core = makeCore('melee-old');
    core.world.spawnQueue = [];
    core.world.enemies = [fakeEnemy({ typeId: 'bandit', x: core.world.heroX + 150 })];
    core.tick(0.1);
    expect(core.world.phase).toBe('walking');
  });
});