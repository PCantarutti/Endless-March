// ─────────────────────────────────────────────────────────────────────────────
// Laboratório de VFX (ferramenta de DEV): uma fase especial (900) com UM
// inimigo de cada tipo de ataque, para validar projéteis, anéis, escudos,
// explosões e specials de chefão. Não é conteúdo do jogo: só existe para o
// desenvolvedor abrir com `window.vfxLab()` no console (só em build DEV).
// ─────────────────────────────────────────────────────────────────────────────

export const VFX_LAB_STAGE = 900;

/** Um de cada AttackKind + o chefão Rei Goblin (specials) na cauda. */
export const VFX_LAB_ROSTER: ReadonlyArray<string> = [
  'bandit',            // melee
  'dark_acolyte',      // ranged (bolt cinza)
  'sand_wizard',       // ranged (bolt cinza, mais rápido)
  'frost_shard',       // chill ranged (bolt azul-gelo)
  'frost_mage',        // chill ranged (bolt azul)
  'imp',               // burn ranged (bolt laranja)
  'rot_mushroom',      // poison melee
  'ghoul',             // bleed melee
  'wraith_knight',     // aoe (anel expansivo + shake)
  'rock_golem',        // shield
  'star_elemental',    // stun
  'lava_slime',        // deathExplode (anel + explosão)
  'boss_goblin_king',  // chefão: aoe + specials (slam/summon/enrage)
];