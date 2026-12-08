// Laboratório de VFX (fase 900) + posicionamento estratégico dos ranged:
// nascem atrás da fila melee e engajam a distância (não esperam chegar perto).
import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import { VFX_LAB_STAGE, VFX_LAB_ROSTER } from '../core/vfxLab';
import { enemyById } from '../data/enemies';
import type { WorldEnemy } from '../core/types';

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
  it('enterDevLab troca a onda pelo roster fixo; exitDevLab volta à fase anterior', () => {
    const core = makeCore('lab');
    core.state.progress.stage = 12;
    expect(core.enterDevLab()).toBe(true);
    expect(core.state.progress.stage).toBe(VFX_LAB_STAGE);
    expect(core.world.totalWaves).toBe(1);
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

  it('fase 900 não polui o recorde do infinito', () => {
    const core = makeCore('lab-record');
    const best0 = core.state.progress.endlessBest;
    core.enterDevLab();
    core.updateEndlessRecord();
    expect(core.state.progress.endlessBest).toBe(best0);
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