"""
Gera public/assets/monsters/<id>.png (+ monsters.json) a partir das spritesheets
de IA (fundo magenta, 4 frames 516x512 lado a lado) baixadas em zips.

  python tools/monsters/build.py [zip ...]     (precisa de Pillow, numpy e scipy)

Sem argumentos procura em ~/Downloads: "sprite sheet andando.zip", "sprite sheet
atacando.zip" e "assets parados.zip" (1 pose 1024x1024; fundo magenta ou verde).
Cada imagem é achada pelo hash no nome do arquivo.

Por monstro: 9 frames FWxFH — 0-3 andando, 4-7 atacando, 8 parado. Arte olhando p/ DIREITA
(a view espelha quem olha p/ esquerda); FLIP marca as sheets que vieram ao contrário.
Altura do corpo na tela = 2x a caixa do inimigo em src/data/enemies.ts x SIZE (1.4, mínimo MIN_H;
mesma regra de tools/enemies); o PNG sai 1/2 disso e o manifesto usa scale 2 (densidade do
cavaleiro). Pés na última linha do frame (anchor 0.5/1).
"""
import io, json, os, re, sys, zipfile
import numpy as np
from PIL import Image
from scipy import ndimage as nd

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.normpath(os.path.join(here, '..', '..'))
OUT = os.path.join(root, 'public', 'assets', 'monsters')

# id -> (hash da caminhada, do ataque, do parado). Andar/atacar casados com o parado
# (que tem o nome do monstro no arquivo) pela cor e conferidos a olho.
# Versão anterior (download*.zip, sem parado): tools/monsters/v1/.
SHEETS = {
    'abyss_slime': ('50f6af48', '79281cfb', '766fecfc'),
    'bandit': ('ae1cf425', 'df1dfd89', '79fe318a'),
    'bog_slime': ('0fef0e6d', '724a0f4d', '22cdd35b'),
    'bone_spider': ('05d6b58b', '81396113', '25642a35'),
    'boss_bog_golem': ('70f96a4a', '277155cd', '9a6e8591'),
    'boss_demon_lord': ('109b0e76', '8be9a6fa', '5156d938'),
    'boss_frost_titan': ('c08fd20e', 'aa1da8c3', '348f8ae3'),
    'boss_goblin_king': ('732e5d73', 'e1910a88', '0894ba26'),
    'boss_golem_ancient': ('21b94622', 'd666a7a0', '618e40df'),
    'boss_lich': ('1e1bad9c', '9228150c', 'd782a540'),
    'boss_sand_wraith': ('f2e8c456', '20296491', 'b9b67142'),
    'boss_void_demon': ('97187b92', '81820870', '860950d2'),
    'cave_bat': ('da0dcd54', '2c4ecc77', '97024d22'),
    'cave_spider': ('1f59224b', '7e26de9a', '6877b97e'),
    'cobra': ('7067ffcb', 'ead79b25', 'e3db6cc0'),
    'crypt_worm': ('d025f8b2', '59c1b0ca', '020e7539'),
    'dark_acolyte': ('b65abc8b', '96099063', 'fadd1f6c'),
    'dune_stalker': ('2956353e', '7ff05738', '41caafe2'),
    'firebat': ('d888b1e4', '2f22c8ba', '32956c03'),
    'flame_knight': ('2749c6d3', '831a3ee7', '140c7b1d'),
    'frost_mage': ('3907e7c7', '0979ffd0', '6c06c644'),
    'frost_shard': ('2a395d8a', '69ea5dee', 'c299c7d2'),
    'ghoul': ('f59864fd', '428f4d8a', '38f2e9c2'),
    'goblin_scout': ('a515228f', 'a1e7b56d', 'f42debf6'),
    'grave_bat': ('78d1ebac', '7cff8e72', '8fa2cdab'),
    'ice_elemental': ('691b38bf', 'af025519', '14addbd8'),
    'ice_wolf': ('9ddd58d9', 'e6386d28', '3af4c792'),
    'imp': ('b76fdcc9', '0262f751', 'bd6672e8'),
    'lava_slime': ('a03055e6', '68af6a72', '6e0e9b72'),
    'lizardman': ('374d945f', 'b54e8293', 'a99cfd43'),
    'magma_worm': ('f19b1837', '29163f4e', '15034570'),
    'marsh_bat': ('0e6c7439', 'bf8d9d8e', '32c12b8a'),
    'mummy': ('e7335b44', '650146cb', '89ebc889'),
    'poison_mushroom': ('07dccb5a', '896a2044', '794d14a3'),
    'rot_mushroom': ('9f754f66', 'e1dd9b3d', 'c831e67f'),
    'sand_scorpion': ('0d170a0e', '93514bf8', 'dca14e9d'),
    'sand_wizard': ('e569854c', 'c4298c84', '2b868523'),
    'skeleton': ('7277b759', '4bea6f4d', 'ee9b9999'),
    'slime_green': ('e58e7bdd', '88b13eaf', '9b9c8e1c'),
    'snow_yeti': ('a97b55d1', '600bdf1a', 'a50b32ee'),
    'star_elemental': ('2e358dbf', 'bb75f358', '9e35ca7d'),
    'swamp_cobra': ('79ded444', 'b5e92d13', '4fec2a84'),
    'void_shard': ('183ea953', '32820cc8', 'd92f292b'),
    'void_spider': ('87144ecb', '8771c4da', '1ca45353'),
    'void_wolf': ('deeadb98', 'fbd6ca16', '6e5f2ad1'),
    'wolf_gray': ('e591e8fe', '1bbe2ae2', 'd0f515de'),
    'wraith_knight': ('c591d812', 'e2534e57', 'dba42286'),
}
SIZE = 1.4   # 40% maior que a caixa do inimigo: mais pixels = arte mais nítida
MIN_H = 27   # altura mínima (pixels de arte): bichos pequenos ficavam ilegíveis (36 na escala 1.5)
DISPLAY_SCALE = 2  # escala no manifesto: sempre inteira

