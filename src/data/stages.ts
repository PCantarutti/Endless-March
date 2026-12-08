// ─────────────────────────────────────────────────────────────────────────────
// Tipos das fases. As fases são geradas em core/stageGen.ts (determinísticas):
// 15 fases por bioma; fases 1–14 terminam com um mini-chefe, a 15ª com o
// chefão do bioma.
// ─────────────────────────────────────────────────────────────────────────────

export interface WaveDef {
  /** isBoss = chefão do bioma; elite = mini-chefe do fim de fase */
  enemies: { typeId: string; isBoss?: boolean; elite?: boolean }[];
}

export interface StageDef {
  stage: number;
  biomeId: string;
  /** posição dentro do bioma (1..15) */
  local: number;
  waves: WaveDef[];
  /** fase do chefão (15ª do bioma) */
  isBoss: boolean;
  /** fase normal (termina com mini-chefe) */
  isElite: boolean;
  /** mapa infinito (fase além dos mapas padrão) */
  endless?: boolean;
}
