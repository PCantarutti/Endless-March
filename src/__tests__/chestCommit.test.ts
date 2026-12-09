import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import { DUST_BY_RARITY } from '../config/chests';
import { RARITY_ORDER } from '../core/types';

describe('commit do item de baú', () => {
  it('1ª vez é NOVO; o mesmo baú de novo (mesmo loot) é repetido e rende pó', () => {
    const core = new GameCore(createNewGame('commit'));
    const chest = { id: 'c1', kind: 'common' as const, stage: 1 };

    core.state.closedChests.push({ ...chest });
    const a = core.openChest('c1');
    if (!a.ok) throw new Error('não abriu');
    const item = a.items[0];
    expect(a.info[0]).toMatchObject({ novo: true, po: 0, melhor: true });
    expect(a.info[0].delta).toBe(item.mainStat.value); // slot vazio: valor inteiro
    expect(core.state.collection).toContain(`${item.base}|${item.rarity}`);

    core.state.closedChests.push({ ...chest });
    const dust0 = core.state.economy.dust;
    const b = core.openChest('c1', { deferDust: true });
    if (!b.ok) throw new Error('não abriu');
    const po = DUST_BY_RARITY[RARITY_ORDER.indexOf(item.rarity)];
    expect(b.info[0]).toMatchObject({ novo: false, po });
    expect(core.state.economy.dust).toBe(dust0); // adiado
    core.claimDust(po);
    expect(core.state.economy.dust).toBe(dust0 + po);
  });
});

describe('baú lendário', () => {
  it('3 itens: arma, armadura, relíquia Épico+', async () => {
    const { rollChestLoot } = await import('../core/loot');
    const { Rng } = await import('../core/rng');
    for (let i = 0; i < 30; i++) {
      const items = rollChestLoot(new Rng(`leg${i}`), 'legendary', 120);
      expect(items).toHaveLength(3);
      expect(items[0].slot).toBe('weapon');
      expect(['helm', 'chest', 'gloves', 'boots', 'offhand']).toContain(items[1].slot);
      expect(['amulet', 'bracelet', 'ring1']).toContain(items[2].slot);
      expect(['epic', 'legendary']).toContain(items[2].rarity);
    }
  });
});

describe('estatísticas da conta', () => {
  it('abrir baú conta baú aberto e item encontrado (via eventos do tick)', () => {
    const core = new GameCore(createNewGame('stats'));
    core.state.closedChests.push({ id: 's1', kind: 'rare', stage: 1 });
    const res = core.openChest('s1');
    if (!res.ok) throw new Error('não abriu');
    core.tick(0.01);
    const st = core.state.meta.stats;
    expect(st.chestsOpened_rare).toBe(1);
    expect(st.itemsFound).toBe(1);
    expect(st[`itemsFound_${res.items[0].rarity}`]).toBe(1);
    expect(st.playTime).toBeGreaterThan(0);
  });
});

describe('rampa da esteira', () => {
  it('até 100 baús é a curva normal; com 800 chega a 70% da velocidade máx. no baú 100', async () => {
    const { beltRamp } = await import('../ui/chestMass');
    const { CHEST_TIMING } = await import('../config/chests');
    const T = CHEST_TIMING.esteira;
    const iv = (j: number, n: number): number => T.ivStart - T.ivDrop * beltRamp(j, n);
    // até 100: igual à de antes (p²)
    expect(beltRamp(30, 61)).toBeCloseTo(0.25);
    expect(beltRamp(60, 61)).toBe(1);
    // 800: no baú 100 a velocidade (1/intervalo) é 70% da máxima, e no último é a máxima
    const vMax = 1 / (T.ivStart - T.ivDrop);
    expect(1 / iv(100, 800) / vMax).toBeCloseTo(0.7);
    expect(beltRamp(799, 800)).toBeCloseTo(1);
    // sempre acelerando
    for (let j = 1; j < 800; j++) expect(beltRamp(j, 800)).toBeGreaterThanOrEqual(beltRamp(j - 1, 800));
  });
});

describe('pilha de baús na tela', () => {
  it('capacidade automática cresce com a tela e respeita o limite das opções', async () => {
    const { ChestPile } = await import('../ui/chestPile');
    const { Particles } = await import('../ui/chestFx');
    const capFor = (W: number, H: number): number => {
      const p = new ChestPile(new Particles());
      // janela de combate 320 de largura no pé da tela, HUD de 30px no topo
      p.setBins({ x0: W / 2 - 160, x1: W / 2 + 160, top: H - 130, floor: H - 10, W, ceiling: 30 });
      return p.autoCapacity();
    };
    expect(capFor(1000, 600)).toBeGreaterThan(capFor(500, 300));
    const p = new ChestPile(new Particles());
    p.setBins({ x0: 340, x1: 660, top: 470, floor: 590, W: 1000, ceiling: 30 });
    const chests = Array.from({ length: 50 }, (_, i) => ({ id: `c${i}`, kind: 'common' as const, stage: 1 }));
    p.sync(chests, 12);
    expect(p.extra).toBe(38); // 12 na tela, o resto guardado
  });
});

describe('trinca no baú lendário', () => {
  it('3 faixas iguais → 4º item da mesma raridade, nível máximo, base diferente das 3', async () => {
    const { rollChestLoot, isTrinca } = await import('../core/loot');
    const { chestIlvlRange } = await import('../config/loot');
    const { Rng } = await import('../core/rng');
    const [, ilvlMax] = chestIlvlRange(120);
    for (const force of ['epic', 'legendary'] as const) {
      for (let i = 0; i < 20; i++) {
        const items = rollChestLoot(new Rng(`tri${force}${i}`), 'legendary', 120, force);
        expect(items).toHaveLength(4);
        const bonus = items[3];
        expect(bonus.rarity).toBe(force);
        expect(bonus.ilvl).toBe(ilvlMax);
        expect(items.slice(0, 3).map((x) => x.base)).not.toContain(bonus.base);
      }
    }
    // sem trinca: só as 3 faixas
    for (let i = 0; i < 40; i++) {
      const items = rollChestLoot(new Rng(`semtri${i}`), 'legendary', 120);
      expect(items).toHaveLength(isTrinca(items) ? 4 : 3);
    }
  });

  it('o bônus passa pelo commit (info) e vai pro inventário junto', () => {
    const core = new GameCore(createNewGame('trinca'));
    core.state.closedChests.push({ id: 't1', kind: 'legendary', stage: 120, force: 'epic' });
    const res = core.openChest('t1');
    if (!res.ok) throw new Error('não abriu');
    expect(res.items).toHaveLength(4);
    expect(res.info).toHaveLength(4);
  });
});