# sheets desenhadas olhando p/ ESQUERDA (espelhadas aqui). Conferido em review.png.
FLIP_WALK: set = set()
FLIP_ATTACK: set = set()


def enemy_data():
    s = open(os.path.join(root, 'src', 'data', 'enemies.ts'), encoding='utf8').read()
    re_ = r"id: '(\w+)'[\s\S]*?attackInterval: ([\d.]+)[\s\S]*?size: \{ w: (\d+), h: (\d+) \}"
    return {m[0]: (float(m[1]), int(m[2]), int(m[3])) for m in re.findall(re_, s)}


def load_sheets(zips):
    imgs = {}
    for z in zips:
        zf = zipfile.ZipFile(z)
        for n in zf.namelist():
            h = re.search(r'_([0-9a-f]{8})\.jpg$', n)
            if h: imgs[h.group(1)] = lambda zf=zf, n=n: Image.open(io.BytesIO(zf.read(n))).convert('RGB')
    return imgs


def seam(mask, lo, hi, mid):
    """Corte vertical de custo mínimo entre lo e hi (desvia dos pixels do sprite; anda até 1px por linha).
    Devolve o x do corte em cada linha. Corte reto cortava pedaços quando os frames se encostavam."""
    H = mask.shape[0]
    xs = np.arange(lo, hi)
    cost = mask[:, lo:hi] * 100.0 + np.abs(xs - mid) / (hi - lo)  # empate: fica perto do meio
    acc = cost.copy(); back = np.zeros(cost.shape, int)
    for y in range(1, H):
        p = np.pad(acc[y - 1], 1, constant_values=np.inf)
        opts = np.stack([p[:-2], p[1:-1], p[2:]])  # vem de x-1, x, x+1
        i = opts.argmin(0); back[y] = i - 1
        acc[y] += opts[i, np.arange(len(xs))]
    path = np.zeros(H, int); path[-1] = acc[-1].argmin()
    for y in range(H - 1, 0, -1):
        path[y - 1] = path[y] + back[y, path[y]]
    return lo + path


