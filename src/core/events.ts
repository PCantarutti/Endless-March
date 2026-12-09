// ─────────────────────────────────────────────────────────────────────────────
// Eventos que o core emite pro mundo externo (views/HUD/save).
// As views ASSINAM esses eventos e nunca alteram o estado.
// ─────────────────────────────────────────────────────────────────────────────

import type { WorldEnemy, ItemInstance, Slot, ChestItemInfo, ChestKind } from './types';

export type DamageKind = 'hit' | 'crit' | 'dodge' | 'dot' | 'heal' | 'shield';

export type CoreEvent =
  | { type: 'hero.walk'; dt: number }
  | { type: 'enemy.spawned'; enemy: WorldEnemy }
  | { type: 'enemy.damaged'; enemy: WorldEnemy }
  | { type: 'combat.started'; actor: 'hero' | 'enemy'; actorId: string; actorUid?: number; abilityId?: string }
  | { type: 'damage.dealt'; source: string; target: string; amount: number; kind: DamageKind }
  | { type: 'unit.died'; target: string; isEnemy: boolean; explodes?: number }
  | { type: 'status.applied'; target: string; effect: string }
  | { type: 'wave.cleared'; wave: number; totalWaves: number }
  | { type: 'stage.started'; stage: number }
  | { type: 'boss.special'; uid: number; name: string }
  /** reação de status do modo Roguelike (Derreter, Hemorragia...) num inimigo */
  | { type: 'reaction'; uid: number; name: string; color: number }
  | { type: 'stage.completed'; stage: number; time?: number; record?: boolean }
  | { type: 'chest.dropped'; kind: ChestKind; stage: number }
  | { type: 'item.gained'; item: ItemInstance }
  | { type: 'item.equipped'; item: ItemInstance; slot: Slot }
  | { type: 'item.unequipped'; item: ItemInstance; slot: Slot }
  | { type: 'item.sold'; item: ItemInstance; gold: number; reason: 'manual' | 'auto' | 'mass' }
  | { type: 'item.dismantled'; item: ItemInstance; gold: number }
  | { type: 'item.locked'; item: ItemInstance; locked: boolean }
  | { type: 'item.lost'; item: ItemInstance; reason: 'full' }
  | { type: 'chest.opened'; chestId: string; kind: ChestKind; items: ItemInstance[]; info: ChestItemInfo[] }
  /** itens de baú que de fato chegaram (inventário/equipado/vendido): avisos de loot */
  | { type: 'loot.arrived'; items: ItemInstance[] }
  | { type: 'inventory.full' }
  | { type: 'inventory.expanded'; capacity: number }
  | { type: 'gold.gained'; amount: number }
  | { type: 'xp.gained'; amount: number }
  | { type: 'hero.leveledUp'; level: number; pointsGained: number }
  | { type: 'hero.died'; stage: number }
  | { type: 'upgrade.bought'; upgrade: string; level: number; cost: number }
  | { type: 'prestige.done'; tokens: number; level: number }
  | { type: 'state.dirty' };