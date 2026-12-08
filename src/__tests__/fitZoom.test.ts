import { describe, expect, it } from 'vitest';
import { fitZoom } from '../game/gameRef';

describe('fitZoom', () => {
  it('zoom inteiro em pixels do monitor', () => {
    expect(fitZoom(1004, 600, 1)).toBe(1); // 1.046 -> 1
    expect(fitZoom(2000, 800, 1)).toBe(2);
    expect(fitZoom(1004, 600, 1.25)).toBeCloseTo(0.8); // 1 px do monitor por px do jogo
    expect(fitZoom(480, 600, 1)).toBe(0.5); // janela menor que o jogo: encolhe
  });
});
