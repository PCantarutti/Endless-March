// ─────────────────────────────────────────────────────────────────────────────
// Habilidades do herói: disparam sozinhas quando o cooldown zera e há alvo.
// Desbloqueadas por nível (unlockLevel). Itens poderão conceder outras (Etapa 5).
// ─────────────────────────────────────────────────────────────────────────────

export interface AbilityDef {
  id: string;
  name: string;
  /** nível mínimo para desbloquear */
  unlockLevel: number;
  /** cooldown em segundos */
  cooldown: number;
  /** 'damage': golpe único; 'aoe': pega todos os inimigos */
  kind: 'damage' | 'aoe';
  /** multiplicador do dano base */
  multiplier: number;
  /** efeito附加 (opcional) */
  stun?: number;
  /** cor do placeholder de VFX */
  vfxColor: string;
}

export const ABILITIES: Record<string, AbilityDef> = {
  power_strike: {
    id: 'power_strike', name: 'Golpe Poderoso',
    unlockLevel: 1, cooldown: 6, kind: 'damage', multiplier: 2.2,
    vfxColor: '#ffcc33',
  },
  whirlwind: {
    id: 'whirlwind', name: 'Redemoinho',
    unlockLevel: 3, cooldown: 10, kind: 'aoe', multiplier: 1.4,
    vfxColor: '#66ccff',
  },
  execute: {
    id: 'execute', name: 'Execução',
    unlockLevel: 6, cooldown: 14, kind: 'damage', multiplier: 3.5,
    stun: 1.5, vfxColor: '#ff5544',
  },
};