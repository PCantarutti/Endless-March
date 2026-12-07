// ─────────────────────────────────────────────────────────────────────────────
// Referência global ao core para a cena Phaser acessar.
// (Phaser não-passa data para a primeira cena; o core vive aqui.)
// ─────────────────────────────────────────────────────────────────────────────

import type { GameCore } from '../core/GameCore';

export const gameRef: { core: GameCore | null } = { core: null };