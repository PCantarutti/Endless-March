"""Reconstrói pixel art fiel a partir de imagem de IA "falsa pixel art".

A IA desenha pixels grandes (~8-14 px de tela cada) com JPEG e bordas borradas.
Reduzir com resize mistura blocos vizinhos (cores intermediárias, contorno sujo).
Aqui:
  1. acha o passo e a fase da grade (energia das bordas entre blocos);
  2. cada célula vira 1 pixel: mediana do miolo da célula (fora da borda borrada);
  3. alfa binário pela maioria (fundo magenta ou alfa da imagem);
  4. quantize(): paleta enxuta (median cut) pra matar o ruído de JPEG.

Módulo: grid_sample(rgb, fg) -> (RGBA nativo, passo); quantize(rgba, n).
CLI:    python tools/pixelfix/regrid.py entrada saida.png [--scale 8] [--colors 24]
"""
import sys
import numpy as np
from PIL import Image


def edge_profile(rgb, axis):
    """Energia de borda entre colunas (axis=1) ou linhas (axis=0)."""
    d = np.abs(np.diff(rgb.astype(np.float64), axis=axis)).sum(-1)
    p = d.sum(axis=1 - axis)
    return np.clip(p - np.median(p), 0, None)


def _at(p, step, ph):
    # borda do diff i fica entre os pixels i e i+1
    idx = np.round(ph + np.arange(int(len(p) / step) + 1) * step - 0.5).astype(int)
    idx = idx[(idx >= 0) & (idx < len(p))]
    return p[idx].mean() if len(idx) >= 3 else 0.0


def _score(p, step, ph):
    """Borda nas linhas da grade menos a maior borda dentro das células (a 1/3, 1/2
    e 2/3). Passo 2x, 3x ou 4x o real põe essas posições em bordas de verdade e
    perde pontos; um passo menor que o real põe linhas no meio dos blocos."""
    return _at(p, step, ph) - max(_at(p, step, ph + step * f) for f in (1 / 3, 1 / 2, 2 / 3))


def find_phase(p, step):
    return max((_score(p, step, ph), ph) for ph in np.arange(0, step, 0.25))[1]


def find_step(profiles, lo=4.0, hi=16.0):
    """Passo que melhor explica as bordas de todos os perfis juntos (X e Y: pixel
    de arte é quadrado). hi=16 cobre as artes de IA daqui (5-12 px); passos muito
    grandes têm poucas linhas e pontuam por acaso."""
    def sc(s):
        return sum(max(_score(p, s, ph) for ph in np.arange(0, s, 0.5)) for p in profiles)
    return max((sc(s), s) for s in np.arange(lo, hi, 0.02))[1]


def grid_sample(rgb, fg, step=None):
    """rgb HxWx3, fg HxW bool (True = arte). Retorna (RGBA nativo uint8, passo, origem):
    o pixel nativo (j, i) cobre x de origem[0] + i*passo, y de origem[1] + j*passo."""
    work = np.where(fg[..., None], rgb, 0)
    px_, py_ = edge_profile(work, 1), edge_profile(work, 0)
    if step is None:
        step = find_step([px_, py_])
    ox, oy = find_phase(px_, step), find_phase(py_, step)
    H, W = fg.shape
    xs = np.arange(ox - step if ox > 0 else ox, W, step)
    ys = np.arange(oy - step if oy > 0 else oy, H, step)
    out = np.zeros((len(ys), len(xs), 4), np.uint8)
    rgbf = rgb.astype(np.float64)
    rows, cols = fg.any(1), fg.any(0)
    for j, y0 in enumerate(ys):
        a0, a1 = max(int(round(y0 + step * 0.25)), 0), min(int(round(y0 + step * 0.75)), H)
        if a1 <= a0 or not rows[a0:a1].any():  # célula parcial na borda ou linha vazia
            continue
        for i, x0 in enumerate(xs):
            b0, b1 = max(int(round(x0 + step * 0.25)), 0), min(int(round(x0 + step * 0.75)), W)
            if b1 <= b0 or not cols[b0:b1].any():
                continue
            m = fg[a0:a1, b0:b1]
            if m.mean() < 0.5:
                continue
            out[j, i, :3] = np.median(rgbf[a0:a1, b0:b1][m], axis=0)
            out[j, i, 3] = 255
    return out, step, (xs[0], ys[0])


