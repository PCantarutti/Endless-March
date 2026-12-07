import numpy as np, json, math
from PIL import Image
g=np.load('knight/idx_clean.npy'); pal=np.load('knight/pal.npy')
_ns={}; exec(open('knight_sword.py',encoding='utf-8').read(),_ns)
BASE=_ns['base']; arm_layer=_ns['arm_layer']; joints=_ns['joints']; SHOULDER=_ns['SHOULDER']; PAD=_ns['PAD']; scale2x=_ns['scale2x']
H,W=g.shape                       # 72 x 58
FW,FH=96,112                      # tamanho do frame (alto: espada erguida passa da cabeça)
X0=(FW-W)//2; Y0=FH-H             # pés na última linha
OUTLINE=(20,14,22)

# ── máscaras das partes (coordenadas da arte 58x72) ─────────────────────────
ys,xs=np.mgrid[0:H,0:W]
low=ys>=52
shield_tip=(ys>=52)&(ys<=55)&(xs>=45)
UPPER=(~low)|shield_tip
LEG_L=low&(((ys<=64)&(xs>=15)&(xs<=24))|((ys>=65)&(xs>=11)&(xs<=23)))
LEG_R=low&(((ys<=64)&(xs>=30)&(xs<=40))|((ys>=65)&(xs>=30)&(xs<=45)))
CAPE_L=low&(ys<=64)&(xs<=14)
CAPE_M=low&(ys<=64)&(xs>=25)&(xs<=29)
CAPE_R=low&(ys<=64)&(xs>=41)&~shield_tip
REST=low&~(LEG_L|LEG_R|CAPE_L|CAPE_M|CAPE_R|shield_tip)
SHIN_L=LEG_L&(ys>=58); THIGH_L=LEG_L&(ys<58)
SHIN_R=LEG_R&(ys>=58); THIGH_R=LEG_R&(ys<58)
CAPE_L_HEM=CAPE_L&(ys>=57); CAPE_L_TOP=CAPE_L&(ys<57)

def blank(): return np.full((FH,FW),-2,int)
SRC=[None]
def stamp(f,mask,dx=0,dy=0,src=None):
    src=src if src is not None else (SRC[0] if SRC[0] is not None else g)
    yy,xx=np.where(mask&(src!=-2))
    ty=yy+Y0+dy; tx=xx+X0+dx
    ok=(ty>=0)&(ty<FH)&(tx>=0)&(tx<FW)
    f[ty[ok],tx[ok]]=src[yy[ok],xx[ok]]

def outline(f):
    """Fecha o contorno: vazio encostado em cor vira contorno."""
    col=f>=0
    nb=np.zeros_like(col)
    nb[1:]|=col[:-1]; nb[:-1]|=col[1:]; nb[:,1:]|=col[:,:-1]; nb[:,:-1]|=col[:,1:]
    f[(f==-2)&nb]=-1
    return f

