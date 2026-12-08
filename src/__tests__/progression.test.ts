// ─────────────────────────────────────────────────────────────────────────────
// Etapa 5: upgrades comprados com ouro, prestígio (tokens + bônus permanente)
// e a migração v2→v3 do save.
// ─────────────────────────────────────────────────────────────────────────────

import type { CoreEvent } from '../core/events';
import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import { computeHeroStats, pointsForLevel } from '../core/formulas';
import { UPGRADE_BY_ID, upgradeCost } from '../config/upgrades';
import { BALANCE } from '../config/balance';
import { migrateSave } from '../save/migrate';
import { SaveManager } from '../save/save';

function fresh(seed = 'prog'): GameCore {
  return new GameCore(createNewGame(seed));
}

describe('Upgrades (comprar com ouro)', () => {
  it('compra desconta o ouro, sobe o nível e aumenta o dano', () => {
    const core = fresh('upg-dano');
    core.state.economy.gold = 10_000_000;
    const before = core.getStats().damage;
    expect(core.buyUpgrade('damage')).toBe(true);
    expect(core.upgradeLevel('damage')).toBe(1);
    expect(core.getStats().damage).toBe(Math.round(before * 1.05)); // +5% do total por nível (formulas.ts)
    expect(core.state.economy.gold).toBe(10_000_000 - upgradeCost(UPGRADE_BY_ID.damage, 0));
  });

  it('sem ouro não compra (nada muda)', () => {
    const core = fresh('upg-pobre');
    core.state.economy.gold = 10;
    expect(core.buyUpgrade('damage')).toBe(false);
    expect(core.upgradeLevel('damage')).toBe(0);
  });

  it('custo cresce a cada nível', () => {
    expect(upgradeCost(UPGRADE_BY_ID.hp, 1)).toBe(Math.round(165 * 4));
    expect(upgradeCost(UPGRADE_BY_ID.hp, 3)).toBeGreaterThan(upgradeCost(UPGRADE_BY_ID.hp, 2));
  });

  it('velocidade de ataque tem teto (maxLevel)', () => {
    const core = fresh('upg-teto');
    core.state.economy.gold = 1e15; // 30 níveis custam ~20 bilhões
    for (let i = 0; i < 30; i++) expect(core.buyUpgrade('attackSpeed')).toBe(true);
    expect(core.isUpgradeMaxed('attackSpeed')).toBe(true);
    expect(core.buyUpgrade('attackSpeed')).toBe(false);
    expect(core.upgradeLevel('attackSpeed')).toBe(30);
  });

  it('upgrade id inventado não compra', () => {
    const core = fresh('upg-fake');
    core.state.economy.gold = 10_000;
    expect(core.buyUpgrade('voo')).toBe(false);
  });

  it('emite upgrade.bought + state.dirty no próximo tick', () => {
    const core = fresh('upg-evento');
    core.state.economy.gold = 10_000_000;
    core.buyUpgrade('hp');
    const ev = core.tick(1 / 30);
    expect(ev.some((e) => e.type === 'upgrade.bought' && e.upgrade === 'hp' && e.level === 1)).toBe(true);
    expect(ev.some((e) => e.type === 'state.dirty')).toBe(true);
  });
});

