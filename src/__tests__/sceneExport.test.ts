// Ferramenta: exporta a cena da loja em PNG (4x) pra revisar a arte fora do jogo.
// Só roda com SHOP_PNG=<caminho.png> npx vitest run src/__tests__/sceneExport.test.ts
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { drawShopScene, SHOP_W, SHOP_H } from '../rogue/art/shopScene';

function png(w: number, h: number, rgba: Uint8ClampedArray): Buffer {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer): number => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer): Buffer => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

it.skipIf(!process.env.SHOP_PNG)('exporta a loja em PNG', () => {
  let data = new Uint8ClampedArray(SHOP_W * SHOP_H * 4);
  const ctx = { createImageData: (w: number, h: number) => ({ data: (data = new Uint8ClampedArray(w * h * 4)), width: w, height: h }), putImageData: () => {} } as unknown as CanvasRenderingContext2D;
  // SHOP_WALK=0,0.4,1 → um quadro por momento da entrada do vendedor, empilhados
  const walks = (process.env.SHOP_WALK ?? '1').split(',').map(Number);
  const k = Number(process.env.SHOP_SCALE ?? 4), W = SHOP_W * k, FH = SHOP_H * k, H = FH * walks.length;
  const out = new Uint8ClampedArray(W * H * 4);
  walks.forEach((walk, f) => {
    drawShopScene(ctx, 0.3, [], { walk });
    for (let y = 0; y < FH; y++) for (let x = 0; x < W; x++) {
      const s = (Math.floor(y / k) * SHOP_W + Math.floor(x / k)) * 4, d = ((y + f * FH) * W + x) * 4;
      const a = data[s + 3];
      out[d] = a ? data[s] : 0x1a; out[d + 1] = a ? data[s + 1] : 0x14; out[d + 2] = a ? data[s + 2] : 0x18; out[d + 3] = 255;
    }
  });
  writeFileSync(process.env.SHOP_PNG!, png(W, H, out));
});

// REST_PNG=<caminho.png> → cena do descanso (sem o herói, que é desenhado pelo palco)
it.skipIf(!process.env.REST_PNG)('exporta o descanso em PNG', async () => {
  const { drawRestScene, REST_W, REST_H } = await import('../rogue/art/restScene');
  let data = new Uint8ClampedArray(REST_W * REST_H * 4);
  const ctx = { createImageData: (w: number, h: number) => ({ data: (data = new Uint8ClampedArray(w * h * 4)), width: w, height: h }), putImageData: () => {}, fillRect: () => {} } as unknown as CanvasRenderingContext2D;
  drawRestScene(ctx, 0.7, { scrolls: ['#ff7a3d', '#8fd3ff'] });
  const k = Number(process.env.SHOP_SCALE ?? 4), W = REST_W * k, H = REST_H * k;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = (Math.floor(y / k) * REST_W + Math.floor(x / k)) * 4, d = (y * W + x) * 4;
    const a = data[s + 3]; // céu transparente: pinta o azul do fundo da página
    out[d] = a ? data[s] : 0x10; out[d + 1] = a ? data[s + 1] : 0x17; out[d + 2] = a ? data[s + 2] : 0x3f; out[d + 3] = 255;
  }
  writeFileSync(process.env.REST_PNG!, png(W, H, out));
});
