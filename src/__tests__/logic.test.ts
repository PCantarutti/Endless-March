import { describe, it, expect } from 'vitest';
import { Rng } from '../core/rng';
import { GameCore, createNewGame } from '../core/GameCore';
import { generateItem, itemPower } from '../core/items';
import { ICONS, ICON_SIZE, itemArtUrl } from '../ui/pixelIcons';
import { SETS } from '../data/sets';
import { ITEM_BASES } from '../data/items';

describe('Melhorias de lógica', () => {
  it('pontos de atributo podem ser gastos e mudam os stats', () => {
    const core = new GameCore(createNewGame('pts'));
    core.state.hero.statPoints = 2;
    const before = core.getStats().damage;
    expect(core.spendStatPoint('forca')).toBe(true);
    expect(core.getStats().damage).toBeGreaterThan(before);
    expect(core.spendStatPoint('vitalidade')).toBe(true);
    expect(core.spendStatPoint('sorte')).toBe(false); // acabou
    expect(core.state.hero.statPoints).toBe(0);
  });

  it('anel novo vai pro slot vazio, depois substitui o mais fraco', () => {
    const core = new GameCore(createNewGame('rings'));
    const rng = new Rng('rings');
    const mk = (ilvl: number) => ({
      ...generateItem(rng, { ilvl, rarity: 'common', slot: 'ring1' }),
      base: 'anel_sorte', mainStat: { stat: 'hp' as const, value: ilvl * 10 }, affixes: [],
    });
    const strong = mk(40), weak = mk(1), mid = mk(20);
    core.state.inventory.items.push(strong, weak, mid);
    core.equipItem(strong.id);
    core.equipItem(weak.id);
    expect(core.state.equipment.ring2?.id).toBe(weak.id);
    core.equipItem(mid.id);
    expect(core.state.equipment.ring1?.id).toBe(strong.id);
    expect(core.state.equipment.ring2?.id).toBe(mid.id);
    expect(itemPower(mid)).toBeGreaterThan(itemPower(weak));
  });

  it('auto-abrir baús esvazia a fila com o tempo', () => {
    const core = new GameCore(createNewGame('auto'));
    core.state.closedChests.push({ id: 'c1', kind: 'common', stage: 1 }, { id: 'c2', kind: 'rare', stage: 1 });
    core.setAutoOpenChests(true);
    for (let i = 0; i < 20; i++) core.tick(0.25);
    expect(core.state.closedChests.length).toBe(0);
    expect(core.state.inventory.items.length).toBeGreaterThan(0);
  });

  it('todo tipo de item tem sprite em todos os sets; ícones UI 12x12, i_ 32x32', () => {
    const pngs = new Set(Object.keys(import.meta.glob('../../public/assets/items/*.png')));
    for (const b of ITEM_BASES) {
      for (const set of SETS) {
        const file = `../../public/${itemArtUrl({ base: b.id, set: set.id })}`;
        expect(pngs.has(file), file).toBe(true);
      }
    }
    for (const [name, rows] of Object.entries(ICONS)) {
      const n = ICON_SIZE[name] ?? (name.startsWith('i_') ? 32 : 12);
      expect(rows.length, name).toBe(n);
      for (const r of rows) expect(r.length, `${name}: "${r}"`).toBe(n);
    }
  });
});