def split(img, n_frames=4):
    """Separa os frames (n_frames colunas): magenta -> transparente; cada pedaço vai p/ o frame onde está a
    maior parte dele, e pedaço grande que atravessa a divisa é dividido por um corte que desvia da arte.
    Devolve [(rgba HxW na coordenada da coluna, com margem PAD)]."""
    a = np.asarray(img).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # cor do fundo = mediana da borda (magenta nas sheets; alguns parados vêm em verde)
    bgc = np.median(np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]), 0)
    d = np.sqrt(((a - bgc) ** 2).sum(-1))
    bg = d < 110
    near = nd.binary_dilation(bg, iterations=2)
    if bgc[0] > 150 and bgc[2] > 150 and bgc[1] < 120:  # magenta
        bg |= (r > 170) & (b > 170) & (g < 120)
        # franja rosada colada no fundo (antialias do JPG)
        bg |= near & (r > 110) & (b > 110) & (g < r - 40) & (g < b - 40)
        # sombra magenta escura no chão (perto do fundo; roxo dos monstros do vazio tem b >> r)
        shadow = (r > 70) & (b > 70) & (abs(r - b) < 35) & (g < 0.3 * np.minimum(r, b))
        bg |= shadow & nd.binary_dilation(bg, iterations=10)
        # faixa de baixo (sombra no chão): aceita magenta mais saturado
        ys = np.where((~bg).any(1))[0]
        low = np.zeros_like(bg); low[int(ys.max() - 0.15 * (ys.max() - ys.min())):] = True
        bg |= low & (r > 60) & (b > 60) & (abs(r - b) < 70) & (g < 0.35 * np.minimum(r, b))
    else:
        bg |= near & (d < 170)  # franja do fundo verde
    mask = nd.binary_opening(~bg, iterations=1)
    lab, n = nd.label(nd.binary_dilation(mask, iterations=3))
    lab = np.where(mask, lab, 0)
    H, W = mask.shape; nf = n_frames; cw = W / nf; pad = int(cw)
    # região de cada pixel (0..nf-1), separada pelos cortes
    reg = np.zeros((H, W), int)
    for k in range(1, nf):
        mid = int(k * cw); x = seam(mask, mid - int(0.3 * cw), mid + int(0.3 * cw), mid)
        reg += np.arange(W)[None, :] >= x[:, None]
    cnt = np.bincount((lab * nf + reg)[mask], minlength=(n + 1) * nf).reshape(n + 1, nf)
    tot = cnt.sum(1)
    owner = cnt.argmax(1)
    # atravessa o corte com massa dos dois lados = frames grudados: divide pelo corte
    second = np.sort(cnt, 1)[:, -2] if nf > 1 else np.zeros(n + 1)
    wide = (second > 0.15 * tot) & (second > 60)
    own = np.where(wide[lab], reg, owner[lab])
    keep = tot[lab] >= 40  # poeira de compressão
    frames = []
    for k in range(nf):
        m = mask & keep & (own == k)
        if k > 0:
            # sobra do efeito do frame anterior (os golpes vão p/ a direita): pedaço pequeno
            # na borda esquerda do frame
            fl, fn = nd.label(m)
            if fn > 1:
                fs = nd.sum(m, fl, range(1, fn + 1))
                left = int(np.median(np.where(reg == k, np.arange(W)[None, :], W).min(1)))
                for j, sl in enumerate(nd.find_objects(fl)):
                    if fs[j] < 0.08 * fs.max() and (sl[1].start + sl[1].stop) / 2 < left + 0.18 * cw:
                        m[fl == j + 1] = False
        x0 = int(k * cw) - pad
        out = np.zeros((H, int(cw) + 2 * pad, 4), np.uint8)
        xs = slice(max(0, x0), min(W, x0 + out.shape[1]))
        ox = xs.start - x0
        out[:, ox:ox + xs.stop - xs.start, :3] = a[:, xs].astype(np.uint8)
        out[:, ox:ox + xs.stop - xs.start, 3] = m[:, xs] * 255
        frames.append(out)
    return frames


def stats(f):
    ys, xs = np.where(f[..., 3] > 0)
    return xs.mean(), ys.min(), ys.max() + 1, xs.max() + 1 - xs.min()


