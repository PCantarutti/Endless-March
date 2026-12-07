import numpy as np
g=np.load('knight/idx.npy')  # -2 vazio, -1 contorno, 0..15 cores
H,W=g.shape
# 1) limpa sobras de antialias: pixel colorido encostado no vazio (arte pixel sempre tem contorno)
changed=True
while changed:
    changed=False
    for y in range(H):
        for x in range(W):
            if g[y,x]>=0:
                nb=[g[y+dy,x+dx] if 0<=y+dy<H and 0<=x+dx<W else -2 for dy,dx in ((1,0),(-1,0),(0,1),(0,-1))]
                if nb.count(-2)>=2: g[y,x]=-2; changed=True
np.save('knight/idx_clean.npy',g)
chars='0123456789abcdef'
for y in range(44,72):
    print('%2d '%y+''.join('.' if v==-2 else ('#' if v==-1 else chars[v]) for v in g[y]))
print('    '+''.join(str(i%10) for i in range(W)))
