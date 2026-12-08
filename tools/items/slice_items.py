"""Recorta os sprites de item das folhas (8 colunas = sets, 3 linhas = tipos).
Uso: python -I slice.py <pasta_assets> <pasta_saida> [--sheet]
Cada componente conexo (não-magenta) vai para a célula do seu centróide, então
um item que invade a célula vizinha não leva pedaço do outro."""
import sys, os, glob, unicodedata, json
import numpy as np
from PIL import Image
from scipy import ndimage

SRC, OUT = sys.argv[1], sys.argv[2]
SHEET = '--sheet' in sys.argv
SIZE = 64
COLS, ROWS = 8, 3
os.makedirs(OUT, exist_ok=True)

def norm(s):
    return unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()

def bg_mask(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (r - g > 110) & (b - g > 110) & (abs(r - b) < 70)

report = {}
for path in sorted(glob.glob(os.path.join(SRC, '*.jpg'))):
    name = norm(os.path.basename(path))  # ex: espada_machado_adaga (1).jpg
    types = name.split(' ')[0].split('_')
    sheet = name.split('(')[1][0]
    a = np.array(Image.open(path).convert('RGB')).astype(int)
    H, W = a.shape[:2]
    fg = ~bg_mask(a)
    fg = ndimage.binary_opening(fg, iterations=1)  # tira ruído de jpeg
    # itens que se encostam: erode para separar os "núcleos", depois cada
    # pixel do item volta para o núcleo mais próximo
    core = ndimage.binary_erosion(fg, iterations=10)
    clab, cn = ndimage.label(core)
    csz = ndimage.sum(core, clab, range(1, cn + 1))
    for i, sz in enumerate(csz, start=1):
        if sz < 400:
            clab[clab == i] = 0
    _, (iy, ix) = ndimage.distance_transform_edt(clab == 0, return_indices=True)
    lab = np.where(fg, clab[iy, ix], 0)
    n = int(lab.max())
    sizes = ndimage.sum(fg, lab, range(1, n + 1))
    coms = ndimage.center_of_mass(fg, lab, range(1, n + 1))
    # linhas/colunas: agrupa os centróides pelos maiores vãos (as folhas não
    # são igualmente espaçadas)
    items = [(i, cy, cx) for i, (sz, (cy, cx)) in enumerate(zip(sizes, coms), start=1) if sz >= 40]
    def groups(vals, k):
        v = sorted(vals)
        gaps = sorted(range(len(v) - 1), key=lambda j: v[j + 1] - v[j])[-(k - 1):]
        cuts = sorted((v[j] + v[j + 1]) / 2 for j in gaps)
        return lambda x: sum(x > c for c in cuts)
    rowOf = groups([cy for _, cy, _ in items], ROWS)
    cell = {}
    for i, cy, cx in items:
        row = rowOf(cy)
        rowxs = [x for _, y, x in items if rowOf(y) == row]
        col = groups(rowxs, COLS)(cx)
        cell.setdefault((col, row), []).append(i)
    for (col, row), ids in cell.items():
        m = np.isin(lab, ids)
        # fecha buracos internos (pixels magenta presos dentro do item não existem: são fundo)
        ys, xs = np.where(m)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        crop = a[y0:y1, x0:x1].astype(np.float64)
        mk = m[y0:y1, x0:x1].astype(np.float64)
        # quadrado centralizado
        h, w = mk.shape
        s = max(h, w)
        pad = int(s * 0.04)
        S = s + 2 * pad
        rgb = np.zeros((S, S, 3)); al = np.zeros((S, S))
        oy, ox = (S - h) // 2, (S - w) // 2
        rgb[oy:oy + h, ox:ox + w] = crop * mk[..., None]
        al[oy:oy + h, ox:ox + w] = mk
        # reduz por área (premultiplicado) e binariza o alfa: pixel art nítida
        k = S / SIZE
        ri = Image.fromarray(np.uint8(np.clip(rgb, 0, 255)))
        ai = Image.fromarray(np.uint8(al * 255))
        ri = np.array(ri.resize((SIZE, SIZE), Image.BOX)).astype(np.float64)
        ai = np.array(ai.resize((SIZE, SIZE), Image.BOX)).astype(np.float64) / 255
        keep = ai >= 0.5
        col_rgb = np.where(ai[..., None] > 0, ri / np.maximum(ai[..., None], 1e-6), 0)
        outa = np.dstack([np.clip(col_rgb, 0, 255), keep * 255]).astype(np.uint8)
        fn = f's{sheet}c{col}_{types[row]}.png'
        Image.fromarray(outa, 'RGBA').save(os.path.join(OUT, fn))
        report[fn] = [int(x0), int(y0), int(x1), int(y1), len(ids)]
    if SHEET:
        pass
print(len(report), 'sprites')
json.dump(report, open(os.path.join(OUT, '_report.json'), 'w'), indent=0)

# Depois do recorte, renomeie s<folha>c<coluna>_<tipo>.png para <set>_<tipo>.png
# (public/assets/items). As colunas são os sets; cada arquivo traz um dos grupos:
#   A = andarilho, ferro, real, silvestre, solar, glacial, magma, vazio
#   B = osso, coral, celestial, astral, peste, tempestade, sangue, bronze
# Folha do grupo A por tipo ("cotadeferro" vira "cota"):
A_SHEET = {'anel': '1', 'amuleto': '1', 'bracelete': '1', 'arco': '1', 'cajado': '1', 'capuz': '1',
           'armadura': '2', 'flecha': '2', 'escudo': '2', 'cotadeferro': '2', 'tunica': '2', 'luvas': '2',
           'elmo': '1', 'diadema': '1', 'colete': '1', 'espada': '2', 'machado': '2', 'adaga': '2',
           'grimorio': '1', 'cinto': '1', 'canivete': '1', 'manoplas': '2', 'botas': '2', 'grevas': '2'}