def normalize(frames, ref_idx, target_h, flip):
    """Escala p/ target_h e põe a âncora (centro do corpo, pé) em (0,0). Devolve [(img, ox, oy)]."""
    st = [stats(frames[i]) for i in ref_idx]
    cx = np.mean([s[0] for s in st]); top = np.median([s[1] for s in st]); base = np.median([s[2] for s in st])
    k = target_h / (base - top)
    body_w = np.median([s[3] for s in st]) * k
    res = []
    for f in frames:
        img = Image.fromarray(f, 'RGBA')
        if flip:
            img = img.transpose(Image.FLIP_LEFT_RIGHT)
            fcx = f.shape[1] - cx
        else:
            fcx = cx
        bb = img.getbbox()
        img = img.crop(bb)
        w, h = max(1, round(img.width * k)), max(1, round(img.height * k))
        small = np.asarray(img.convert('RGBa').resize((w, h), Image.BOX).convert('RGBA')).copy()
        small[..., 3] = np.where(small[..., 3] > 110, 255, 0)  # pixel art: alpha binário
        res.append((Image.fromarray(small), round((bb[0] - fcx) * k), round((bb[1] - base) * k)))
    return res, body_w


def snap(sheet, n=32):
    """Paleta de n cores na sheet toda: a redução (BOX) mistura cores vizinhas e deixa a arte borrada;
    voltar cada pixel p/ a cor dominante mais perto devolve a borda dura do pixel art."""
    a = np.asarray(sheet).copy(); op = a[..., 3] > 0
    px = Image.fromarray(a[op][None, :, :3])
    a[op, :3] = np.asarray(px.quantize(n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB'))[0]
    return Image.fromarray(a)


def build(zips):
    data = enemy_data()
    src = load_sheets(zips)
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    for id_, (wh, ah, ih) in SHEETS.items():
        interval, _, bh = data[id_]
        # scale 2 no manifesto (inteira: escala quebrada deixa pixels desiguais); SIZE/MIN_H = mesma regra de tools/enemies/build.py
        # (com menos pixels a arte reduzida perde detalhe e fica feia)
        target_h = max(MIN_H, round(bh * 2 * SIZE / DISPLAY_SCALE))
        walk, bw = normalize(split(src[wh]()), [0, 1, 2, 3], target_h, id_ in FLIP_WALK)
        att, _ = normalize(split(src[ah]()), [0, 3], target_h, id_ in FLIP_ATTACK)
        idle, _ = normalize(split(src[ih](), 1), [0], target_h, False)
        frames = walk + att + idle
        half = max(max(-ox, ox + im.width) for im, ox, _ in frames)
        FW = 2 * half + 2
        FH = max(-oy for _, _, oy in frames)
        sheet = Image.new('RGBA', (FW * len(frames), FH))
        for i, (im, ox, oy) in enumerate(frames):
            # abaixo do pé é cortado (o sprite fica com a última linha no chão)
            sheet.alpha_composite(im.crop((0, 0, im.width, min(im.height, -oy))), (i * FW + FW // 2 + ox, FH + oy))
        snap(sheet).save(os.path.join(OUT, f'{id_}.png'))
        # golpe = 8 passos (prepara longo, desce, impacto longo, volta); cabe no intervalo de ataque
        dur = min(0.9, interval * 0.75)
        meta[id_] = {'fw': FW, 'fh': FH, 'hitbox': {'w': round(bw), 'h': target_h}, 'attackFps': round(8 / dur, 2)}
        print(f'{id_:20s} {FW}x{FH}')
    with open(os.path.join(root, 'src', 'assets', 'monsters.json'), 'w') as f:
        json.dump(meta, f, indent=1, sort_keys=True)


if __name__ == '__main__':
    dl = os.path.join(os.path.expanduser('~'), 'Downloads')
    zips = sys.argv[1:] or [os.path.join(dl, n) for n in ('sprite sheet andando.zip', 'sprite sheet atacando.zip', 'assets parados.zip')]
    build(zips)