describe('Prestígio', () => {
  /** deixa o jogo num estado "velho" com a fase alcançada pedida. */
  function veteran(highest: number, seed = 'prest'): GameCore {
    const core = fresh(seed);
    core.state.progress.highestStage = highest;
    return core;
  }

  it('não rende token antes da fase mínima', () => {
    expect(veteran(29).prestigeGain()).toBe(0);
    expect(veteran(29).canPrestige()).toBe(false);
    expect(veteran(BALANCE.prestige.minStage).prestigeGain()).toBe(BALANCE.prestige.minStage / 10);
  });

  it('1 token a cada 10 fases, descontando o que já foi contado', () => {
    const core = veteran(45);
    expect(core.prestigeGain()).toBe(4); // floor(45/10) - floor(0/10)
    core.state.economy.prestigeClaimed = 35;
    expect(core.prestigeGain()).toBe(1); // floor(45/10) - floor(35/10) = 4 - 3
    core.state.economy.prestigeClaimed = 45;
    expect(core.prestigeGain()).toBe(0); // já contou até aqui
  });

  it('doPrestige zera a vida e dá os tokens (mantendo recorde ∞)', () => {
    const core = veteran(45, 'prest-reset');
    core.state.economy.gold = 500;
    core.buyUpgrade('damage');
    core.state.progress.endlessBest = 7;
    core.state.hero.level = 12;
    core.state.inventory.items.push({
      id: 'x', base: 'sword_iron', slot: 'weapon', ilvl: 10, rarity: 'rare',
      mainStat: { stat: 'damage', value: 5 }, affixes: [], locked: false,
    });

    expect(core.doPrestige()).toBe(true);
    const s = core.state;
    expect(s.economy.prestigeTokens).toBe(4);
    expect(s.economy.prestigeLevel).toBe(1);
    expect(s.economy.prestigeClaimed).toBe(45);
    expect(s.economy.gold).toBe(0);
    expect(s.hero.level).toBe(1);
    expect(s.hero.attributes.forca).toBe(5);
    expect(s.progress.stage).toBe(1);
    expect(s.progress.highestStage).toBe(1);
    expect(s.progress.endlessBest).toBe(7); // troféu sobrevive
    expect(s.upgrades).toEqual({});
    expect(s.inventory.items).toEqual([]);
    expect(s.equipment.weapon).toBeNull();
  });

  it('os tokens dão bônus permanente em dano/vida/ouro/XP', () => {
    const base = fresh('prest-bonus');
    const semTokens = computeHeroStats(base.state.hero.attributes, 1, {}, {});
    const comTokens = computeHeroStats(base.state.hero.attributes, 1, {}, {}, 10);
    const pct = BALANCE.prestige.perTokenPct; // 5% por token
    expect(comTokens.damage).toBe(Math.round(semTokens.damage * (1 + pct * 10 / 100)));
    expect(comTokens.maxHp).toBe(Math.round(semTokens.maxHp * 1.5));
    expect(comTokens.goldFind).toBe(semTokens.goldFind + pct * 10);
    expect(comTokens.xpGain).toBeCloseTo(semTokens.xpGain + 0.5, 10);
  });

  it('depois de renascer, o próximo token exige as 10 fases seguintes', () => {
    const core = veteran(45, 'prest-2');
    core.doPrestige();
    expect(core.canPrestige()).toBe(false); // claimed=45, novo highest=1
    core.state.progress.highestStage = 49;
    expect(core.prestigeGain()).toBe(0);
    core.state.progress.highestStage = 50;
    expect(core.prestigeGain()).toBe(1); // floor(50/10) - floor(45/10) = 1
    expect(core.canPrestige()).toBe(true);
  });

  it('não renasce sem token a receber', () => {
    const core = veteran(12, 'prest-nao');
    expect(core.doPrestige()).toBe(false);
    expect(core.state.economy.prestigeLevel).toBe(0);
  });

  it('emite prestige.done + stage.started e reconstrói o mundo', () => {
    const core = veteran(30, 'prest-evt');
    core.doPrestige();
    const ev = core.tick(1 / 30);
    expect(ev.some((e) => e.type === 'prestige.done' && e.tokens === 3 && e.level === 1)).toBe(true);
    expect(ev.some((e) => e.type === 'stage.started' && e.stage === 1)).toBe(true);
    expect(core.world.phase).toBe('walking');
  });

  it('jogo continua rodando depois do prestígio', () => {
    const core = veteran(30, 'prest-roda');
    core.doPrestige();
    for (let i = 0; i < 300; i++) core.tick(1 / 30);
    expect(core.state.hero.hp).toBeGreaterThan(0);
    expect(core.state.meta.totalKills).toBeGreaterThanOrEqual(0);
  });
});

describe('Migração de save v2 → v3 (prestígio)', () => {
  it('save v2 real ganha economy.prestigeClaimed = 0', () => {
    const core = fresh('mig-v3');
    const raw = SaveManager.serialize(core) as unknown as Record<string, unknown>;
    // transforma num save v2 autêntico: some o campo novo e desce a versão
    const state = raw.state as Record<string, unknown>;
    const economy = { ...(state.economy as Record<string, unknown>) };
    delete economy.prestigeClaimed;
    const old = { ...raw, version: 2, state: { ...state, economy } };

    const res = migrateSave(old);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.version).toBe(3);
    expect(res.data.state.economy.prestigeClaimed).toBe(0);
    expect(res.data.state.seed).toBe(core.state.seed);
  });
});

describe('tempo recorde da fase', () => {
  it('grava o tempo no fim da fase e só troca por um menor', () => {
    const core = new GameCore(createNewGame('recorde'));
    let done: { time?: number; record?: boolean } | undefined;
    for (let i = 0; i < 60 * 60 * 10 && !done; i++) {
      core.state.hero.hp = core.getStats().maxHp;
      done = core.tick(1 / 60).find((e) => e.type === 'stage.completed') as typeof done;
    }
    expect(done?.record).toBe(true);
    expect(done!.time!).toBeGreaterThan(0);
    expect(core.bestTime(1)).toBe(done!.time);
    // fase repetida mais lenta: não é recorde, mantém o melhor
    core.world.stageTime = done!.time! + 10;
    const ev: CoreEvent[] = [];
    core['completeStage'](ev);
    expect(ev.find((e) => e.type === 'stage.completed')).toMatchObject({ record: false });
    expect(core.bestTime(1)).toBe(done!.time);
  });
});

describe('Tetos: nível 100 e atributos 100', () => {
  it('nível para em 100 e o XP para de acumular', () => {
    const core = new GameCore(createNewGame('cap-lvl'));
    core.state.hero.level = 99;
    core.state.hero.xp = 0;
    (core as unknown as { grantXp: (n: number, ev: unknown[]) => void }).grantXp(1e30, []);
    expect(core.state.hero.level).toBe(BALANCE.xp.maxLevel);
    expect(core.state.hero.xp).toBe(0);
  });

  it('pontos do nível 2 ao 100 = exatamente o que os 4 atributos precisam (nada sobra), e nenhum passa de 100', () => {
    let total = 0;
    for (let l = 2; l <= BALANCE.xp.maxLevel; l++) total += pointsForLevel(l);
    expect(total).toBe(4 * (BALANCE.xp.maxAttribute - 5));
    const core = new GameCore(createNewGame('cap-attr'));
    core.state.hero.statPoints = 1000;
    for (let i = 0; i < 200; i++) core.spendStatPoint('forca');
    expect(core.state.hero.attributes.forca).toBe(BALANCE.xp.maxAttribute);
    expect(core.spendStatPoint('forca')).toBe(false);
  });
});
