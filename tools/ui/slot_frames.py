"""Molduras de slot (inventário/equipamento) em pixel art 32x32, uma por raridade.

Saída: src/assets/ui/slot_<raridade>.png (o Vite empacota via url() no CSS).
Usadas como border-image 9-slice (slice 4, escala 2x): a borda fina mantém o
desenho e o centro (fundo com brilho suave) estica.

Estilo suave: borda fina (contorno escuro · linha da raridade com luz em
cima/esquerda · linha escura da raridade · sombra interna) e fundo tingido
pela raridade, mais claro no meio (degradê em 5 tons, sem serrilhado).

Rodar: python tools/ui/slot_frames.py
"""
from pathlib import Path
from PIL import Image

S = 32
OL = (10, 7, 6)
OUT = Path(__file__).resolve().parents[2] / 'src' / 'assets' / 'ui'

# (escuro, base, claro, brilho, fundo)
PALETTES = {
    'empty':     ('#2a221e', '#3d332d', '#4f433b', '#5e5047', '#1a1411'),
    'common':    ('#3f3a36', '#8a847e', '#b5b0aa', '#e6e1da', '#2a2522'),
    'uncommon':  ('#1f4a1b', '#4fae3e', '#7fd96a', '#c4f5a8', '#16301a'),
    'rare':      ('#183a6e', '#3584e0', '#6cb6ff', '#b4dcff', '#13233f'),
    'epic':      ('#3e1a55', '#9a4cc4', '#c987e6', '#ecc2ff', '#2a1438'),
    'legendary': ('#5a2a08', '#e07f2a', '#ffb066', '#ffe48f', '#3a1f0c'),
}


def rgb(h: str) -> tuple[int, int, int]:
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def shade(c, k):
    return tuple(max(0, min(255, round(v * k))) for v in c)


def mix(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def frame(name: str) -> Image.Image:
    dark, base, light, hi, bg = map(rgb, PALETTES[name])
    im = Image.new('RGBA', (S, S))
    px = im.load()

    # fundo: degradê radial suave (cantos escuros → meio claro), em 5 tons
    edge, mid = shade(bg, 0.7), mix(bg, dark, 0.55)
    c = (S - 1) / 2
    for y in range(S):
        for x in range(S):
            d = ((x - c) ** 2 + ((y - c) * 1.15) ** 2) ** 0.5 / (c * 1.25)  # circular, achatado em cima
            t = round((1 - min(1, d)) * 4) / 4
            px[x, y] = mix(edge, mid, t) + (255,)

    def ring(d, top_left, bottom_right):
        for i in range(d, S - d):
            px[i, d] = top_left + (255,)
            px[d, i] = top_left + (255,)
            px[i, S - 1 - d] = bottom_right + (255,)
            px[S - 1 - d, i] = bottom_right + (255,)

    ring(0, OL, OL)
    ring(1, light, base)              # linha da raridade, luz em cima/esquerda
    ring(2, dark, shade(dark, 0.8))   # linha escura da raridade
    # sombra interna só em cima/esquerda (fundo levemente rebaixado)
    for i in range(3, S - 3):
        px[i, 3] = shade(edge, 0.6) + (255,)
        px[3, i] = shade(edge, 0.6) + (255,)

    # cantos arredondados de 1px e brilho no canto de cima/esquerda
    for x, y in ((1, 1), (S - 2, 1), (1, S - 2), (S - 2, S - 2)):
        px[x, y] = OL + (255,)
    px[2, 1] = hi + (255,)
    px[1, 2] = hi + (255,)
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
