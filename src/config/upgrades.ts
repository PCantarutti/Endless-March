// ─────────────────────────────────────────────────────────────────────────────
// Upgrades comprados com ouro (painel "Upgrades" no modal do herói).
// Cada nível incrementa a contagem em state.upgrades[id]; as fórmulas que os
// consomem estão em src/core/formulas.ts (computeHeroStats).
// Custos: baseCost * costGrowth^nível — curva clássica de idle.
// ─────────────────────────────────────────────────────────────────────────────

export interface UpgradeDef {
  id: string;
  name: string;
  /** ícone de pixelIcons.ts */
  icon: string;
  /** o que cada nível concede (texto pra UI) */
  perLevel: string;
  baseCost: number;
  costGrowth: number;
  /** nível máximo (undefined = sem teto) */
  maxLevel?: number;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'damage', name: 'Afiar Lâmina', icon: 'sword',
    perLevel: '+2 de dano por nível',
    baseCost: 60, costGrowth: 1.32,
  },
  {
    id: 'hp', name: 'Condicionamento', icon: 'heart',
    perLevel: '+15 de vida por nível',
    baseCost: 60, costGrowth: 1.32,
  },
  {
    id: 'attackSpeed', name: 'Golpes Rápidos', icon: 'bolt',
    perLevel: '+2% de velocidade de ataque',
    baseCost: 100, costGrowth: 1.4, maxLevel: 30, // teto 60% (limitado na fórmula)
  },
  {
    id: 'goldFind', name: 'Bolsa Fondas', icon: 'coin',
    perLevel: '+5% de ouro encontrado',
    baseCost: 120, costGrowth: 1.35,
  },
  {
    id: 'speed', name: 'Passos Leves', icon: 'map',
    perLevel: '+2% de velocidade de movimento',
    baseCost: 80, costGrowth: 1.3,
  },
];

export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(
  UPGRADES.map((u) => [u.id, u]),
);

/** Custo do PRÓXIMO nível dado o nível atual. */
export function upgradeCost(def: UpgradeDef, level: number): number {
  return Math.round(def.baseCost * Math.pow(def.costGrowth, level));
}