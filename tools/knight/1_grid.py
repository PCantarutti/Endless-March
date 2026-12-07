"""Descobre o tamanho/deslocamento da grade de pixels da arte ampliada (src.webp)."""
from PIL import Image
import numpy as np
a=np.asarray(Image.open('knight/src.webp').convert('RGB')).astype(int)
H,W,_=a.shape
cols=(np.abs(np.diff(a,axis=1)).sum(2)>80).sum(0)
rows=(np.abs(np.diff(a,axis=0)).sum(2)>80).sum(1)
def fit(prof,n):
    best=(0,0,0)
    for p in np.arange(15.5,16.3,0.01):          # pixel ~16px na arte enviada; ajuste se mudar a escala
        for off in np.arange(0,p,0.25):
            idx=np.round(np.arange(off,n-1,p)).astype(int); idx=idx[idx<len(prof)]
            sc=prof[idx].mean()
            if sc>best[0]: best=(sc,p,off)
    return best
bx=fit(cols,W); by=fit(rows,H)
np.save('knight/grid.npy',np.array([bx[1],bx[2],by[1],by[2]]))
print('grade', bx[1:], by[1:])
