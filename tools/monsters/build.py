"""
Gera public/assets/monsters/<id>.png (+ monsters.json) a partir das spritesheets
de IA (fundo magenta, 4 frames 516x512 lado a lado) baixadas em zips.

  python tools/monsters/build.py [zip ...]     (precisa de Pillow, numpy e scipy)

Sem argumentos procura em ~/Downloads: download.zip, "download (2).zip" (ataques)
e "download (3).zip" (caminhadas). Cada sheet é achada pelo hash no nome do arquivo.

Por monstro: 8 frames FWxFH — 0-3 andando, 4-7 atacando. Arte olhando p/ DIREITA
(a view espelha quem olha p/ esquerda); FLIP marca as sheets que vieram ao contrário.
Altura do corpo na tela = 2x a caixa do inimigo em src/data/enemies.ts x SIZE (1.4, mínimo MIN_H;
mesma regra de tools/enemies); o PNG sai 1/1.5 disso e o manifesto usa scale 1.5 (densidade do
cavaleiro). Pés na última linha do frame (anchor 0.5/1).
"""
import io, json, os, re, sys, zipfile
import numpy as np
from PIL import Image
from scipy import ndimage as nd

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.normpath(os.path.join(here, '..', '..'))
OUT = os.path.join(root, 'public', 'assets', 'monsters')

# id -> (hash da caminhada, hash do ataque). Conferido visualmente (review.png).
SHEETS = {
    'abyss_slime': ('7bacecec', '47041513'),
    'bandit': ('473ab4ff', '6a35375a'),
    'bog_slime': ('3ecdb927', '8680537d'),
    'bone_spider': ('49f5a7ed', 'aac50d5f'),
    'boss_bog_golem': ('15deb400', 'abbdf047'),
    'boss_demon_lord': ('50774fb3', '2577a461'),
    'boss_frost_titan': ('379e647d', '19c4f5cf'),
    'boss_goblin_king': ('4019d6eb', 'b340c91a'),
    'boss_golem_ancient': ('c4bd7901', '6d2f9527'),
    'boss_lich': ('199b13e9', '1578c47e'),
    'boss_sand_wraith': ('ad797c5f', 'd2ad2e86'),
    'boss_void_demon': ('1abf0a34', '7a2ba069'),
    'cave_bat': ('5287a7f1', 'd4147098'),
    'cave_spider': ('75b3257f', 'a09c43d4'),
    'cobra': ('e43d2fbf', '2b9f91d7'),
    'crypt_worm': ('b162f84a', 'e6a7be1a'),
    'dark_acolyte': ('018b5c57', '0007bf27'),
    'dune_stalker': ('e3236a99', 'd296f8e6'),
    'firebat': ('1b24473e', '71c15808'),
    'flame_knight': ('9d3998d9', 'c5e5c150'),
    'frost_mage': ('03ee902f', 'db277da5'),
    'frost_shard': ('667234e9', 'c15891ba'),
    'ghoul': ('89ca429e', '0186ffbe'),
    'goblin_scout': ('12b727f7', '753a52d4'),
    'grave_bat': ('9d913e88', 'bf61ce8c'),
    'ice_elemental': ('766dd213', '2da3dc8d'),
    'ice_wolf': ('dd074a6a', 'cbf0f8ce'),
    'imp': ('317bc6e0', '4e8d63f2'),
    'lava_slime': ('924d3913', '29ab41fa'),
    'lizardman': ('15da2989', '876efd47'),
    'magma_worm': ('8946a780', '68e779ee'),
    'marsh_bat': ('5a619276', '3a4b9448'),
    'mummy': ('cae5c49f', '2fbba453'),
    'poison_mushroom': ('c0999870', 'e3aea172'),
    'rot_mushroom': ('cef59980', '5419a659'),
    'sand_scorpion': ('64bbc219', '598f76d7'),
    'sand_wizard': ('a5445f67', 'a202ca23'),
    'skeleton': ('2b080e58', 'e0ea2c53'),
    'slime_green': ('033af09f', '9d18b900'),
    'snow_yeti': ('0b89bdaf', 'b5fb8b2e'),
    'star_elemental': ('d74160e1', '6805995d'),
    'swamp_cobra': ('92b1f4a3', '153f9097'),
    'void_shard': ('19258fef', '08fd1af4'),
    'void_spider': ('e5ecfb23', 'd5f89fb9'),
    'void_wolf': ('624b3580', '1a47fc47'),
    'wolf_gray': ('278188b8', '71972fa4'),
    'wraith_knight': ('3fa5efe9', 'f4b5b276'),
}
SIZE = 1.4   # 40% maior que a caixa do inimigo: mais pixels = arte mais nítida
MIN_H = 36   # altura mínima (pixels de arte): bichos pequenos ficavam ilegíveis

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


