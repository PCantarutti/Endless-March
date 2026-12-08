"""
Converte as artes dos inimigos (JPG, fundo branco) em sprites pixel art para o jogo.

    python tools/enemies/build.py <pasta_com_os_jpg>      # precisa de Pillow

Para cada inimigo de MAPPING: remove o fundo branco (flood fill a partir das
bordas), recorta, reduz para a altura-alvo em pixels de arte (o jogo mostra os
inimigos em escala 2, a mesma densidade do cavaleiro), limpa o alfa, reduz a
paleta e salva em public/assets/enemies/<id>.png olhando para a DIREITA (a view
espelha quem anda pra esquerda). FLIP marca as artes que vieram olhando para a
esquerda.

A altura-alvo vem do tamanho do inimigo no manifesto (h * 2 * SIZE / DISPLAY_SCALE): 40%
maiores que os antigos sprites gerados em código (mais pixels, arte mais nítida).
"""
import os
import re
import sys
from collections import deque

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'assets', 'enemies')

# id do inimigo → prefixo do nome do arquivo no zip
MAPPING = {
    'slime_green': 'Pixel_art_green_slime',
    'wolf_gray': 'Pixel_art_of_wolf',
    'bandit': 'Pixel_art_bandido',
    'poison_mushroom': 'Criar_pixel_art_de_cogumelo',
    'goblin_scout': 'Pixel_art_de_goblin',
    'cave_bat': 'Pixel_art_cave_bat',
    'skeleton': 'Pixel_art_skeleton',
    'cave_spider': 'Creating_pixel_art_cave_spider',
    'rock_golem': 'Pixel_art_of_golem',
    'dark_acolyte': 'Pixel_art_pixel_art_references',
    'sand_scorpion': 'Pixel_art_escorpi',
    'mummy': 'Pixel_art_mummy_creation',
    'dune_stalker': 'Pixel_art_de_ca',
    'sand_wizard': 'Creating_pixel_art_based_references_e67425f2',
    'cobra': 'Pixel_art_snake_design',
    'ice_wolf': 'Pixel_art_of_Ice_Wolf',
    'frost_shard': 'Criar_pixel_art_estilo_gelo',
    'frost_mage': 'Pixel_art_Ice_Wizard',
    'snow_yeti': 'Pixel_art_yeti_design',
    'ice_elemental': 'Pixel_art_ice_elemental',
    'imp': 'Pixel_art_based_references_c1315b97',
    'lava_slime': 'Pixel_art_lava_slime',
    'flame_knight': 'Pixel_art_of_flaming_knight',
    'magma_worm': 'Pixel_art_based_on_references_f551d5a9',
    'firebat': 'Pixel_art_morcego_de_fogo',
    'bog_slime': 'Criar_pixel_art_baseada_em',
    'swamp_cobra': 'Pixel_art_Cobra_do_P',
    'marsh_bat': 'Pixel_art_base_Morcego_do',
    'rot_mushroom': 'Pixel_art_cogumelo_podre',
    'lizardman': 'Pixel_art_of_Lizardman',
    'ghoul': 'Pixel_art_based_references_eec39b03',
    'grave_bat': 'Pixel_art_based_on_references_fa4393bb',
    'bone_spider': 'Pixel_art_Aranha_de_Ossos',
    'crypt_worm': 'Pixel_art_based_on_references_939f2c13',
    'wraith_knight': 'Criando_pixel_art_de_cavaleiro',
    'void_shard': 'Pixel_art_de_Fragmento_do',
    'abyss_slime': 'Pixel_art_Slime_Abissal',
    'void_spider': 'Pixel_art_Aranha_do_Vazio',
    'void_wolf': 'Pixel_art_do_Lobo',
    'star_elemental': 'Creating_pixel_art_based_references_1aebf9a5',
    'boss_goblin_king': 'Pixel_art_Rei_Goblin',
    'boss_golem_ancient': 'Pixel_art_of_golem',
    'boss_sand_wraith': 'Pixel_art_creation_5556e352',
    'boss_frost_titan': 'Pixel_art_ice_titan',
    'boss_demon_lord': 'Creating_pixel_art_demon_lord',
    'boss_bog_golem': 'Pixel_art_golem_creation',
    'boss_lich': 'Pixel_art_Lich_Ancestral',
    'boss_void_demon': 'Pixel_art_demoonio',
}

