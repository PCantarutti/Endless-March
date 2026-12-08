import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { GameCore, createNewGame } from '../core/GameCore';
import { generateItem } from '../core/items';

describe('arrastar no inventário (core)', () => {
  it('reorderInventory aplica a ordem e não perde itens', () => {
    const core = new GameCore(createNewGame('reorder'));
    const rng = new Rng('reorder-items');
    for (let i = 0; i < 5; i++) core.state.inventory.items.push(generateItem(rng, { ilvl: 10, rarity: 'common' }));
    const ids = core.state.inventory.items.map((i) => i.id);
    core.reorderInventory([ids[3], ids[0], 'desconhecido']);
    expect(core.state.inventory.items.map((i) => i.id)).toEqual([ids[3], ids[0], ids[1], ids[2], ids[4]]);
  });

  it('equipItem com slot alvo: anel vai para o slot escolhido; slot errado recusa', () => {
    const core = new GameCore(createNewGame('equip-target'));
    const rng = new Rng('equip-target-items');
    const ring = generateItem(rng, { ilvl: 10, rarity: 'rare', slot: 'ring1' });
    const sword = generateItem(rng, { ilvl: 10, rarity: 'rare', slot: 'weapon' });
    core.state.inventory.items.push(ring, sword);
    expect(core.equipItem(sword.id, 'helm')).toBe(false);
    expect(core.equipItem(ring.id, 'ring2')).toBe(true);
    expect(core.state.equipment.ring2?.id).toBe(ring.id);
    expect(core.state.equipment.ring1).toBeNull();
  });
});
