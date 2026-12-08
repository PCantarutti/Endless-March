// ─────────────────────────────────────────────────────────────────────────────
// Upgrades comprados com ouro (painel "Upgrades" no modal do herói).
// Cada nível incrementa a contagem em state.upgrades[id]; as fórmulas que os
// consomem estão em src/core/formulas.ts (computeHeroStats).
// Custos: baseCost * costGrowth^nível — curva clássica de idle.
// Ouro é escasso: ~5 mil acumulados na fase 1-5, ~1 milhão perto do bioma 5.
// A renda cresce devagar, então o custo também (×1,17–1,22 por nível): exponencial
// íngreme com renda quase plana travava o herói nos chefões.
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
  /** se definido, custo = baseCost × (nível+1)^costPower (polinomial: o herói segue
   *  evoluindo por semanas com renda quase plana, em vez de travar) */
  costPower?: number;
  /** nível máximo (undefined = sem teto) */
  maxLevel?: number;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'damage', name: 'Afiar Lâmina', icon: 'sword',
    perLevel: '+5% de dano total por nível',
    baseCost: 165, costGrowth: 1.18, costPower: 2,
  },
  {
    id: 'hp', name: 'Condicionamento', icon: 'heart',
    perLevel: '+5% de vida total por nível',
    baseCost: 165, costGrowth: 1.18, costPower: 2,
  },
  {
    id: 'attackSpeed', name: 'Golpes Rápidos', icon: 'bolt',
    perLevel: '+2% de velocidade de ataque',
    baseCost: 1_500, costGrowth: 1.22, maxLevel: 30, // teto 60% (limitado na fórmula)
  },
  {
    id: 'goldFind', name: 'Bolsa Fondas', icon: 'coin',
    perLevel: '+5% de ouro encontrado',
    baseCost: 1_800, costGrowth: 1.2,
  },
  {
    id: 'chestChance', name: 'Faro de Tesouro', icon: 'chest',
    perLevel: '+0,25% de chance de baú por nível',
    baseCost: 1_500, costGrowth: 1.22, maxLevel: 20, // teto +5%
  },
  {
    id: 'speed', name: 'Passos Leves', icon: 'map',
    perLevel: '+2% de velocidade de movimento',
    baseCost: 1_200, costGrowth: 1.17,
  },
];

export const UPGRADE_BY_ID: Record<string, UpgradeDef> = Object.fromEntries(
  UPGRADES.map((u) => [u.id, u]),
);

/** Custo do PRÓXIMO nível dado o nível atual. */
export function upgradeCost(def: UpgradeDef, level: number): number {
  if (def.costPower) return Math.round(def.baseCost * Math.pow(level + 1, def.costPower));
  return Math.round(def.baseCost * Math.pow(def.costGrowth, level));
}