def grid_confidence(im, step):
    """Quão "grade" é a imagem RGBA nesse passo: borda nas linhas / maior borda dentro
    das células (pior eixo). Pixel art limpa dá >10; IA reduzida/borrada fica perto de 1."""
    work = np.where(im[..., 3:] > 0, im[..., :3], 0)
    c = []
    for q in (edge_profile(work, 1), edge_profile(work, 0)):
        ph = find_phase(q, step)
        c.append(_at(q, step, ph) / max(max(_at(q, step, ph + step * f) for f in (1 / 3, 1 / 2, 2 / 3)), 1e-9))
    return min(c)


def sheet_step(images):
    """Passo comum de várias imagens RGBA da mesma folha (alfa = arte)."""
    prof = []
    for im in images:
        work = np.where(im[..., 3:] > 0, im[..., :3], 0)
        prof += [edge_profile(work, 1), edge_profile(work, 0)]
    return find_step(prof)


def render(nat, origin, step, x0, y0, k, W, H, ss=8):
    """Desenha a arte nativa numa grade de saída W x H com k px de saída por px da
    imagem de origem, a partir do ponto (x0, y0) da origem. Supersample ss x ss e média
    (caixa): é a imagem ideal naquela resolução, cada pixel de arte do mesmo tamanho.
    Alfa binário (silhueta dura)."""
    u = x0 + (np.arange(W * ss) + 0.5) / ss / k
    v = y0 + (np.arange(H * ss) + 0.5) / ss / k
    i = np.floor((u - origin[0]) / step).astype(int)
    j = np.floor((v - origin[1]) / step).astype(int)
    vi = (i >= 0) & (i < nat.shape[1]); vj = (j >= 0) & (j < nat.shape[0])
    big = nat[np.clip(j, 0, nat.shape[0] - 1)][:, np.clip(i, 0, nat.shape[1] - 1)].astype(np.float32)
    big[~vj] = 0; big[:, ~vi] = 0
    a = big[..., 3:] / 255
    pm = np.concatenate([big[..., :3] * a, a], -1).reshape(H, ss, W, ss, 4).mean((1, 3))
    al = pm[..., 3:]
    out = np.zeros((H, W, 4), np.uint8)
    out[..., :3] = np.clip(np.where(al > 0, pm[..., :3] / np.maximum(al, 1e-9), 0), 0, 255)
    out[..., 3] = (al[..., 0] >= 0.5) * 255
    return out


def quantize_many(arrs, n):
    """quantize() com uma paleta só para todas (frames de animação não piscam de cor)."""
    H = max(a.shape[0] for a in arrs)
    tall = np.concatenate([np.pad(a, ((0, H - a.shape[0]), (0, 0), (0, 0))) for a in arrs], 1)
    q = quantize(tall, n)
    out, x = [], 0
    for a in arrs:
        out.append(q[:a.shape[0], x:x + a.shape[1]].copy()); x += a.shape[1]
    return out


def quantize(a, n):
    """Paleta de até n cores nos pixels opacos (sem dither)."""
    op = a[..., 3] > 0
    if op.sum() == 0:
        return a
    px = Image.fromarray(a[op][None, :, :3].astype(np.uint8))
    q = px.quantize(min(n, int(op.sum())), method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    a = a.copy()
    a[op, :3] = np.asarray(q.convert('RGB'))[0]
    return a


def trim(a):
    ys, xs = np.where(a[..., 3] > 0)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1] if len(ys) else a


def magenta_bg(rgb):
    """Fundo magenta (#ff00ff com JPEG) das folhas de IA."""
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    return (r - g > 110) & (b - g > 110) & (abs(r - b) < 70)


if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    opt = lambda k, d: int(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d  # noqa: E731
    im = np.asarray(Image.open(src).convert('RGBA'))
    fg = (im[..., 3] > 127) & ~magenta_bg(im[..., :3])
    nat, step, _ = grid_sample(im[..., :3], fg)
    out = Image.fromarray(trim(quantize(nat, opt('--colors', 24))), 'RGBA')
    print(f'{src}: passo {step:.2f}px -> {out.width}x{out.height}')
    k = opt('--scale', 1)
    out.resize((out.width * k, out.height * k), Image.NEAREST).save(dst)
