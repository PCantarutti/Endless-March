"""
Gera public/assets/hero_knight.png a partir da arte original (src.webp).

  python tools/knight/build.py        (precisa de Pillow e numpy)

Passos: 1) acha a grade de pixels da arte ampliada; 2) reduz para 58x72 e limpa
a paleta (k-means, contorno separado); 3) remove sobras de antialias;
4) alinha a arte de referência sem espada (6_ref.py, hips_ref.jpg) e separa
braço/espada, usando o quadril da referência atrás da lâmina (knight_sword.py);
5) monta 28 frames 96x80: idle 6, walk 6, attack 8 (espada gira por RotSprite),
hit 3, death 5. Índices/fps ficam no manifesto (src/assets/manifest.ts).
"""
import os, runpy, shutil
here=os.path.dirname(os.path.abspath(__file__))
os.chdir(here)
os.makedirs('knight',exist_ok=True)
shutil.copy('src.webp','knight/src.webp')
for step in ('1_grid.py','2_extract.py','3_parts.py','4_comps.py','6_ref.py','5_frames.py'):
    print('==',step); runpy.run_path(step, run_name='__main__')
dst=os.path.join(here,'..','..','public','assets','hero_knight.png')
shutil.copy('knight/hero_knight.png',dst)
print('ok ->',os.path.normpath(dst))
