from PIL import Image
import numpy as np
from collections import deque
im=Image.open('knight/src.webp').convert('RGB'); a=np.asarray(im).astype(float)
H,W,_=a.shape
px,ox,py,oy=np.load('knight/grid.npy')
nx=int((W-ox)//px); ny=int((H-oy)//py)
raw=np.zeros((ny,nx,3))
for j in range(ny):
  for i in range(nx):
    cx=ox+(i+0.5)*px; cy=oy+(j+0.5)*py
    raw[j,i]=np.median(a[int(cy-4):int(cy+4), int(cx-4):int(cx+4)].reshape(-1,3),0)
white=(raw.min(2)>236)
bg=np.zeros_like(white); q=deque()
for j in range(ny):
  for i in range(nx):
    if (j in (0,ny-1) or i in (0,nx-1)) and white[j,i]: bg[j,i]=True; q.append((j,i))
while q:
  j,i=q.popleft()
  for dj,di in ((1,0),(-1,0),(0,1),(0,-1)):
    y,x=j+dj,i+di
    if 0<=y<ny and 0<=x<nx and white[y,x] and not bg[y,x]: bg[y,x]=True; q.append((y,x))
alpha=~bg
ys,xs=np.where(alpha); raw=raw[ys.min():ys.max()+1, xs.min():xs.max()+1]; alpha=alpha[ys.min():ys.max()+1, xs.min():xs.max()+1]
P=raw[alpha]; black=P.sum(1)<110; X=P[~black]
rng=np.random.default_rng(1); K=16
C=X[rng.choice(len(X),K,replace=False)]
for it in range(80):
    l=((X[:,None]-C[None])**2).sum(2).argmin(1)
    C=np.array([X[l==k].mean(0) if (l==k).any() else C[k] for k in range(K)])
C=C[np.argsort(C.sum(1))]
l=((X[:,None]-C[None])**2).sum(2).argmin(1)
idx=np.full(len(P),-1); idx[~black]=l
grid=np.full(alpha.shape,-2); grid[alpha]=idx
np.save('knight/idx.npy',grid); np.save('knight/pal.npy',C.round().astype(int))
chars='0123456789abcdefghij'
for k,c in enumerate(C.round().astype(int)): print(chars[k],list(c),(l==k).sum())
print(grid.shape)
for y,row in enumerate(grid):
    print('%2d '%y+''.join('.' if v==-2 else ('#' if v==-1 else chars[v]) for v in row))
pal=np.vstack([C.round().astype(np.uint8)])
img=np.zeros(grid.shape+(4,),np.uint8)
for k in range(K): img[grid==k]=list(pal[k])+[255]
img[grid==-1]=[20,14,22,255]
Image.fromarray(img).resize((grid.shape[1]*8,grid.shape[0]*8),Image.NEAREST).save('knight/clean_x8.png')
Image.fromarray(img).save('knight/clean.png')
