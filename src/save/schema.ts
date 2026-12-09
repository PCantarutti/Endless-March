// ─────────────────────────────────────────────────────────────────────────────
// Schema do save (zod). Valida TUDO que vem do localStorage ou de um arquivo
// importado. Save inválido/corrompido nunca entra no jogo — vai para o órfão
// EM_save_corrupt e o jogador decide se começa do zero.
// ─────────────────────────────────────────────────────────────────────────────

import { z } from 'zod';
import { SLOTS, RARITY_ORDER } from '../core/types';
import type { Slot as SlotT, Rarity as RarityT } from '../core/types';

const StatKey = z.enum([
  'damage', 'damagePct', 'hp', 'armor', 'critChance', 'critMult', 'dodge', 'attackSpeed',
  'lifeSteal', 'goldFind', 'chestChance', 'luck', 'moveSpeed', 'xpGain',
  'poisonRes', 'burnRes', 'chillRes', 'bleedRes', 'stunRes',
]);

// cast para tupla de literais: faz o z.enum inferir a união Slot/Rarity
// (e não `string`), mantendo o save validado compatível com o core
const Slot = z.enum(SLOTS as [SlotT, ...SlotT[]]);
const Rarity = z.enum(RARITY_ORDER as [RarityT, ...RarityT[]]);

const StatValue = z.object({ stat: StatKey, value: z.number() });

const ItemInstance = z.object({
  id: z.string(),
  base: z.string(),
  set: z.string(),
  slot: Slot,
  ilvl: z.number().int().min(0),
  rarity: Rarity,
  mainStat: StatValue,
  affixes: z.array(StatValue),
  locked: z.boolean(),
});

const ChestInstance = z.object({
  id: z.string(),
  kind: z.enum(['common', 'rare', 'legendary']),
  force: Rarity.optional(),
  stage: z.number().int().min(1),
});

/** Opções do jogador. Ficam na chave própria EM_settings (fora do save e do
 *  arquivo exportado). Campo faltando/estragado volta pro padrão: uma
 *  preferência nunca pode custar o progresso. */
export const DEFAULT_SETTINGS = {
  speed: 1 as const, muted: false, compact: false, offlineCapHours: 12,
  volumes: {} as Record<string, number>, chestsOnScreen: 0, flashIntensity: 1,
};
export const SettingsSchema = z.object({
  speed: z.union([z.literal(1), z.literal(2), z.literal(4)]).catch(1),
  muted: z.boolean().catch(false),
  compact: z.boolean().catch(false),
  offlineCapHours: z.number().min(1).max(72).catch(12),
  volumes: z.record(z.string(), z.number().min(0).max(1)).catch({}),
  chestsOnScreen: z.number().int().min(0).catch(0),
  flashIntensity: z.number().min(0).max(1).catch(1),
}).catch(() => ({ ...DEFAULT_SETTINGS, volumes: {} }));

const HeroState = z.object({
  level: z.number().int().min(1),
  xp: z.number().min(0),
  hp: z.number(),
  attributes: z.object({
    forca: z.number(), agilidade: z.number(), vitalidade: z.number(), sorte: z.number(),
  }),
  statPoints: z.number().int().min(0),
  abilities: z.array(z.string()),
});

const GameState = z.object({
  seed: z.string(),
  rngState: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  hero: HeroState,
  progress: z.object({
    stage: z.number().int().min(1),
    wave: z.number().int().min(0),
    highestStage: z.number().int().min(1),
    retryFromStart: z.boolean(),
    endlessBest: z.number().int().min(0),
    bestTimes: z.record(z.string(), z.number().min(0)).optional(),
    loop: z.boolean().optional().catch(undefined),
  }),
  economy: z.object({
    gold: z.number().min(0),
    prestigeTokens: z.number().min(0),
    prestigeLevel: z.number().min(0),
    // campo novo (Etapa 5): saves antigos migram v2→v3 com 0
    prestigeClaimed: z.number().int().min(0).default(0),
    // campos novos (baús): saves antigos entram zerados, sem migração
    dust: z.number().min(0).default(0),
  }),
  equipment: z.object({
    weapon: ItemInstance.nullable(), helm: ItemInstance.nullable(), chest: ItemInstance.nullable(),
    gloves: ItemInstance.nullable(), boots: ItemInstance.nullable(), ring1: ItemInstance.nullable(),
    ring2: ItemInstance.nullable(), amulet: ItemInstance.nullable(),
    offhand: ItemInstance.nullable(), bracelet: ItemInstance.nullable(),
  }),
  inventory: z.object({
    capacity: z.number().int().min(0),
    items: z.array(ItemInstance),
  }),
  closedChests: z.array(ChestInstance),
  pendingLoot: z.array(ItemInstance).default([]),
  collection: z.array(z.string()).default([]),
  upgrades: z.record(z.string(), z.number()),
  automation: z.object({
    autoEquip: z.boolean(),
    autoSellBelow: z.union([Rarity, z.literal('none'), z.literal('all')]),
    // campo novo: saves antigos entram com false (sem migração)
    autoOpenChests: z.boolean().default(false),
  }),
  // as opções moram em EM_settings (fora do save); saves antigos ainda as trazem
  // aqui e, sem elas, vem o padrão — nunca invalidam o progresso
  settings: SettingsSchema,
  meta: z.object({
    createdAt: z.number(),
    totalKills: z.number().min(0),
    deaths: z.number().min(0),
    // campo novo (estatísticas): saves antigos entram vazios
    stats: z.record(z.string(), z.number()).default({}),
  }),
});

export const SaveSchema = z.object({
  version: z.number().int().min(1),
  savedAt: z.number(),
  state: GameState,
});

export type SaveData = z.infer<typeof SaveSchema>;

/** Valida um save já migrado. Lança com mensagem legível se inválido. */
export function validateSave(raw: unknown): SaveData {
  const res = SaveSchema.safeParse(raw);
  if (!res.success) {
    const issue = res.error.issues[0];
    throw new Error(`save inválido em ${issue?.path.join('.') ?? '?'}: ${issue?.message ?? 'formato desconhecido'}`);
  }
  return res.data;
}