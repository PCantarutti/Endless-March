"""Reconstrói os sprites de item na grade nativa da arte de IA (fiel, sem borrão).

  python tools/items/regrid_items.py [pasta_folhas] [--preview] [--only <set>_<tipo>] [--out pasta]

Pasta padrão: ~/Downloads/Assets (folhas "<Tipo>_<Tipo>_<Tipo> (1|2).jpg", fundo magenta,
8 colunas = sets, 3 linhas = tipos). Cada folha é uma grade uniforme de pixels de arte
(~11.47 px de tela cada); tools/pixelfix/regrid.py acha a grade e lê 1 cor por célula.

Saída: public/assets/items/<set>_<tipo>.png, quadrado, arte centrada com 4% de margem
(mesmo enquadramento do slice_items.py antigo, então os ajustes de itemData.json valem),
ampliada x SCALE por vizinho mais próximo. O CSS reduz com suavização (.item-art): cada
pixel de arte sai do mesmo tamanho em qualquer tela, sem colunas repetidas.
--preview grava tools/items/regrid_preview.png (antes x depois).
"""
import glob, os, sys, unicodedata
import numpy as np
from PIL import Image
from scipy import ndimage

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.normpath(os.path.join(here, '..', '..'))
sys.path.insert(0, os.path.join(root, 'tools', 'pixelfix'))
from regrid import grid_sample, magenta_bg, quantize  # noqa: E402

args = sys.argv[1:]


def opt(name):
    if name not in args:
        return None
    i = args.index(name); v = args[i + 1]; del args[i:i + 2]
    return v


ONLY = opt('--only')  # ex.: --only andarilho_espada (só a folha desse item é lida)
OUT = opt('--out') or os.path.join(root, 'public', 'assets', 'items')  # --out: pasta de prévia
args = [a for a in args if not a.startswith('--')]
SRC = args[0] if args else os.path.join(os.path.expanduser('~'), 'Downloads', 'Assets')
SCALE = 8
COLORS = 24  # paleta por item: mata o ruído de JPEG sem perder brilho
COLS, ROWS = 8, 3
GROUPS = {'A': ['andarilho', 'ferro', 'real', 'silvestre', 'solar', 'glacial', 'magma', 'vazio'],
          'B': ['osso', 'coral', 'celestial', 'astral', 'peste', 'tempestade', 'sangue', 'bronze']}
# folha (1|2) que traz o grupo A de cada tipo; a outra traz o B
A_SHEET = {'anel': '1', 'amuleto': '1', 'bracelete': '1', 'arco': '1', 'cajado': '1', 'capuz': '1',
           'armadura': '2', 'flecha': '2', 'escudo': '2', 'cotadeferro': '2', 'tunica': '2', 'luvas': '2',
           'elmo': '1', 'diadema': '1', 'colete': '1', 'espada': '2', 'machado': '2', 'adaga': '2',
           'grimorio': '1', 'cinto': '1', 'canivete': '1', 'manoplas': '2', 'botas': '2', 'grevas': '2'}
FILE_TYPE = {'cotadeferro': 'cota'}


def norm(s):
    return unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()


def groups(vals, k):
    """Agrupa valores em k faixas pelos k-1 maiores vãos (folhas não são igualmente espaçadas)."""
    v = sorted(vals)
    gaps = sorted(range(len(v) - 1), key=lambda j: v[j + 1] - v[j])[-(k - 1):]
    cuts = sorted((v[j] + v[j + 1]) / 2 for j in gaps)
    return lambda x: sum(x > c for c in cuts)


