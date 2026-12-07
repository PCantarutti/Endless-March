// ─────────────────────────────────────────────────────────────────────────────
// Números de dano flutuantes. Cores/tamanho por tipo:
// hit (branco), crit (amarelo, maior), dodge ("ESQUIVOU", cinza),
// dot (roxo/verde), heal (verde), shield (azul).
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import type { DamageKind } from '../../core/events';

const STYLE: Record<DamageKind | 'heal', { color: string; size: number; prefix?: string }> = {
  hit: { color: '#ffffff', size: 10 },
  crit: { color: '#ffd23f', size: 14 },
  dodge: { color: '#9a8fb0', size: 8 },
  dot: { color: '#b55dd8', size: 8 },
  heal: { color: '#63c74d', size: 10 },
  shield: { color: '#7fe3ff', size: 8 },
};

export function floatText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  kind: DamageKind,
  big = false,
): void {
  const st = STYLE[kind] ?? STYLE.hit;
  const size = big ? st.size + 2 : st.size;
  const label =
    kind === 'dodge' ? 'ESQUIVOU'
    : kind === 'heal' ? `+${text}`
    : kind === 'shield' ? `[${text}]`
    : kind === 'crit' ? `${text}!`
    : String(text);

  const t = scene.add.text(x, y, label, {
    fontFamily: '"Press Start 2P", monospace',
    fontSize: `${size}px`,
    color: st.color,
    stroke: '#000000',
    strokeThickness: 3,
  }).setOrigin(0.5, 1).setDepth(1000);

  scene.tweens.add({
    targets: t,
    y: y - 34 - (big ? 10 : 0),
    alpha: 0,
    duration: 750,
    ease: 'Cubic.easeOut',
    onComplete: () => t.destroy(),
  });
}