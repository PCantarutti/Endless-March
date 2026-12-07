"""
Reduz a arte de referência sem espada (hips_ref.jpg) para a grade nativa, com a
MESMA paleta da arte principal, e alinha as duas (deslocamento com menos
diferença na parte de cima, que é igual nas duas). Salva knight/ref_aligned.npy:
grade do tamanho da arte principal (-2 vazio, -1 contorno, 0..15 cores).
"""
import numpy as np
from PIL import Image
from collections import deque
a=np.asarray(Image.open('hips_ref.jpg').convert('RGB')).astype(float)
H,W,_=a.shape
P=13.05                                            # pixel da referência (58x72 nativos)
cols=(np.abs(np.diff(a,axis=1)).sum(2)>90).sum(0); rows=(np.abs(np.diff(a,axis=0)).sum(2)>90).sum(1)
def off(prof,n):
    best=(0,0)
    for o in np.arange(0,P,0.25):
        idx=np.round(np.arange(o,n-1,P)).astype(int); idx=idx[idx<len(prof)]
        if prof[idx].mean()>best[0]: best=(prof[idx].mean(),o)
    return best[1]
ox,oy=off(cols,W),off(rows,H)
nx,ny=int((W-ox)//P),int((H-oy)//P)
raw=np.zeros((ny,nx,3))
for j in range(ny):
    for i in range(nx):
        cx=ox+(i+0.5)*P; cy=oy+(j+0.5)*P
        raw[j,i]=np.median(a[int(cy-3):int(cy+3),int(cx-3):int(cx+3)].reshape(-1,3),0)
white=raw.min(2)>225
bg=np.zeros_like(white); q=deque()
for j in range(ny):
    for i in range(nx):
        if (j in (0,ny-1) or i in (0,nx-1)) and white[j,i]: bg[j,i]=True; q.append((j,i))
while q:
    j,i=q.popleft()
    for dj,di in ((1,0),(-1,0),(0,1),(0,-1)):
        y,x=j+dj,i+di
        if 0<=y<ny and 0<=x<nx and white[y,x] and not bg[y,x]: bg[y,x]=True; q.append((y,x))
pal=np.load('knight/pal.npy').astype(float)
ref=np.full((ny,nx),-2)
for j in range(ny):
    for i in range(nx):
        if bg[j,i]: continue
        c=raw[j,i]
        ref[j,i]=-1 if c.sum()<130 else int(((pal-c)**2).sum(1).argmin())
ys,xs=np.where(ref!=-2); ref=ref[ys.min():ys.max()+1, xs.min():xs.max()+1]

# alinha: menor diferença nas linhas 0..33 (capacete/ombros/peito, iguais nas duas artes)
g=np.load('knight/idx_clean.npy'); GH,GW=g.shape
best=None
for dy in range(-4,5):
    for dx in range(-8,9):
        diff=0; n=0
        for y in range(0,34):
            for x in range(GW):
                ry,rx=y-dy,x-dx
                if 0<=ry<ref.shape[0] and 0<=rx<ref.shape[1]:
                    a1,b1=g[y,x],ref[ry,rx]
                    if a1==-2 and b1==-2: continue
                    n+=1; diff+= (a1!=b1)
        sc=diff/max(n,1)
        if best is None or sc<best[0]: best=(sc,dx,dy)
print('ref',ref.shape,'alinhamento dx,dy =',best[1:],'diferença %.0f%%'%(best[0]*100))
al=np.full(g.shape,-2)
for y in range(GH):
    for x in range(GW):
        ry,rx=y-best[2],x-best[1]
        if 0<=ry<ref.shape[0] and 0<=rx<ref.shape[1]: al[y,x]=ref[ry,rx]
np.save('knight/ref_aligned.npy',al)