def slice_sheet(nat):
    """nat: folha nativa RGBA. Retorna {(col,row): RGBA recortado}."""
    fg = nat[..., 3] > 0
    # itens encostados: erode até separar os "núcleos" (4-conexo já separa toque na diagonal)
    for erode in range(4):
        core = ndimage.binary_erosion(fg, iterations=erode) if erode else fg
        lab, n = ndimage.label(core)
        sizes = ndimage.sum(core, lab, range(1, n + 1))
        coms = ndimage.center_of_mass(core, lab, range(1, n + 1))
        big = [(i, cy, cx) for i, (sz, (cy, cx)) in enumerate(zip(sizes, coms), 1) if sz >= 12]
        rowOf = groups([cy for _, cy, _ in big], ROWS)
        cell = {}
        for i, cy, cx in big:
            row = rowOf(cy)
            col = groups([x for _, y, x in big if rowOf(y) == row], COLS)(cx)
            cell.setdefault((col, row), []).append(i)
        if len(cell) == COLS * ROWS:
            break
    # cada pixel volta ao núcleo mais próximo; migalhas (< 12 px, brilhos soltos)
    # a até 2 px de um item vão para ele, mais longe é ruído do vizinho
    owner = np.zeros_like(lab)
    for k, ids in enumerate(cell.values(), 1):
        owner[np.isin(lab, ids)] = k
    dist, (iy, ix) = ndimage.distance_transform_edt(owner == 0, return_indices=True)
    owner = np.where(fg & (dist <= 2 + erode), owner[iy, ix], 0)
    out = {}
    for k, key in enumerate(cell, 1):
        m = owner == k
        ys, xs = np.where(m)
        crop = np.where(m[..., None], nat, 0)[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        out[key] = crop.astype(np.uint8)
    return out


def frame(art):
    """Quadrado centrado com 4% de margem (enquadramento do slicer antigo)."""
    h, w = art.shape[:2]
    s = max(h, w)
    pad = max(1, round(s * 0.04))
    S = s + 2 * pad
    sq = np.zeros((S, S, 4), np.uint8)
    oy, ox = (S - h) // 2, (S - w) // 2
    sq[oy:oy + h, ox:ox + w] = art
    return sq


def names_in(types, sheet):
    """Arquivos (sem .png) que saem da folha <tipos> (<sheet>)."""
    out = set()
    for t in types:
        grp = 'A' if A_SHEET[t] == sheet else 'B'
        out |= {f'{s}_{FILE_TYPE.get(t, t)}' for s in GROUPS[grp]}
    return out


def main():
    preview = []
    done = 0
    for path in sorted(glob.glob(os.path.join(SRC, '*.jpg'))):
        name = norm(os.path.basename(path))
        types = name.split(' ')[0].split('_')
        sheet = name.split('(')[1][0]
        if ONLY and ONLY not in names_in(types, sheet):
            continue
        a = np.asarray(Image.open(path).convert('RGB'))
        nat, step, _ = grid_sample(a, ~magenta_bg(a))
        items = slice_sheet(nat)
        if len(items) != COLS * ROWS:
            print(f'!! {os.path.basename(path)}: {len(items)} itens (esperado {COLS * ROWS}), pulando')
            continue
        for (col, row), art in items.items():
            t = types[row]
            grp = 'A' if A_SHEET[t] == sheet else 'B'
            fn = f'{GROUPS[grp][col]}_{FILE_TYPE.get(t, t)}.png'
            if ONLY and fn != ONLY + '.png':
                continue
            sq = frame(quantize(art, COLORS))
            dst = os.path.join(OUT, fn)
            if '--preview' in sys.argv and os.path.exists(dst) and len(preview) < 48:
                preview.append((Image.open(dst).convert('RGBA'), sq))
            Image.fromarray(sq, 'RGBA').resize((sq.shape[1] * SCALE, sq.shape[0] * SCALE), Image.NEAREST).save(dst, optimize=True)
            done += 1
        print(f'{os.path.basename(path)}: passo {step:.2f}px, nativo {nat.shape[1]}x{nat.shape[0]}')
    print(done, 'sprites ->', OUT)
    if preview:
        C = 192
        sheet = Image.new('RGBA', (C * 2 * 8, C * ((len(preview) + 7) // 8)), (40, 36, 52, 255))
        for k, (old, new) in enumerate(preview):
            x, y = (k % 8) * C * 2, (k // 8) * C
            sheet.alpha_composite(old.resize((C, C), Image.NEAREST), (x, y))
            sheet.alpha_composite(Image.fromarray(new).resize((C, C), Image.NEAREST), (x + C, y))
        sheet.save(os.path.join(here, 'regrid_preview.png'))


if __name__ == '__main__':
    main()
