"""
Cavaleiro v2: gera public/assets/heroes/knight.png (+ knight_portrait.png e a entrada em
src/assets/heroes.json) a partir das spritesheets de IA (fundo magenta, 4 frames 516x512)
baixadas em zips em ~/Downloads.

  python tools/knight/build_v2.py [--res 2] [--out pasta]     (Pillow, numpy, scipy)

--res: px da textura por unidade de arte (2 = 100%, 1.5 = 75%). --out: prévia (tela de dev).

Usa o recorte/alinhamento de tools/monsters/build.py. Escolhas (prévias no chat):
parado C, andar B, ataque A e B (alternam no jogo), morte B.
Saída: 20 frames FWxFH (res px por unidade de arte), pés na última linha, olhando p/ direita:
  0-3 parado, 4-7 andar, 8-11 ataque A, 12-15 ataque B, 16-19 morte.
A versão anterior (hero_knight.png, tools/knight/build.py) continua no repo.
"""
import json, os, sys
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


HERO_ID = 'knight'  # public/assets/heroes/<id>.png e src/assets/heroes.json


def main(res=mb.RES, out=None):
    """out: pasta de prévia (tela de dev dos heróis): grava lá e não mexe no jogo."""
    dl = os.path.join(os.path.expanduser('~'), 'Downloads')
    parts = []
    for z, h, ref in PARTS:
        src = mb.load_sheets([os.path.join(dl, z)])
        parts.append((mb.split(src[h]()), ref, False))
    # grade da IA reconstruída (ou redução por área) com res px por unidade de arte
    frames, _ = mb.regrid_sheets(parts, BODY_H, res)
    sheet, FW, FH = mb.compose(frames)
    dst = out or os.path.join(root, 'public', 'assets', 'heroes')
    os.makedirs(dst, exist_ok=True)
    mb.save_png(sheet, os.path.join(dst, f'{HERO_ID}.png'))
    # retrato do inventário: frame 0 recortado no corpo
    f0 = sheet.crop((0, 0, FW, FH))
    portrait = f0.crop(f0.getbbox())
    portrait.save(os.path.join(dst, f'{HERO_ID}_portrait.png'))
    meta = {'fw': FW, 'fh': FH, 'res': res, 'portrait': {'w': portrait.width, 'h': portrait.height}}
    if out:
        with open(os.path.join(out, f'{HERO_ID}.json'), 'w') as f:
            json.dump(meta, f, indent=1, sort_keys=True)
    else:
        path = os.path.join(root, 'src', 'assets', 'heroes.json')
        allh = json.load(open(path)) if os.path.exists(path) else {}
        allh[HERO_ID] = meta
        with open(path, 'w') as f:
            json.dump(allh, f, indent=1, sort_keys=True)
    print('frame', FW, 'x', FH, '| frames', len(frames), '| res', res)


if __name__ == '__main__':
    args = sys.argv[1:]
    res = float(args[args.index('--res') + 1]) if '--res' in args else mb.RES  # ex.: --res 1.5 = 75%
    main(res, args[args.index('--out') + 1] if '--out' in args else None)
