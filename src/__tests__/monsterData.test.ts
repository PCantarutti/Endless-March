import { describe, it, expect, afterEach } from 'vitest';
import { getStageDef } from '../core/stageGen';
import { MONSTER_DATA } from '../data/monsterData';
import { GameCore } from '../core/GameCore';

describe('Ajustes da tela de dev dos monstros', () => {
  afterEach(() => { MONSTER_DATA.elites = {}; MONSTER_DATA.waves = {}; MONSTER_DATA.summon = {}; MONSTER_DATA.specials = {}; MONSTER_DATA.specialMult = {}; });

  it('chefe escolhido: comum vira mini-chefe, chefão vem como chefão', () => {
    MONSTER_DATA.elites['forest:3'] = 'bandit';
    expect(getStageDef(3).waves.at(-1)!.enemies.at(-1)).toEqual({ typeId: 'bandit', elite: true });
    MONSTER_DATA.elites['forest:3'] = 'boss_lich';
    expect(getStageDef(3).waves.at(-1)!.enemies.at(-1)).toEqual({ typeId: 'boss_lich', isBoss: true });
    MONSTER_DATA.elites['forest:15'] = 'boss_lich';
    expect(getStageDef(15).waves.at(-1)!.enemies).toEqual([{ typeId: 'boss_lich', isBoss: true }]);
  });

  it('ondas à mão substituem as geradas (e ignoram monstro inexistente)', () => {
    MONSTER_DATA.waves['forest:2'] = [{ enemies: [{ typeId: 'slime_green' }, { typeId: 'nao_existe' }] }, { enemies: [{ typeId: 'boss_lich', isBoss: true }] }];
    const def = getStageDef(2);
    expect(def.waves).toEqual([{ enemies: [{ typeId: 'slime_green' }] }, { enemies: [{ typeId: 'boss_lich', isBoss: true }] }]);
  });

  it('invocação usa lista, quantidade e limite da tela', () => {
    const core = new GameCore();
    core.enterDevLab();
    core.labOpts.summons = true;
    core.labSpawn('boss_lich', 'boss');
    core.labSnap();
    const queued = (): string[] => core.world.spawnQueue.map((q) => q.typeId);
    // padrão: 2 do bioma
    core.labSpecial('summon');
    expect(queued()).toHaveLength(2);
    core.world.spawnQueue = [];
    MONSTER_DATA.summon.boss_lich = { ids: ['skeleton'], count: 3, max: 5 };
    core.labSpecial('summon');
    expect(queued()).toEqual(['skeleton', 'skeleton', 'skeleton']);
    core.labSpecial('summon'); // 3 vivos/na fila < 5: invoca de novo
    expect(queued()).toHaveLength(6);
    core.labSpecial('summon'); // 6 >= 5: não invoca
    expect(queued()).toHaveLength(6);
  });

  it('especial usa valores da aba Especiais e o multiplicador do monstro', () => {
    const core = new GameCore();
    core.enterDevLab();
    core.labOpts.infiniteHp = false;
    core.labSpawn('boss_lich', 'boss');
    core.labSnap();
    const boss = core.world.enemies[0];
    core.getStats().dodge = 0; // golpe sempre acerta
    const hit = (): number => { const hp = (core.state.hero.hp = 1e6); core.labSpecial('slam'); const d = hp - core.state.hero.hp; core.state.hero.hp = hp; return d; };
    const base = hit();
    expect(base).toBeGreaterThan(0);
    MONSTER_DATA.specials.slam = { hit: 5 }; // dobro do padrão 2.5
    expect(hit()).toBeGreaterThan(base * 1.6);
    MONSTER_DATA.specials = {};
    MONSTER_DATA.specialMult.boss_lich = { slam: 0 };
    expect(hit()).toBeLessThanOrEqual(1); // dano mínimo
    expect(boss.typeId).toBe('boss_lich');
  });
});