# artes que vieram olhando para a esquerda (são espelhadas p/ olhar à direita)
FLIP = {
    'abyss_slime', 'bone_spider', 'boss_bog_golem', 'boss_goblin_king', 'boss_void_demon',
    'cave_spider', 'crypt_worm', 'firebat', 'flame_knight', 'ice_wolf',
    'lava_slime', 'marsh_bat', 'poison_mushroom', 'sand_scorpion', 'void_spider',
    'wraith_knight',
}

DISPLAY_SCALE = 2   # escala no jogo (igual ao cavaleiro; inteira)
COLORS = 32           # cores por sprite depois da redução
MIN_H = 27            # altura mínima (arte): bichos pequenos ficavam ilegíveis
SIZE = 1.4            # maiores que a caixa do manifesto: mais pixels = arte mais nítida


def manifest_heights():
    """h de cada enemyChar('#cor', w, h) em src/assets/manifest.ts"""
    src = open(os.path.join(ROOT, 'src', 'assets', 'manifest.ts'), encoding='utf-8').read()
    return {m[0]: int(m[1]) for m in re.findall(r"'enemy\.(\w+)': enemyChar\('#[0-9a-fA-F]+', \d+, (\d+)", src)}


def remove_background(im, tol=38):
    """Fundo branco → transparente: flood fill a partir das bordas (não fura o branco de dentro)."""
    im = im.convert('RGBA')
    w, h = im.size
    px = im.load()
    near_white = lambda p: p[0] > 255 - tol and p[1] > 255 - tol and p[2] > 255 - tol
    seen = bytearray(w * h)
    q = deque((x, y) for x in range(w) for y in (0, h - 1))
    q.extend((x, y) for y in range(h) for x in (0, w - 1))
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        if not near_white(px[x, y]):
            continue
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx]:
                q.append((nx, ny))
    # fundo preso dentro da arte (ex.: entre as pernas): manchas grandes de branco puro
    seen = bytearray(w * h)
    for sy in range(h):
        for sx in range(w):
            if seen[sy * w + sx] or px[sx, sy][3] == 0 or min(px[sx, sy][:3]) < 245:
                continue
            comp, q = [], deque([(sx, sy)])
            seen[sy * w + sx] = 1
            while q:
                x, y = q.popleft()
                comp.append((x, y))
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx]:
                        p = px[nx, ny]
                        if p[3] and min(p[:3]) >= 245:
                            seen[ny * w + nx] = 1
                            q.append((nx, ny))
            if len(comp) >= 300:
                for x, y in comp:
                    px[x, y] = (0, 0, 0, 0)
    return im


def to_sprite(path, target_h, flip):
    im = remove_background(Image.open(path))
    im = im.crop(im.getbbox())
    tw = max(1, round(im.width * target_h / im.height))
    # redução por média (BOX) e alfa binário: pixels nítidos, sem borda translúcida
    small = im.resize((tw, target_h), Image.BOX)
    alpha = small.getchannel('A').point(lambda a: 255 if a >= 140 else 0)
    rgb = small.convert('RGB').quantize(colors=COLORS, method=Image.Quantize.MEDIANCUT).convert('RGB')
    out = rgb.convert('RGBA')
    out.putalpha(alpha)
    out = out.crop(out.getbbox())
    return out.transpose(Image.FLIP_LEFT_RIGHT) if flip else out


def main():
    src_dir = sys.argv[1]
    files = os.listdir(src_dir)
    heights = manifest_heights()
    os.makedirs(OUT, exist_ok=True)
    for eid, prefix in MAPPING.items():
        match = [f for f in files if f.startswith(prefix)]
        if len(match) != 1:
            raise SystemExit(f'{eid}: {len(match)} arquivos começam com "{prefix}"')
        if eid not in heights:
            # já tem arte própria no manifesto (ex.: golem animado de tools/golem) — não sobrescreve
            print(f'{eid:20s} pulado: usa spritesheet própria no manifesto')
            continue
        target = max(MIN_H, round(heights[eid] * 2 * SIZE / DISPLAY_SCALE))
        sprite = to_sprite(os.path.join(src_dir, match[0]), target, eid in FLIP)
        sprite.save(os.path.join(OUT, f'{eid}.png'))
        print(f'{eid:20s} {sprite.width:3d}x{sprite.height:<3d} <- {match[0]}')


if __name__ == '__main__':
    main()
