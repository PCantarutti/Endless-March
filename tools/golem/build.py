"""
Golem de Pedra: recorta os quadros da arte original para tools/monsters/build.py,
que reconstrói a pixel art e gera public/assets/monsters/rock_golem.png (+ monsters.json).

  python tools/monsters/build.py --only rock_golem [--res 1.5]

src_walk.webp: linha de cima = andando (4 frames).
src_slam.jpg:  golpe no chão (4 frames: ergue, desce, impacto, guarda).
Cada golem é separado pelo contorno (fundo branco vira transparente). parts() devolve
os quadros no formato de split() dos monstros: cada um num quadro do mesmo tamanho,
tronco no centro e pé na última linha. Saída final: 8 frames, 0-3 walk, 4-7 slam
(índices/fps em src/assets/manifest.ts, GOLEM_ANIMS).
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as nd

here = os.path.dirname(os.path.abspath(__file__))
BODY_H = 48  # altura do golem em pé, em unidades de arte (escala 2 no manifesto = 96 px, como antes)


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


def frames_of(found):
    """Põe cada recorte num quadro comum: tronco no centro, pé na última linha."""
    W = 2 * int(max(max(cx, img.width - cx) for img, cx, _ in found)) + 4
    H = max(h for *_, h in found)
    out = []
    for img, cx, h in found:
        c = np.zeros((H, W, 4), np.uint8)
        x0, y0 = int(round(W / 2 - cx)), H - img.height
        c[y0:y0 + img.height, x0:x0 + img.width] = np.asarray(img)
        out.append(c)
    return out


def parts():
    """[(frames, ref_idx, flip)] para tools/monsters/build.py (regrid_sheets).
    Altura de referência: golem em pé (média da caminhada; guarda no slam)."""
    walk = extract('src_walk.webp', 4, ybox=(80, 480), no_shadow=True)  # abaixo do título "ANDANDO"
    slam = extract('src_slam.jpg', 4)
    return [(frames_of(walk), [0, 1, 2, 3], False), (frames_of(slam), [3], False)]


if __name__ == '__main__':
    print('use: python tools/monsters/build.py --only rock_golem')
