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
