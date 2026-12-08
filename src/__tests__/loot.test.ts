import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { GameCore, createNewGame } from '../core/GameCore';
import { generateItem, rollRarity, itemPower, acceptableSlots } from '../core/items';
import { rollChestLoot } from '../core/loot';
import { LOOT, sellValue } from '../config/loot';
import { RARITY_ORDER } from '../core/types';
import type { Rarity } from '../core/types';

describe('Geração de itens', () => {
  it('é determinística: mesmo rng + mesmos opts → mesmo item', () => {
    const a = generateItem(new Rng('item-seed'), { ilvl: 10, rarity: 'rare' });
    const b = generateItem(new Rng('item-seed'), { ilvl: 10, rarity: 'rare' });
    expect(a).toEqual(b);
  });

  it('nº de afixos segue a raridade (0 a 4)', () => {
    for (const rarity of RARITY_ORDER) {
      const rng = new Rng(`afixos-${rarity}`);
      for (let i = 0; i < 50; i++) {
        const item = generateItem(rng, { ilvl: 5, rarity });
        expect(item.affixes.length).toBe(LOOT.affixesByRarity[rarity]);
      }
    }
  });

  it('afixos nunca repetem o mesmo stat', () => {
    const rng = new Rng('sem-repeticao');
    for (let i = 0; i < 200; i++) {
      const item = generateItem(rng, { ilvl: 20, rarity: 'legendary' });
      const stats = new Set(item.affixes.map((a) => a.stat));
      expect(stats.size).toBe(item.affixes.length);
      expect(item.affixes.length).toBe(4);
    }
  });

  it('rollRarity respeita pesos e mínimo', () => {
    const rng = new Rng('raridades');
    const weights = { common: 0, uncommon: 50, rare: 30, epic: 15, legendary: 5 } as Record<Rarity, number>;
    for (let i = 0; i < 500; i++) {
      const r = rollRarity(rng, weights, 'uncommon');
      expect(RARITY_ORDER.indexOf(r)).toBeGreaterThanOrEqual(1); // nunca comum
    }
    const withMin = rollRarity(new Rng('min'), { common: 100, uncommon: 0, rare: 0, epic: 0, legendary: 0 }, 'rare');
    expect(withMin).toBe('rare'); // comum sortudo mas mínimo raro → promovido
  });

  it('baú raro nunca solta comum e solta 1 item', () => {
    const rng = new Rng('bau-raro-loot');
    for (let i = 0; i < 100; i++) {
      const items = rollChestLoot(rng, 'rare', 10);
      expect(items).toHaveLength(1);
      expect(items).toHaveLength(LOOT.chest.rare.items);
      for (const it of items) {
        expect(it.rarity).not.toBe('common');
      }
    }
  });

  it('baú comum favorece comum/incomum mas pode dar épico', () => {
    const rng = new Rng('bau-comum-loot');
    const counts: Record<string, number> = {};
    let epics = 0;
    for (let i = 0; i < 3000; i++) {
      // mapa infinito: todos os sets liberados (na Floresta só caem as raridades dos sets dela)
      const [it] = rollChestLoot(rng, 'common', 130);
      counts[it.rarity] = (counts[it.rarity] ?? 0) + 1;
      if (it.rarity === 'epic') epics++;
    }
    expect((counts.common ?? 0) + (counts.uncommon ?? 0)).toBeGreaterThan(2400); // >=80%
    expect(epics).toBeGreaterThan(0); // chance mínima de épico existe
    expect(epics).toBeLessThan(3000 * 0.1); // mas é minoritária
  });

  it('loot do baú é determinístico por id (fork estável)', () => {
    const base = new Rng('mundo-loot');
    for (let i = 0; i < 10; i++) base.next();
    const a = rollChestLoot(base.fork('chest_123'), 'rare', 7);
    const b = rollChestLoot(base.fork('chest_123'), 'rare', 7);
    expect(a).toEqual(b);
  });

  it('slots aceitos: anel aceita ring1 e ring2', () => {
    const rng = new Rng('slots');
    let foundRing = false;
    for (let i = 0; i < 100 && !foundRing; i++) {
      const item = generateItem(rng, { ilvl: 3, rarity: 'common' });
      if (item.base.startsWith('anel')) {
        foundRing = true;
        expect(acceptableSlots(item)).toEqual(['ring1', 'ring2']);
      }
    }
    expect(foundRing).toBe(true);
  });
});

