# Branch cards: 4 x 2 cells of 512 px. Row 0: plane A, plane B, plane C (tip), pine. Row 1: cypress, palm frond, -, -.
import cv2,numpy as np
rng=np.random.default_rng(4); C=1024
col=cv2.imread('ls010/LeafSet010_2K-JPG_Color.jpg').astype(np.float32)/255; op=cv2.imread('ls010/LeafSet010_2K-JPG_Opacity.jpg',0).astype(np.float32)/255; nor=cv2.imread('ls010/LeafSet010_2K-JPG_NormalGL.jpg')[...,::-1].astype(np.float32)/127.5-1
col=col**2.2; n,lab,st,_=cv2.connectedComponentsWithStats((op>.5).astype(np.uint8)); L=[]
for i in range(1,n):
    x,y,w,h,a=st[i]
    if a<20000: continue
    m=(lab[y:y+h,x:x+w]==i)*op[y:y+h,x:x+w]; rows=np.where(m.sum(1)>0)[0]; stem=int(np.median(np.where(m[h-6]>.3)[0])) if (m[h-6]>.3).any() else w//2
    L.append((col[y:y+h,x:x+w],m,nor[y:y+h,x:x+w],stem)); print(w,h,stem)
mean=np.concatenate([c[m>.9] for c,m,_,_ in L]).mean(0); print('mean',mean)
class Card:
    def __init__(s): s.c=np.zeros((C,C,3),np.float32); s.a=np.zeros((C,C),np.float32); s.n=np.zeros((C,C,3),np.float32); s.n[...,2]=1
    def put(s,c,m,n): s.c=s.c*(1-m[...,None])+c*m[...,None]; s.n=s.n*(1-m[...,None])+n*m[...,None]; s.a=np.maximum(s.a,m)
    def leaf(s,px,py,ang,size,shade,tilt):
        c,m,nn,stem=L[rng.integers(len(L))]; h,w=m.shape; k=size/h; sx=k*np.cos(tilt[0]); sy=k*np.cos(tilt[1]); ca,sa=np.cos(ang),np.sin(ang)
        M=np.array([[ca*sx,-sa*sy,0],[sa*sx,ca*sy,0]],np.float32); q=M[:,:2]@np.array([stem,h]); M[:,2]=[px-q[0],py-q[1]]
        cc=cv2.warpAffine(c,M,(C,C),flags=cv2.INTER_AREA); mm=np.clip(cv2.warpAffine(m,M,(C,C),flags=cv2.INTER_AREA),0,1); q=cv2.warpAffine(nn,M,(C,C)); nx=q[...,0]*ca+q[...,1]*sa+np.sin(tilt[0])*.9*ca-np.sin(tilt[1])*.9*sa; ny=-q[...,0]*sa+q[...,1]*ca+np.sin(tilt[0])*.9*sa*-1-np.sin(tilt[1])*.9*ca
        cc=cc/np.maximum(mm,1e-3)[...,None]; s.put(np.clip(np.dstack([cc[...,1]*.45+cc[...,2]*.5,cc[...,1],cc[...,2]])/np.array([mean[1]*.45+mean[2]*.5,mean[1],mean[2]])*.42,0,2).astype(np.float32)*shade,mm,np.dstack([nx,ny,np.maximum(q[...,2],.4)]))
    def line(s,p,q,w0,w1,c):
        N=max(2,int(np.hypot(q[0]-p[0],q[1]-p[1])/3)); m=np.zeros((C,C),np.uint8)
        for t in np.linspace(0,1,N): cv2.circle(m,(int((p[0]+(q[0]-p[0])*t)*8),int((p[1]+(q[1]-p[1])*t)*8)),int((w0+(w1-w0)*t)*8),255,-1,cv2.LINE_AA,3)
        m=m.astype(np.float32)/255; s.put(np.ones((C,C,3),np.float32)*np.array(c,np.float32),m,np.dstack([np.zeros((C,C)),np.zeros((C,C)),np.ones((C,C))]).astype(np.float32))
