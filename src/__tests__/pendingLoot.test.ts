// Baú aberto pela tela: itens só entram (e avisam) quando a animação os entrega.
import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';

function withChest(seed: string): { core: GameCore; id: string } {
  const core = new GameCore(createNewGame(seed));
  core.state.automation = { autoEquip: false, autoSellBelow: 'none', autoOpenChests: false };
  core.state.closedChests.push({ id: `c_${seed}`, kind: 'rare', stage: 10 });
  return { core, id: `c_${seed}` };
}

describe('Loot pendente da animação do baú', () => {
  it('deferItems: nada entra nem avisa até claimLoot; o espaço fica reservado', () => {
    const { core, id } = withChest('pend');
    const free0 = core.freeSlots();
    core.tick(0.01);
    const res = core.openChest(id, { deferDust: true, deferItems: true });
    expect(res.ok).toBe(true);
    const ev = core.tick(0.01);
    expect(core.state.inventory.items).toHaveLength(0);
    expect(ev.some((e) => e.type === 'item.gained' || e.type === 'loot.arrived')).toBe(false);
    expect(core.state.pendingLoot).toHaveLength(1);
    expect(core.freeSlots()).toBe(free0 - 1);
    const itemId = core.state.pendingLoot[0].id;
    core.claimLoot([itemId]);
    const ev2 = core.tick(0.01);
    expect(core.state.inventory.items.map((i) => i.id)).toContain(itemId);
    expect(core.state.pendingLoot).toHaveLength(0);
    expect(ev2.some((e) => e.type === 'loot.arrived')).toBe(true);
  });

  it('página fechou no meio da animação: ao carregar, o pendente é entregue', () => {
    const { core, id } = withChest('pend-load');
    core.openChest(id, { deferItems: true });
    const saved = JSON.parse(JSON.stringify(core.serialize()));
    expect(saved.pendingLoot).toHaveLength(1);
    const reloaded = new GameCore(saved);
    expect(reloaded.state.pendingLoot).toHaveLength(0);
    expect(reloaded.state.inventory.items).toHaveLength(1);
  });

  it('sem deferItems (abertura automática): entra na hora, como antes', () => {
    const { core, id } = withChest('pend-now');
    core.openChest(id);
    expect(core.state.inventory.items).toHaveLength(1);
    expect(core.state.pendingLoot).toHaveLength(0);
  });
});