def split(img):
    """Separa os 4 frames: magenta -> transparente; cada pedaço solto vai p/ a coluna mais perto.
    Devolve [(rgba HxW na coordenada da coluna, com margem PAD)]."""
    a = np.asarray(img).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    bg = (r > 170) & (b > 170) & (g < 120)
    # franja rosada colada no fundo (antialias do JPG)
    near = nd.binary_dilation(bg, iterations=2)
    bg |= near & (r > 110) & (b > 110) & (g < r - 40) & (g < b - 40)
    # sombra magenta escura no chão (perto do fundo; roxo dos monstros do vazio tem b >> r)
    shadow = (r > 70) & (b > 70) & (abs(r - b) < 35) & (g < 0.3 * np.minimum(r, b))
    bg |= shadow & nd.binary_dilation(bg, iterations=10)
    # faixa de baixo (sombra no chão): aceita magenta mais saturado
    ys = np.where((~bg).any(1))[0]
    low = np.zeros_like(bg); low[int(ys.max() - 0.15 * (ys.max() - ys.min())):] = True
    bg |= low & (r > 60) & (b > 60) & (abs(r - b) < 70) & (g < 0.35 * np.minimum(r, b))
    mask = nd.binary_opening(~bg, iterations=1)
    lab, n = nd.label(nd.binary_dilation(mask, iterations=3))
    sizes = nd.sum(mask, lab, range(1, n + 1))
    H, W = mask.shape; cw = W / 4; pad = int(cw / 2)
    owner = np.full(n + 1, -1)
    wide = np.zeros(n + 1, bool)
    for i, s in enumerate(nd.find_objects(lab)):
        if sizes[i] < 40: continue  # poeira de compressão
        cx = (s[1].start + s[1].stop) / 2
        owner[i + 1] = min(3, int(cx // cw))
        wide[i + 1] = s[1].stop - s[1].start > cw * 1.15  # frames grudados: divide pela coluna
    col = np.minimum(3, (np.arange(W) // cw).astype(int))[None, :].repeat(H, 0)
    own = np.where(wide[lab], col, owner[lab])
    frames = []
    for k in range(4):
        m = mask & (own == k) & (lab > 0)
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


def build(zips):
    data = enemy_data()
    src = load_sheets(zips)
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    for id_, (wh, ah) in SHEETS.items():
        interval, _, bh = data[id_]
        # scale 1.5 no manifesto; SIZE/MIN_H = mesma regra de tools/enemies/build.py
        # (com menos pixels a arte reduzida perde detalhe e fica feia)
        target_h = max(MIN_H, round(bh * 2 * SIZE / 1.5))
        walk, bw = normalize(split(src[wh]()), [0, 1, 2, 3], target_h, id_ in FLIP_WALK)
        att, _ = normalize(split(src[ah]()), [0, 3], target_h, id_ in FLIP_ATTACK)
        frames = walk + att
        half = max(max(-ox, ox + im.width) for im, ox, _ in frames)
        FW = 2 * half + 2
        FH = max(-oy for _, _, oy in frames)
        sheet = Image.new('RGBA', (FW * 8, FH))
        for i, (im, ox, oy) in enumerate(frames):
            # abaixo do pé é cortado (o sprite fica com a última linha no chão)
            sheet.alpha_composite(im.crop((0, 0, im.width, min(im.height, -oy))), (i * FW + FW // 2 + ox, FH + oy))
        sheet.save(os.path.join(OUT, f'{id_}.png'))
        # golpe = 8 passos (prepara longo, desce, impacto longo, volta); cabe no intervalo de ataque
        dur = min(0.9, interval * 0.75)
        meta[id_] = {'fw': FW, 'fh': FH, 'hitbox': {'w': round(bw), 'h': target_h}, 'attackFps': round(8 / dur, 2)}
        print(f'{id_:20s} {FW}x{FH}')
    with open(os.path.join(root, 'src', 'assets', 'monsters.json'), 'w') as f:
        json.dump(meta, f, indent=1, sort_keys=True)


if __name__ == '__main__':
    dl = os.path.join(os.path.expanduser('~'), 'Downloads')
    zips = sys.argv[1:] or [os.path.join(dl, n) for n in ('download.zip', 'download (2).zip', 'download (3).zip')]
    build(zips)