def pose(up=(0,0), legL=(0,0), legR=(0,0), liftL=0, liftR=0, cape=0, capeM=0, rest=(0,0), src=None):
    SRC[0]=src
    f=blank()
    stamp(f,CAPE_M,capeM,0)
    stamp(f,CAPE_R,-cape,0)
    stamp(f,REST,*rest)
    stamp(f,CAPE_L_TOP,cape//2,0); stamp(f,CAPE_L_HEM,cape,0)
    # perna levantada: canela sobe 'lift', coxa sobe metade
    stamp(f,THIGH_L,legL[0],legL[1]-liftL//2); stamp(f,SHIN_L,legL[0],legL[1]-liftL)
    stamp(f,THIGH_R,legR[0],legR[1]-liftR//2); stamp(f,SHIN_R,legR[0],legR[1]-liftR)
    stamp(f,UPPER,*up)
    SRC[0]=None
    return f

# índices extras na paleta: brilhos do corte
EXTRA={'white':(244,248,255),'cyan':(127,227,255),'blue':(60,156,255)}
pal_ext=[tuple(c) for c in pal]+list(EXTRA.values())
IW,IC,IB=len(pal),len(pal)+1,len(pal)+2

def slash(f,cx,cy,r,th,a0,a1,fade=False):
    """Arco de corte (energia, sem contorno) com centro (cx,cy) em coords do frame."""
    for y in range(FH):
        for x in range(FW):
            d=math.hypot(x-cx,y-cy); a=math.degrees(math.atan2(y-cy,x-cx))
            if a0<=a<=a1 and r-th<=d<=r:
                t=(d-(r-th))/th                    # 0 borda interna → 1 externa
                edge=min(a-a0,a1-a)/max(1,(a1-a0))  # afina nas pontas
                if edge<0.12 and t<0.5: continue
                c=IB if t<0.34 else (IC if t<0.67 else IW)
                if fade: c=IB if t<0.5 else IC
                f[y,x]=c
    return f

TIP=(49+X0, 46+Y0)   # ponta da lâmina no frame (arte: col 49, linha 46)

frames={}
# IDLE: respiração (tronco desce 1px) + capa balança
frames['idle']=[pose(up=(0,dy),cape=c,capeM=cm) for dy,c,cm in [(0,0,0),(0,0,0),(1,1,0),(1,1,1),(1,0,1),(0,0,0)]]
# ATTACK: a espada gira de verdade em torno da mão (RotSprite), com a armadura
# reconstruída atrás da lâmina; o arco de corte segue a ponta.
def swing_arc(f,cx,cy,tip0,tip1,strong=True):
    """Rastro do corte: faixa em volta do ombro, do ângulo da ponta anterior até a atual."""
    a0=math.degrees(math.atan2(tip0[1]-cy,tip0[0]-cx)); a1=math.degrees(math.atan2(tip1[1]-cy,tip1[0]-cx))
    r1=math.hypot(tip1[0]-cx,tip1[1]-cy)+1          # preso na ponta atual da lâmina
    r0=r1-10
    lo,hi=min(a0,a1),max(a0,a1)
    for y in range(FH):
        for x in range(FW):
            d=math.hypot(x-cx,y-cy)
            if not (r0<=d<=r1): continue
            a=math.degrees(math.atan2(y-cy,x-cx))
            if not (lo<=a<=hi): continue
            k=(a-lo)/max(1,hi-lo); near=k if a1>a0 else 1-k   # 1 = junto da lâmina
            if not strong and near<0.5: continue
            outer=(d-r0)/(r1-r0)
            if outer<0.85*(1-near): continue                 # afina na cauda
            f[y,x]=IW if outer>0.72 else (IC if outer>0.4 else IB)
    return f
def to_frame(p,up): return (X0+p[0]+up[0], Y0+p[1]+up[1])
def attack_frame(up, A, T, prev=None, legL=(0,0), legR=(0,0), cape=0, strong=True):
    """Braço gira A graus no ombro, espada fica em T graus (0 = repouso, p/ direita)."""
    f=pose(up=up,legL=legL,legR=legR,cape=cape,src=BASE)
    if prev:
        _,t0=joints(*prev); _,t1=joints(A,T)
        sx,sy=to_frame(SHOULDER,up)
        swing_arc(f,sx,sy,to_frame(t0,up),to_frame(t1,up),strong)
    lay=arm_layer(A,T)
    yy,xx=np.where(lay!=-2)
    ty=yy-PAD+Y0+up[1]; tx=xx-PAD+X0+up[0]
    ok=(ty>=0)&(ty<FH)&(tx>=0)&(tx<FW); f[ty[ok],tx[ok]]=lay[yy[ok],xx[ok]]
    return f
def with_arm(f, up, A, T):
    """Cola braço+espada (girados A/T) sobre um frame montado com src=BASE."""
    lay=arm_layer(A,T)
    yy,xx=np.where(lay!=-2)
    ty=yy-PAD+Y0+up[1]; tx=xx-PAD+X0+up[0]
    ok=(ty>=0)&(ty<FH)&(tx>=0)&(tx<FW); f[ty[ok],tx[ok]]=lay[yy[ok],xx[ok]]
    return f

# WALK (8 quadros): contato → desce → passagem → sobe, para cada perna.
# Perna da frente avança 2px, a de trás recua; a que passa sobe até 4px.
# Corpo quica (desce no contato/recepção) e inclina 1px pra frente; o braço da
# espada balança em contraponto à perna do mesmo lado; capa ondula para trás.
LX=[ 2, 1, 0,-1,-1,-1, 0, 1]; RX=[-1,-1, 0, 1, 2, 1, 0,-1]
LL=[ 0, 0, 0, 0, 0, 1, 4, 3]; RL=[ 0, 1, 4, 3, 0, 0, 0, 0]
BOB=[1, 2, 1, 0, 1, 2, 1, 0]
ARM=[-7,-5, 0, 5, 7, 5, 0,-5]
CAPE=[-1,-2,-3,-2,-1,-2,-3,-2]
frames['walk']=[with_arm(pose(up=(1,BOB[i]),legL=(LX[i],0),legR=(RX[i],0),liftL=LL[i],liftR=RL[i],
                              cape=CAPE[i],capeM=(i%4>1)*1,src=BASE),(1,BOB[i]),ARM[i],ARM[i])
                 for i in range(8)]

# (braço A, espada T): prepara → ergue → topo atrás da cabeça → desce → impacto → segue → volta
att=[
  attack_frame((-1,1), -35,  40, cape=1),
  attack_frame((-2,1), -95,  85, cape=1),
  attack_frame((-3,0),-130, 110, legL=(-1,0), cape=2),
  attack_frame(( 2,0), -55,  55, prev=(-130,110), legL=(-1,0), legR=(1,0)),
  attack_frame(( 5,0),  25, -15, prev=(-55,55), legL=(-1,0), legR=(2,0), cape=-2),
  attack_frame(( 5,1),  35, -35, prev=(25,-15), legL=(-1,0), legR=(2,0), cape=-2, strong=False),
  attack_frame(( 3,0),  12, -10, legL=(-1,0), legR=(1,0), cape=-1),
  pose(up=(1,0)),
]
frames['attack']=att
# HIT: recuo
frames['hit']=[pose(up=(-2,1),cape=1),pose(up=(-3,1),cape=2,rest=(0,0)),pose(up=(-1,0),cape=1)]
ARM8=_ns['ARM8']; ROT=_ns['rot']; SWORD_ART=_ns['sword']; ARM_ART=_ns['arm']
def arm_only(f, up, A):
    """Só o braço (sem espada: ele a soltou), girado A graus no ombro."""
    for oy in range(FH):
        for ox in range(FW):
            p=(ox-X0-up[0]+0.5, oy-Y0-up[1]+0.5)
            q=ROT(p,SHOULDER,-A)
            bx,by=int(math.floor(q[0]*8)),int(math.floor(q[1]*8))
            if 0<=by<ARM8.shape[0] and 0<=bx<ARM8.shape[1] and ARM8[by,bx]!=-2: f[oy,ox]=ARM8[by,bx]
    return f
def kneel_base(dy, dx=0):
    """Pernas/tronco ajoelhados (sem braço): botas no chão, coxas e tronco descem 'dy'."""
    f=blank(); SRC[0]=BASE
    stamp(f,CAPE_M,0,0); stamp(f,CAPE_R,0,0); stamp(f,REST,0,dy//2)
    stamp(f,CAPE_L,0,0)
    stamp(f,LEG_L&(ys>=62),0,0); stamp(f,LEG_R&(ys>=62),0,0)
    stamp(f,LEG_L&(ys<62),0,dy); stamp(f,LEG_R&(ys<62),0,dy)
    stamp(f,UPPER,dx,dy)
    SRC[0]=None
    return f
def body_kneel(dy, dx=0, A=0):
    """Ajoelhado sem a espada na mão (para os quadros de queda)."""
    return arm_only(kneel_base(dy,dx),(dx,dy),A)
def crop(a):
    yy,xx=np.where(a!=-2); return a[yy.min():yy.max()+1, xx.min():xx.max()+1]
SH=100                                   # rótulo: índice+SH = pixel do escudo (contorno: -1-SH)
def tag_shield(f, mask_frame):
    t=f.copy(); m=mask_frame&(f!=-2)
    t[m&(f>=0)]+=SH; t[m&(f==-1)]=-1-SH
    return t
def untag(a):
    a=a.copy(); a[a>=SH]-=SH; a[a==-1-SH]=-1; return a
def put_on_ground(f, r, cx):
    """Cola r com o CORPO no chão (FH-1): a linha mais baixa que não é escudo
    encosta no chão (o escudo, se sobrar, fica um pouco abaixo/cortado)."""
    body=(r!=-2)&(r<SH)&(r!=-1-SH)
    bottom=np.where(body.any(1))[0].max() if body.any() else r.shape[0]-1
    r=untag(r)
    rh,rw=r.shape; ox=int(cx-rw/2); oy=FH-1-bottom
    yy,xx=np.where(r!=-2); ok=(yy+oy>=0)&(yy+oy<FH)&(xx+ox>=0)&(xx+ox<FW)
    f[yy[ok]+oy,xx[ok]+ox]=r[yy[ok],xx[ok]]
    return f
SWORD_FLAT=crop(SWORD_ART)                       # espada deitada (como na arte), p/ o chão
def rotsprite(f, deg):
    """Gira o frame inteiro com RotSprite (8x Scale2x) numa tela larga, sem cortar; + = anti-horário."""
    M=48
    wide=np.full((FH+2*M,FW+2*M),-2); wide[M:M+FH,M:M+FW]=f
    big=scale2x(scale2x(scale2x(wide)))
    out=np.full(wide.shape,-2); t=math.radians(deg); c,s_=math.cos(t),math.sin(t)
    px,py=wide.shape[1]/2,wide.shape[0]/2
    for y in range(out.shape[0]):
        for x in range(out.shape[1]):
            dx,dy=x+0.5-px,y+0.5-py
            sx=c*dx - s_*dy + px; sy=s_*dx + c*dy + py
            bx,by=int(sx*8),int(sy*8)
            if 0<=by<big.shape[0] and 0<=bx<big.shape[1]: out[y,x]=big[by,bx]
    return crop(out)
def fall_frame(body, sword_x, cx):
    """Espada caída no chão (atrás), corpo girado apoiado no chão por cima."""
    f=blank()
    put_on_ground(f, SWORD_FLAT, sword_x+SWORD_FLAT.shape[1]/2)
    return put_on_ground(f, body, cx)

# DEATH (8 quadros): cambaleia → joelhos cedem → ajoelha apoiado na espada
# cravada no chão → fica → solta a espada e tomba PARA A FRENTE (lado do
# inimigo; RotSprite -25° e -60°) → deitado de bruços, espada no chão.
# Nos quadros caídos o CORPO é que encosta no chão (a espada fica ao lado).
def kneel(dy, dx=0, A=0, T=0):
    """Ajoelhado com a espada na mão: botas no chão, coxas e tronco descem 'dy'."""
    return with_arm(kneel_base(dy,dx),(dx,dy),A,T)
# escudo (na arte 58x72): corpo do escudo + ponta
SHIELD_ART=((ys>=22)&(xs>=46))|((ys>=48)&(ys<=55)&(xs>=44)&(xs<=53))
def shield_in_frame(dy=0, dx=0):
    m=np.zeros((FH,FW),bool); yy,xx=np.where(SHIELD_ART)
    ty,tx=yy+Y0+dy,xx+X0+dx; ok=(ty>=0)&(ty<FH)&(tx>=0)&(tx<FW); m[ty[ok],tx[ok]]=True
    return m
COMP=np.load('knight/comp.npy')
def back_view(a):
    """Vista de COSTAS a partir da silhueta: capacete sem visor e capa cobrindo
    o tronco (ombreiras por cima). Usada no quadro de bruços."""
    b=a.copy()
    filled=lambda y,x: 0<=y<H and 0<=x<W and b[y,x]!=-2
    # capacete: interior (linhas 1-10) vira metal liso, sem visor
    for y in range(1,11):
        for x in range(21,35):
            if b[y,x]==-2: continue
            if all(filled(y+dy,x+dx) for dy,dx in ((1,0),(-1,0),(0,1),(0,-1))):
                b[y,x]=11 if x<=23 else (3 if x>=32 else 5)
    paul=np.isin(COMP,[COMP[15,10],COMP[13,37],COMP[18,41]])
    for y in range(12,57):
        for x in range(14,39):
            if b[y,x]==-2 or paul[y,x] or (y<20 and not 21<=x<=34): continue
            if b[y,x]==-1 and not all(filled(y+dy,x+dx) for dy,dx in ((1,0),(-1,0),(0,1),(0,-1))): continue
            fold=(x*3+y//5*2)%11                        # dobras irregulares
            b[y,x]=0 if (fold<2 or y>=54 or x>=37) else 4   # capa: dobras, barra e lado escuros
    return b
slump=body_kneel(8,1,25)                 # soltou a espada, braço cai
standing=BASE.copy(); standing[ARM_ART!=-2]=ARM_ART[ARM_ART!=-2]   # corpo sem espada, em pé
standing_ns=np.where(SHIELD_ART,-2,standing)                     # sem o escudo (ficou no chão)
lying=crop(np.rot90(crop(back_view(standing_ns)),-1))  # de BRUÇOS: costas p/ cima, cabeça p/ a frente
def lying_frame():
    """De bruços; caiu sobre o escudo (fica por baixo, não aparece); espada no chão atrás."""
    f=blank()
    put_on_ground(f, SWORD_FLAT, 2+SWORD_FLAT.shape[1]/2)
    return put_on_ground(f, lying, FW//2+12)
frames['death']=[
  with_arm(pose(up=(-2,1),cape=1,src=BASE),(-2,1),10,-25),   # cambaleia
  kneel(3,-1,18,-60),                                         # joelhos cedem
  kneel(7,0,20,-90),                                          # ajoelha: espada cravada no chão
  kneel(8,1,20,-90),                                          # fica (cabeça baixa)
  fall_frame(rotsprite(tag_shield(slump,shield_in_frame(8,1)),-25), 2, FW//2+4),  # solta a espada, tomba p/ frente
  fall_frame(rotsprite(tag_shield(slump,shield_in_frame(8,1)),-60), 2, FW//2+8),
  lying_frame(),                                              # de bruços, escudo e espada no chão
  lying_frame(),
]

order=['idle','walk','attack','hit','death']
seq=[]; meta={}
for k in order:
    meta[k]=list(range(len(seq),len(seq)+len(frames[k]))); seq+= [outline(f) for f in frames[k]]

cols=8; rows=math.ceil(len(seq)/cols)
sheet=np.zeros((rows*FH,cols*FW,4),np.uint8)
for i,f in enumerate(seq):
    r,c=divmod(i,cols)
    img=np.zeros((FH,FW,4),np.uint8)
    for v in np.unique(f):
        if v==-2: continue
        rgb=OUTLINE if v==-1 else pal_ext[v]
        img[f==v]=list(rgb)+[255]
    sheet[r*FH:(r+1)*FH,c*FW:(c+1)*FW]=img
Image.fromarray(sheet).save('knight/hero_knight.png')
json.dump({'frameWidth':FW,'frameHeight':FH,'anims':meta},open('knight/meta.json','w'))
print(meta, sheet.shape)
# preview 3x sobre fundo
big=Image.fromarray(sheet).resize((sheet.shape[1]*3,sheet.shape[0]*3),Image.NEAREST)
bg=Image.new('RGBA',big.size,(45,40,50,255)); bg.alpha_composite(big); bg.save('knight/preview.png')
