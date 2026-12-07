"""Rotula os componentes conectados de cor (separados pelo contorno): usados p/ achar espada e mão."""
import numpy as np
from collections import deque
g=np.load('knight/idx_clean.npy'); H,W=g.shape
comp=np.full(g.shape,-1); n=0
for y in range(H):
  for x in range(W):
    if g[y,x]>=0 and comp[y,x]<0:
      q=deque([(y,x)]); comp[y,x]=n
      while q:
        j,i=q.popleft()
        for dj,di in ((1,0),(-1,0),(0,1),(0,-1)):
          b,a=j+dj,i+di
          if 0<=b<H and 0<=a<W and g[b,a]>=0 and comp[b,a]<0: comp[b,a]=n; q.append((b,a))
      n+=1
np.save('knight/comp.npy',comp)
