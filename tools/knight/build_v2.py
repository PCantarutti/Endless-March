"""
Cavaleiro v2: gera public/assets/hero_knight_v2.png (+ hero_portrait.png) a partir das
spritesheets de IA (fundo magenta, 4 frames 516x512) baixadas em zips em ~/Downloads.

  python tools/knight/build_v2.py        (precisa de Pillow, numpy e scipy)

Usa o recorte/alinhamento de tools/monsters/build.py. Escolhas (prévias no chat):
parado C, andar B, ataque A e B (alternam no jogo), morte B.
Saída: 20 frames FWxFH, pés na última linha, olhando p/ direita:
  0-3 parado, 4-7 andar, 8-11 ataque A, 12-15 ataque B, 16-19 morte.
A versão anterior (hero_knight.png, tools/knight/build.py) continua no repo.
"""
import os, sys
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.normpath(os.path.join(here, '..', '..'))
sys.path.insert(0, os.path.join(root, 'tools', 'monsters'))
import build as mb  # noqa: E402

BODY_H = 54  # altura do corpo em pixels de arte (x2 no manifesto = 108, mesma altura de antes)
# (zip, hash, frames de referência p/ altura/centro)
PARTS = [
    ('download (4).zip', 'd4ee6b27', [0, 1, 2, 3]),  # parado C
    ('download (1).zip', '5cfb5c3f', [0, 1, 2, 3]),  # andar B
    ('download (2).zip', '59ed5037', [0, 3]),        # ataque A
    ('download (2).zip', 'eeaa51ce', [0, 3]),        # ataque B
    ('download (3).zip', 'b955ff32', [0]),           # morte B (frame 0 = em pé)
]


def main():
    dl = os.path.join(os.path.expanduser('~'), 'Downloads')
    frames = []
    for z, h, ref in PARTS:
        src = mb.load_sheets([os.path.join(dl, z)])
        fr, _ = mb.normalize(mb.split(src[h]()), ref, BODY_H, False)
        frames += fr
    half = max(max(-ox, ox + im.width) for im, ox, _ in frames)
    FW, FH = 2 * half + 2, max(-oy for _, _, oy in frames)
    sheet = Image.new('RGBA', (FW * len(frames), FH))
    for i, (im, ox, oy) in enumerate(frames):
        sheet.alpha_composite(im.crop((0, 0, im.width, min(im.height, -oy))), (i * FW + FW // 2 + ox, FH + oy))
    sheet = mb.snap(sheet)
    out = os.path.join(root, 'public', 'assets')
    sheet.save(os.path.join(out, 'hero_knight_v2.png'))
    # retrato do inventário: frame 0 recortado no corpo
    f0 = sheet.crop((0, 0, FW, FH))
    f0.crop(f0.getbbox()).save(os.path.join(out, 'hero_portrait.png'))
    print('frame', FW, 'x', FH, '| frames', len(frames))


if __name__ == '__main__':
    main()
