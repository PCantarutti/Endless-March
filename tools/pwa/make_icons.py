# Gera os ícones PWA do Endless March seguindo PIXEL_ART.md:
# - o desenho vive em TEXTO aqui (mesmo formato do jogo: 1 char = 1 pixel);
# - grade 16x16 (sprites têm grade livre; o 12x12 rígido é só para ícones de UI);
# - só chars da PALETTE de src/ui/pixelIcons.ts (cores EXATAS do jogo);
# - contorno k fechado, luz em cima à esquerda, sombra embaixo à direita,
#   3 tons por material (aço s/g/d, ouro y/o, vermelhão r/R), sem pixels soltos,
#   silhueta reconhecível e ocupando o quadro.
# Saída: public/assets/icons/. Rodar: python tools/pwa/make_icons.py

import os
from PIL import Image

# paleta idêntica à de pixelIcons.ts (chars usados no desenho)
PALETTE = {
    '.': '#100c0a',  # fundo (--bg do style.css)
    'k': '#1a1220',  # contorno
    'w': '#f4f4f4',  # brilho
    's': '#c7cfdd',  # metal claro
    'g': '#7d8597',  # metal médio
    'd': '#464c5c',  # metal escuro
    'y': '#ffd23f',  # ouro
    'o': '#c98a1b',  # sombra do ouro
    'r': '#e43b44',  # vermelhão
    'R': '#9e2835',  # sombra do vermelho
}

# Elmo do cavaleiro com vermelhão: pluma (r/R) no topo-esquerdo (lado da luz),
# cúpula de aço com brilho w no alto-esquerdo e sombra g/d à direita, viseira
# escura, faixa de ouro (y, sombra o à direita). Luz sempre de cima-esquerda.
ART = [
    '................',
    '................',
    '.....kkk........',
    '....krrrk.......',
    '....krrRk.......',
    '..kkkkkkkkkkkk..',
    '..ksswwsssssgk..',
    '..ksssssssssgk..',
    '..kskkkkkkdgk...',
    '..kskkkkkkdgk...',
    '..kssggggggddk..',
    '..kdgggggggddk..',
    '..kkkkkkkkkkkk..',
    '..kyyyyyyyyyok..',
    '..kkkkkkkkkkkk..',
    '................',
]

OUT = os.path.join('public', 'assets', 'icons')


def hex_rgb(h: str) -> tuple:
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def art_image() -> Image.Image:
    """Valida o desenho (regra do PIXEL_ART.md) e rasteriza 1 char = 1 pixel."""
    w = len(ART[0])
    assert all(len(row) == w for row in ART), 'linha com tamanho diferente'
    for row in ART:
        for ch in row:
            assert ch in PALETTE, f'char fora da paleta: {ch!r}'
    img = Image.new('RGB', (w, w))
    for y, row in enumerate(ART):
        for x, ch in enumerate(row):
            img.putpixel((x, y), hex_rgb(PALETTE[ch]))
    return img


def render(size: int, scale_art: float = 1.0) -> Image.Image:
    """Ícone size x size: a arte ampliada com vizinho mais próximo (pixelado).
    scale_art < 1 encolhe o desenho para a versão maskable (zona de segurança)."""
    img = Image.new('RGB', (size, size), hex_rgb(PALETTE['.']))
    inner = int(size * scale_art)
    art = art_image().resize((inner, inner), Image.NEAREST)
    off = (size - inner) // 2
    img.paste(art, (off, off))
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    render(192).save(os.path.join(OUT, 'icon-192.png'))
    render(512).save(os.path.join(OUT, 'icon-512.png'))
    # maskable: conteúdo dentro da zona segura (~70%), fundo sólido por fora
    render(512, scale_art=0.7).save(os.path.join(OUT, 'icon-maskable-512.png'))
    print('ok:', sorted(os.listdir(OUT)))


if __name__ == '__main__':
    main()