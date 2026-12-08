import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { GameCore, createNewGame } from '../core/GameCore';
import { generateItem } from '../core/items';

describe('arrastar no inventário (core)', () => {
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