describe('Inventário e equipamento no GameCore', () => {
  it('openChest é determinístico e consome o baú', () => {
    const run = () => {
      const core = new GameCore(createNewGame('loot-core'));
      core.state.closedChests.push({ id: 'chest_teste_5_common', kind: 'common', stage: 5 });
      const res = core.openChest('chest_teste_5_common');
      return { res, chests: core.state.closedChests.length, items: core.state.inventory.items.length };
    };
    const a = run();
    const b = run();
    expect(a.res).toEqual(b.res);
    expect(a.res.ok).toBe(true);
    expect(a.chests).toBe(0);
    expect(a.items).toBe(1);
  });

  it('abrir baú com inventário cheio não abre (nada perdido)', () => {
    const core = new GameCore(createNewGame('cheio'));
    core.state.inventory.capacity = 0;
    core.state.closedChests.push({ id: 'chest_cheio_3_rare', kind: 'rare', stage: 3 });
    const res = core.openChest('chest_cheio_3_rare');
    expect(res.ok).toBe(false);
    expect(core.state.closedChests).toHaveLength(1); // baú continua lá
    expect(core.state.inventory.items).toHaveLength(0);
  });

  it('equipar aplica bônus nos stats e devolve o item antigo ao inventário', () => {
    const core = new GameCore(createNewGame('equip-test'));
    const rng = new Rng('item-equip');
    const item = generateItem(rng, { ilvl: 10, rarity: 'epic', slot: 'weapon' });
    core.state.inventory.items.push(item);
    const dmgBefore = core.getStats().damage;
    const hpBefore = core.getStats().maxHp;
    core.equipItem(item.id);
    expect(core.state.equipment.weapon).toBe(item);
    const bonus = (item.mainStat.stat === 'damage' ? item.mainStat.value : 0)
      + item.affixes.filter((a) => a.stat === 'damage').reduce((s, a) => s + a.value, 0);
    const pct = item.affixes.filter((a) => a.stat === 'damagePct').reduce((s, a) => s + a.value, 0);
    if (bonus > 0) expect(core.getStats().damage).toBe(Math.round((dmgBefore + bonus) * (1 + pct / 100)));
    // hp pode ter subido por afixo de hp
    const hpBonus = (item.mainStat.stat === 'hp' ? item.mainStat.value : 0)
      + item.affixes.filter((a) => a.stat === 'hp').reduce((s, a) => s + a.value, 0);
    if (hpBonus > 0) expect(core.getStats().maxHp).toBe(hpBefore + hpBonus);
  });

  it('auto-equipar só troca se o poder for maior', () => {
    const seed = 'auto-equip-test';
    // acha (com o mesmo seed) um baú cujo loot inclui uma arma
    let chestId = '';
    for (let i = 0; i < 300 && !chestId; i++) {
      const probe = new GameCore(createNewGame(seed));
      probe.state.closedChests.push({ id: `probe_${i}`, kind: 'rare', stage: 50 });
      const res = probe.openChest(`probe_${i}`);
      if (res.ok && res.items.some((it) => acceptableSlots(it).includes('weapon'))) chestId = `probe_${i}`;
    }
    expect(chestId).not.toBe('');

    const core = new GameCore(createNewGame(seed));
    core.setAutoEquip(true);
    const weak = { ...generateItem(new Rng('weak'), { ilvl: 1, rarity: 'common', slot: 'weapon' }) };
    core.state.inventory.items.push(weak);
    core.equipItem(weak.id);
    expect(core.state.equipment.weapon).toBe(weak);

    core.state.closedChests.push({ id: chestId, kind: 'rare', stage: 50 });
    const res = core.openChest(chestId);
    if (!res.ok) throw new Error('baú deveria abrir');
    const weaponFromLoot = res.items.filter((it) => acceptableSlots(it).includes('weapon'));
    if (weaponFromLoot.length) {
      const best = weaponFromLoot.reduce((a, b) => (itemPower(b) > itemPower(a) ? b : a));
      // o baú soltou arma melhor → automação deve ter equipado ela
      if (itemPower(best) > itemPower(weak)) {
        expect(core.state.equipment.weapon).toBe(best);
      }
    }
    // em qualquer caso: equipado nunca fica com item MAIS fraco que o do loot
    expect(itemPower(core.state.equipment.weapon!)).toBeGreaterThanOrEqual(itemPower(weak));
  });

  it('auto-vender abaixo da raridade converte em ouro', () => {
    const core = new GameCore(createNewGame('auto-sell-test'));
    core.setAutoSellBelow('uncommon'); // vende comum
    core.state.closedChests.push({ id: 'chest_sell_1_common', kind: 'common', stage: 1 });
    const goldBefore = core.state.economy.gold;
    const res = core.openChest('chest_sell_1_common');
    if (!res.ok) throw new Error('baú deveria abrir');
    const item = res.items[0];
    if (item.rarity === 'common') {
      // comum com auto-vender ligado: vira ouro, nunca fica parado no inventário
      expect(core.state.inventory.items).toHaveLength(0);
      expect(core.state.economy.gold).toBe(goldBefore + sellValue(item.ilvl, item.rarity));
    } else {
      // raridade acima do threshold: fica no inventário
      expect(core.state.inventory.items).toHaveLength(1);
    }
  });

  it("auto-vender 'all' vende até lendários", () => {
    const core = new GameCore(createNewGame('auto-sell-all'));
    core.setAutoSellBelow('all');
    for (let i = 0; i < 20; i++) core.state.closedChests.push({ id: `chest_all_${i}`, kind: 'rare', stage: 100 });
    const gold = core.state.economy.gold;
    let sold = 0;
    for (let i = 0; i < 20; i++) {
      const res = core.openChest(`chest_all_${i}`);
      if (!res.ok) throw new Error('baú deveria abrir');
      for (const it of res.items) sold += sellValue(it.ilvl, it.rarity);
    }
    expect(core.state.inventory.items).toHaveLength(0);
    expect(core.state.economy.gold).toBe(gold + sold);
  });

  it('auto-equipar tem prioridade sobre auto-vender (e o item trocado é vendido)', () => {
    const chest = { id: 'chest_prio_1_rare', kind: 'rare' as const, stage: 5 };
    const setup = (): GameCore => {
      const core = new GameCore(createNewGame('prioridade'));
      core.setAutoEquip(true);
      core.setAutoSellBelow('legendary'); // vende tudo que não é lendário
      core.state.closedChests.push({ ...chest });
      return core;
    };
    // sonda: o loot do baú é determinístico (seed + id)
    const probe = setup();
    const res = probe.openChest(chest.id);
    if (!res.ok) throw new Error('baú deveria abrir');
    const item = res.items.find((i) => i.rarity !== 'legendary')!;
    expect(item, 'o baú precisa ter um item vendável').toBeDefined();
    // corpo vazio: o item é equipado, não vendido
    expect(Object.values(probe.state.equipment).some((e) => e?.id === item.id)).toBe(true);

    // com uma peça fraca comum no slot: o item novo entra e a fraca vira ouro
    const core = setup();
    const slot = (Object.entries(probe.state.equipment).find(([, e]) => e?.id === item.id)![0]) as keyof typeof core.state.equipment;
    const weak = { ...item, id: 'fraca', rarity: 'common' as const, ilvl: 1, mainStat: { ...item.mainStat, value: 0.1 }, affixes: [] };
    core.state.equipment[slot] = weak;
    const gold = core.state.economy.gold;
    core.openChest(chest.id);
    expect(core.state.equipment[slot]?.id).toBe(item.id);
    expect(core.state.inventory.items.some((i) => i.id === 'fraca')).toBe(false);
    expect(core.state.economy.gold).toBeGreaterThanOrEqual(gold + sellValue(weak.ilvl, weak.rarity));
  });

  it('vender em massa respeita itens travados', () => {
    const core = new GameCore(createNewGame('mass-sell'));
    const rng = new Rng('mass');
    for (let i = 0; i < 5; i++) {
      core.state.inventory.items.push({ ...generateItem(rng, { ilvl: 5, rarity: 'common' }), rarity: 'common' });
    }
    core.state.inventory.items[0].locked = true;
    const total = core.sellByRarity('common');
    expect(core.state.inventory.items).toHaveLength(1); // só o travado
    expect(total).toBeGreaterThan(0);
  });

  it('desmanchar paga mais que vender', () => {
    const core = new GameCore(createNewGame('dismantle'));
    const item = { ...generateItem(new Rng('dis'), { ilvl: 10, rarity: 'rare' }) };
    core.state.inventory.items.push(item);
    const goldBefore = core.state.economy.gold;
    core.dismantleItem(item.id);
    const gained = core.state.economy.gold - goldBefore;
    expect(gained).toBeGreaterThan(sellValue(item.ilvl, item.rarity));
  });

  it('expandir inventário custa ouro e aumenta capacidade', () => {
    const core = new GameCore(createNewGame('expand'));
    const capBefore = core.state.inventory.capacity;
    expect(core.expandInventory()).toBe(false); // sem ouro
    core.state.economy.gold = 1_000_000;
    expect(core.expandInventory()).toBe(true);
    expect(core.state.inventory.capacity).toBe(capBefore + LOOT.inventory.perPurchase);
    expect(core.expandInventoryCost()).toBeGreaterThan(LOOT.inventory.baseCost);
  });

  it('item travado não vende nem desmancha', () => {
    const core = new GameCore(createNewGame('lock'));
    const item = { ...generateItem(new Rng('lock-item'), { ilvl: 5, rarity: 'rare' }) };
    item.locked = true;
    core.state.inventory.items.push(item);
    expect(core.sellItem(item.id)).toBe(0);
    expect(core.dismantleItem(item.id)).toBe(0);
    expect(core.state.inventory.items).toHaveLength(1);
  });

  it('eventos de comando fluem pelo tick (cmdEvents)', () => {
    const core = new GameCore(createNewGame('events-flow'));
    core.state.closedChests.push({ id: 'chest_evt_2_common', kind: 'common', stage: 2 });
    core.openChest('chest_evt_2_common');
    const events = core.tick(1 / 60);
    const types = events.map((e) => e.type);
    expect(types).toContain('chest.opened');
    expect(types.some((t) => t === 'item.gained' || t === 'item.equipped' || t === 'item.sold')).toBe(true);
  });
});