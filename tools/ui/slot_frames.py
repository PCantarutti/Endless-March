"""Molduras de slot (inventário/equipamento) em pixel art 32x32, uma por raridade.

Saída: src/assets/ui/slot_<raridade>.png (o Vite empacota via url() no CSS). Usadas no CSS como border-image
9-slice (slice 6, escala 2x): os 6px de cada borda e os cantos mantêm o
desenho; o centro (fundo rebaixado) estica.

Camadas da borda, de fora para dentro (luz vindo de cima/esquerda):
  0 contorno escuro · 1 chanfro externo (claro em cima/esq., escuro embaixo/dir.)
  2 faixa na cor da raridade · 3 chanfro interno invertido (cavidade)
  4 contorno interno · 5 sombra do fundo rebaixado (só em cima/esq.)
Cantos: placa 6x6 com rebite 3x3 iluminado.

Rodar: python tools/ui/slot_frames.py
"""
from pathlib import Path
from PIL import Image

S = 32
OL = (10, 7, 6)
OUT = Path(__file__).resolve().parents[2] / 'src' / 'assets' / 'ui'

# (escuro, base, claro, brilho, fundo rebaixado)
PALETTES = {
    'empty':     ('#1e1815', '#3a302a', '#4f433b', '#66584d', '#17110e'),
    'common':    ('#3a3633', '#6f6a65', '#a5a09a', '#e6e1da', '#221d1b'),
    'uncommon':  ('#1d4a1a', '#3f8f34', '#63c74d', '#c4f5a8', '#13240f'),
    'rare':      ('#173a70', '#2b6fc4', '#3c9cff', '#b4dcff', '#0f1a2e'),
    'epic':      ('#3e1a55', '#7c3aa3', '#b55dd8', '#ecc2ff', '#1f0f2a'),
    'legendary': ('#5a2a08', '#b8621c', '#ff9a3d', '#ffe48f', '#2a1608'),
}


def rgb(h: str) -> tuple[int, int, int]:
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def shade(c, k):
    return tuple(max(0, min(255, round(v * k))) for v in c)


def frame(name: str) -> Image.Image:
    dark, base, light, hi, recess = map(rgb, PALETTES[name])
    im = Image.new('RGBA', (S, S), recess + (255,))
    px = im.load()

    def ring(d, top_left, bottom_right):
        """anel a d px da borda; topo/esquerda numa cor, base/direita noutra"""
        for i in range(d, S - d):
            px[i, d] = top_left + (255,)
            px[d, i] = top_left + (255,)
            px[i, S - 1 - d] = bottom_right + (255,)
            px[S - 1 - d, i] = bottom_right + (255,)

    ring(0, OL, OL)
    ring(1, light, dark)          # chanfro externo
    ring(2, base, base)           # faixa da raridade
    ring(3, dark, light)          # chanfro interno (cavidade)
    ring(4, OL, OL)               # contorno interno
    ring(5, shade(recess, 0.55), recess)  # sombra do rebaixo

    # brilho no topo da faixa (reflexo do metal), fora dos cantos
    for i in range(7, S - 7):
        px[i, 2] = shade(base, 1.18) + (255,)

    # cantos: placa 6x6 + rebite 3x3 (luz sempre de cima/esquerda)
    plate = shade(dark, 0.85)
    for cx, cy in ((0, 0), (S - 6, 0), (0, S - 6), (S - 6, S - 6)):
        for y in range(6):
            for x in range(6):
                edge = x in (0, 5) or y in (0, 5)
                px[cx + x, cy + y] = (OL if edge else plate) + (255,)
        rv = [(hi, light, base), (light, base, dark), (base, dark, shade(dark, 0.6))]
        for y in range(3):
            for x in range(3):
                px[cx + 1 + x + (1 if cx else 0), cy + 1 + y + (1 if cy else 0)] = rv[y][x] + (255,)
    return im


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in PALETTES:
        frame(name).save(OUT / f'slot_{name}.png')
        print('ok', OUT / f'slot_{name}.png')
    # folha de prévia ampliada (não usada no jogo)
    prev = Image.new('RGBA', (S * len(PALETTES) * 4 + 4 * (len(PALETTES) + 1), S * 4 + 8), (27, 20, 17, 255))
    for i, name in enumerate(PALETTES):
        prev.paste(frame(name).resize((S * 4, S * 4), Image.NEAREST), (4 + i * (S * 4 + 4), 4))
    prev.save(Path(__file__).with_name('slot_frames_preview.png'))
