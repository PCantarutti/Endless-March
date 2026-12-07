"""
Gera public/assets/enemy_rock_golem.png a partir da arte original.

  python tools/golem/build.py        (precisa de Pillow, numpy e scipy)

src_walk.webp: linha de cima = andando (4 frames).
src_slam.jpg:  golpe no chão (4 frames: ergue, desce, impacto, guarda).
Cada golem é separado pelo contorno (fundo branco vira transparente), as duas
artes são normalizadas para a mesma altura de corpo e todos os frames são
alinhados pelos pés + centro do tronco. Saída: 8 frames FWxFH lado a lado:
0-3 walk, 4-7 slam. Índices/fps ficam no manifesto (src/assets/manifest.ts).
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as nd

here = os.path.dirname(os.path.abspath(__file__))
BODY_H = 96          # altura do golem em pé no frame final (px)
FW, FH = 128, 144    # frame final (espaço p/ braços erguidos e poeira)


def extract(path, n, ybox=None, no_shadow=False):
    """Devolve [(rgba_crop, torso_cx, height)] dos n maiores golems, da esquerda p/ direita."""
    im = Image.open(os.path.join(here, path)).convert('RGB')
    if ybox: im = im.crop((0, ybox[0], im.width, ybox[1]))
    a = np.asarray(im)
    mask = a.min(axis=2) < 215
    lab, cnt = nd.label(nd.binary_dilation(mask, iterations=4))
    sl = nd.find_objects(lab)
    sizes = nd.sum(mask, lab, range(1, cnt + 1))
    main = sorted(np.argsort(sizes)[-n:], key=lambda i: sl[i][1].start)
    cent = [(sl[i][1].start + sl[i][1].stop) / 2 for i in main]
    # cada pedaço solto (poeira, traço de golpe) vai p/ o golem mais próximo
    owner = np.array([0] + [int(np.argmin([abs((s[1].start + s[1].stop) / 2 - c) for c in cent])) for s in sl])
    out = []
    for f in range(n):
        m = mask & (owner[lab] == f) & (lab > 0)
        if no_shadow:
            # sombra no chão: faixa de baixo, cinza azulado (b > r); a pedra é quente (r >= b)
            ys, _ = np.where(m)
            rows = np.arange(a.shape[0])[:, None] >= ys.max() - 0.08 * (ys.max() - ys.min())
            m &= ~(rows & (a[..., 2].astype(int) >= a[..., 0] - 3) & (a.min(axis=2) > 75))  # contorno escuro do pé fica
            m = nd.binary_opening(m, iterations=1) | (m & ~rows)  # tira pontinhos soltos
        ys, xs = np.where(m)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        rgba = np.zeros((y1 - y0, x1 - x0, 4), np.uint8)
        rgba[..., :3] = a[y0:y1, x0:x1]
        rgba[..., 3] = m[y0:y1, x0:x1] * 255
        torso = xs[ys < (y0 + y1) / 2].mean() - x0
        out.append((Image.fromarray(rgba), torso, y1 - y0))
    return out


def place(frames, ref_h):
    k = BODY_H / ref_h
    res = []
    for img, cx, _ in frames:
        w, h = max(1, round(img.width * k)), max(1, round(img.height * k))
        small = np.asarray(img.resize((w, h), Image.BOX)).copy()
        small[..., 3] = np.where(small[..., 3] > 110, 255, 0)  # pixel art: alpha binário
        c = Image.new('RGBA', (FW, FH))
        c.alpha_composite(Image.fromarray(small), (int(FW / 2 - cx * k), FH - h))
        res.append(c)
    return res


walk = extract('src_walk.webp', 4, ybox=(80, 480), no_shadow=True)  # abaixo do título "ANDANDO"
slam = extract('src_slam.jpg', 4)
# altura de referência = golem em pé (média da caminhada; guarda no slam).
frames = place(walk, np.mean([h for *_, h in walk])) + place(slam, slam[3][2])

sheet = Image.new('RGBA', (FW * len(frames), FH))
for i, f in enumerate(frames): sheet.alpha_composite(f, (i * FW, 0))
dst = os.path.normpath(os.path.join(here, '..', '..', 'public', 'assets', 'enemy_rock_golem.png'))
sheet.save(dst)
print('ok ->', dst, sheet.size)