def plane(nl,size,spread):
    k=Card(); base=np.array([C/2,C*.98]); tw=[]
    for j in range(5):
        a=(j-2)*spread+rng.normal(0,.08); l=C*(.80-.09*abs(j-2)); p=base+[0,-j%2*60]; tw.append((p,a,l))
    for p,a,l in tw:
        q=p+l*np.array([np.sin(a),-np.cos(a)]); k.line(p,q,6,2,[.12,.17,.20])
    lv=[]
    for p,a,l in tw:
        for i in range(nl//5):
            t=.22+.80*(i+rng.random())/(nl//5); lv.append((p+l*t*np.array([np.sin(a),-np.cos(a)]),a+(1 if i%2 else -1)*rng.uniform(.5,1.5),t))
    lv=[lv[i] for i in rng.permutation(len(lv))]
    for i,(p,a,t) in enumerate(lv): k.leaf(p[0],p[1],a,size*rng.uniform(.7,1.15),.50+.62*i/len(lv)+rng.uniform(-.08,.08),rng.uniform(-.75,.75,2))
    return k
def pine():
    k=Card()
    for i in range(30):
        a=rng.random()*6.283; r=np.sqrt(rng.random())*C*.34; p=np.array([C/2+np.cos(a)*r,C/2+np.sin(a)*r]); sh=.45+.7*i/30; m=np.zeros((C,C),np.uint8); 
        for j in range(64):
            b=j/64*6.283+rng.normal(0,.1); l=C*rng.uniform(.07,.155); q=p+l*np.array([np.cos(b),np.sin(b)-.25]); cv2.line(m,(int(p[0]*8),int(p[1]*8)),(int(q[0]*8),int(q[1]*8)),255,3,cv2.LINE_AA,3)
        g=np.array([.30,.44,.40],np.float32)*sh*rng.uniform(.85,1.15); yy,xx=np.mgrid[0:C,0:C]; k.put(np.ones((C,C,3),np.float32)*g,m.astype(np.float32)/255,np.dstack([(xx-p[0])/(C*.14),-(yy-p[1])/(C*.14),np.ones((C,C))*.7]).clip(-1,1).astype(np.float32))
    return k
def cypress():
    k=Card()
    for i in range(75):
        p=np.array([C*rng.uniform(.14,.86),C*rng.uniform(.30,.97)]); a=rng.normal(0,.28); l=C*rng.uniform(.20,.32); m=np.zeros((C,C),np.uint8)
        for j in range(46):
            t=j/46; q=p+l*t*np.array([np.sin(a),-np.cos(a)]); w=(l*.26*(1-t)**.7+4)*rng.uniform(.35,1.1)
            for s in (-1,1): b=a+s*rng.uniform(.4,.85); e=q+w*np.array([np.sin(b),-np.cos(b)]); cv2.line(m,(int(q[0]*8),int(q[1]*8)),(int(e[0]*8),int(e[1]*8)),255,5,cv2.LINE_AA,3)
        sh=.42+.75*i/75; k.put(np.ones((C,C,3),np.float32)*np.array([.32,.44,.38],np.float32)*sh,m.astype(np.float32)/255,np.dstack([np.full((C,C),rng.uniform(-.6,.6)),np.full((C,C),rng.uniform(-.2,.6)),np.full((C,C),.7)]).astype(np.float32))
    return k
def palm():
    k=Card(); X=C/2
    for i in range(74):
        t=i/74; y=C*(.985-.93*t); l=C*.47*np.sin(min(1,.10+t*.97)*np.pi)**.55
        for s in (-1,1):
            b=s*(1.15-.55*t+rng.normal(0,.05)); e=np.array([X,y])+l*np.array([np.sin(b),-np.cos(b)]); w=C*.0052; d=np.array([np.cos(b),np.sin(b)])*w; mid=np.array([X,y])*.55+e*.45+[0,rng.normal(0,3)]
            for side,sh in ((1,1.1),(-1,.72)):
                m=np.zeros((C,C),np.uint8); cv2.fillPoly(m,[(np.array([[X,y],mid+d*side,e+[0,C*.012]])*8).astype(np.int32)],255,cv2.LINE_AA,3); k.put(np.ones((C,C,3),np.float32)*np.array([.33,.46,.40],np.float32)*sh*rng.uniform(.85,1.1),m.astype(np.float32)/255,np.dstack([np.full((C,C),side*.5*s),np.full((C,C),.1),np.full((C,C),.8)]).astype(np.float32))
    k.line((X,C*.99),(X,C*.04),9,2,[.25,.42,.46]); return k
cells=[plane(70,205,.36),plane(55,225,.42),plane(40,235,.30),pine(),cypress(),palm(),None,None]
A=np.zeros((1024,2048,4),np.uint8); N=np.zeros((1024,2048,3),np.uint8); N[...]=(255,128,128)
for i,k in enumerate(cells):
    if k is None: continue
    y,x=(i//4)*512,(i%4)*512; f=lambda a:cv2.resize(a,(512,512),interpolation=cv2.INTER_AREA); al=f(k.a); pm=f(k.c*k.a[...,None]); c=pm/np.maximum(al,1e-3)[...,None]
    # bleed colour outwards so that small mips keep it
    w=al.copy()
    for sg in (2,6,18,50): b=cv2.GaussianBlur(pm,(0,0),sg); bw=cv2.GaussianBlur(al,(0,0),sg)[...,None]; t=np.clip(w*8,0,1)[...,None]; c=np.where(t<1,c*t+(b/np.maximum(bw,1e-4))*(1-t),c); w=np.maximum(w,np.clip(bw[...,0]*3,0,1))
    A[y:y+512,x:x+512,:3]=(np.clip(c,0,1)**(1/2.2)*255); A[y:y+512,x:x+512,3]=al*255; e=4; 
    for s in (np.s_[y:y+e,x:x+512],np.s_[y+512-e:y+512,x:x+512],np.s_[y:y+512,x:x+e],np.s_[y:y+512,x+512-e:x+512]): A[s][...,3]=0
    n=f(k.n); n/=np.linalg.norm(n,axis=2,keepdims=True)+1e-6; N[y:y+512,x:x+512]=((n[...,::-1]*.5+.5)*255)
cv2.imwrite('../public/light/leaves.webp',A,[cv2.IMWRITE_WEBP_QUALITY,88]); cv2.imwrite('../public/light/leaves_n.webp',N,[cv2.IMWRITE_WEBP_QUALITY,82])
b=[]
for nme,g in (('bark_platanus',1.0),('pine_bark',1.0),('palm_bark',1.0)):
    t=cv2.imread(f'bk/{nme}_diff_1k.jpg').astype(np.float32)/255; h=cv2.imread(f'bk/{nme}_disp_1k.jpg',0).astype(np.float32)/255; t=cv2.resize(t[:,:],(512,1024)); h=cv2.resize(h,(512,1024)); h=(h-h.min())/(h.max()-h.min()); b.append(np.dstack([t,h]))
B=(np.hstack(b)*255).astype(np.uint8); cv2.imwrite('../public/light/bark.webp',B,[cv2.IMWRITE_WEBP_QUALITY,84])
bg=np.zeros((1024,2048,3))+[200,190,180]; al=A[...,3:]/255.; cv2.imwrite('at.jpg',cv2.resize(np.vstack([A[...,:3]*al+bg*(1-al),N[:512]]),None,fx=.75,fy=.75))
import os; print([os.path.getsize('../public/light/'+f) for f in os.listdir('../public/light')])
