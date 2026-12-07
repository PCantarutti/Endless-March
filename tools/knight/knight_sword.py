"""
Braço + espada do cavaleiro como peça articulada (usado por 5_frames.py).

- Separa da arte: braço (G), cotoveleira (I), antebraço (M), mão (c,g,Z) e a
  espada (lâmina d+i, guarda W, pomo e). A ombreira (B) fica presa ao ombro.
- Reconstrói o que fica atrás: capa vermelha com dobras (lado do braço);
  atrás da lâmina usa o quadril/escudo da arte de referência sem espada (hips_ref.jpg).
- arm_layer(A, T): gira o braço A graus em torno do ombro e a espada até o
  ângulo total T (punho = T - A), numa única reamostragem RotSprite (8x).
  Graus positivos = anti-horário na tela; espada em repouso aponta p/ direita (0°).
"""
import numpy as np, math

g = np.load('knight/idx_clean.npy'); comp = np.load('knight/comp.npy'); H, W = g.shape
SYM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

def comps(chs):
    m = np.zeros(g.shape, bool)
    for ch in chs: m |= comp == SYM.index(ch)
    return m

def ring(m):
    """Pixels de contorno encostados (8-viz.) na máscara."""
    o = np.zeros_like(m)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            o |= np.roll(np.roll(m, dy, 0), dx, 1)
    return o & (g == -1) & ~m

SWORD_C = comps('diWe')
ARM_C = comps('GIMcgZ')
MOVING = SWORD_C | ARM_C
SHOULDER = (11.0, 25.0)      # junta do braço sob a ombreira
HAND = (9.5, 43.5)           # centro da mão (pivô do punho)
TIP = (49.0, 46.0)           # ponta da lâmina

# contorno que só pertence às peças móveis sai junto; contorno que também
# encosta em peça que fica (ombreira, tronco, capa) continua na base
kept_col = (g >= 0) & ~MOVING
def touches(mask, y, x):
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        b, a = y + dy, x + dx
        if 0 <= b < H and 0 <= a < W and mask[b, a]: return True
    return False
REMOVE = MOVING.copy()
for y, x in zip(*np.where(ring(MOVING))):
    if not touches(kept_col, y, x): REMOVE[y, x] = True

# ── base sem braço/espada ────────────────────────────────────────────────────
base = g.copy()
def cape_edge(y): return 8 - (y - 25) * 5 / 20   # borda externa da capa atrás do braço
def rim(y): return 39 + max(0, (y - 38)) * 8 / 15
for y, x in zip(*np.where(REMOVE)):
    row = g[y]
    right = (row[x + 1:] != -2) & ~REMOVE[y, x + 1:]
    if x <= 13:                                  # lado do braço: capa
        if y < 25 or x < cape_edge(y) or not right.any():
            base[y, x] = -2; continue
        fold = (x + y // 3) % 5
        base[y, x] = 0 if (fold == 0 or x >= 12) else 4
        continue
    left = (row[:x] != -2) & ~REMOVE[y, :x]
    if not (left.any() or x <= 17) or not right.any():
        base[y, x] = -2; continue
    r = rim(y)
    if x >= r + 1:   base[y, x] = 12 if x < r + 2 else (3 if x < r + 4 else 1)   # escudo
    elif x >= r:     base[y, x] = -1
    elif x <= 17:    base[y, x] = 0 if y >= 45 else 1                            # flanco
    else:
        band = (y - 39) % 4                                                      # faldas
        if band == 0: base[y, x] = -1
        elif band == 1: base[y, x] = 11 if x < 28 else 10
        else: base[y, x] = 5 if x < 34 else 3
        if y >= 47 and 24 <= x <= 30: base[y, x] = -1 if x in (24, 30) else 0

# quadril/escudo atrás da lâmina: vem da arte de referência SEM espada
# (hips_ref.jpg, alinhada por 6_ref.py) — substitui o preenchimento acima
# em toda a área da espada (lâmina, guarda e o contorno delas)
REF = np.load('knight/ref_aligned.npy')
_ys, _xs = np.mgrid[0:H, 0:W]
HIP = (SWORD_C | ring(SWORD_C)) & (_xs >= 13)
base[HIP] = REF[HIP]

# ── peças móveis (índices; -2 = vazio) ──────────────────────────────────────
arm = np.where(ARM_C | (ring(ARM_C) & ~ring(SWORD_C)), g, -2)
sword = np.where(SWORD_C | ring(SWORD_C), g, -2)
sword[ARM_C] = -2
for x in range(5, 15):                           # cabo de couro (a mão cobre o centro)
    for y in (42, 45):
        if sword[y, x] == -2: sword[y, x] = -1
    for y in (43, 44):
        if sword[y, x] in (-2, -1): sword[y, x] = 2 if y == 44 else 7

def scale2x(a):
    h, w = a.shape; o = np.full((h * 2, w * 2), -2)
    p = np.pad(a, 1, constant_values=-2)
    for y in range(h):
        for x in range(w):
            P = p[y + 1, x + 1]; A = p[y, x + 1]; B = p[y + 1, x + 2]; C = p[y + 1, x]; D = p[y + 2, x + 1]
            o[2 * y, 2 * x] = A if (C == A and C != D and A != B) else P
            o[2 * y, 2 * x + 1] = B if (A == B and A != C and B != D) else P
            o[2 * y + 1, 2 * x] = C if (D == C and D != B and C != A) else P
            o[2 * y + 1, 2 * x + 1] = D if (B == D and B != A and D != C) else P
    return o
ARM8 = scale2x(scale2x(scale2x(arm)))
SWORD8 = scale2x(scale2x(scale2x(sword)))

def rot(p, c, deg):
    """Gira o ponto p em torno de c (graus anti-horário na tela)."""
    t = math.radians(deg); x, y = p[0] - c[0], p[1] - c[1]
    return (c[0] + x * math.cos(t) + y * math.sin(t), c[1] - x * math.sin(t) + y * math.cos(t))

def joints(A, T):
    """Posição da mão e da ponta da lâmina para braço A e espada T."""
    hand = rot(HAND, SHOULDER, A)
    tip = rot(rot(TIP, HAND, T - A), SHOULDER, A)
    return hand, tip

PAD = 44
def arm_layer(A, T):
    """Braço+espada posicionados; grade (H+2*PAD)x(W+2*PAD), origem deslocada em PAD."""
    out = np.full((H + 2 * PAD, W + 2 * PAD), -2)
    wrist = T - A
    for oy in range(out.shape[0]):
        for ox in range(out.shape[1]):
            p = (ox - PAD + 0.5, oy - PAD + 0.5)
            q = rot(p, SHOULDER, -A)                  # desfaz o giro do braço
            bx, by = int(math.floor(q[0] * 8)), int(math.floor(q[1] * 8))
            if 0 <= by < ARM8.shape[0] and 0 <= bx < ARM8.shape[1] and ARM8[by, bx] != -2:
                out[oy, ox] = ARM8[by, bx]; continue  # braço/mão por cima da espada
            r = rot(q, HAND, -wrist)                  # desfaz o giro do punho
            bx, by = int(math.floor(r[0] * 8)), int(math.floor(r[1] * 8))
            if 0 <= by < SWORD8.shape[0] and 0 <= bx < SWORD8.shape[1]:
                out[oy, ox] = SWORD8[by, bx]
    return out
