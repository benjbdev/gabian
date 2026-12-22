import cv2,numpy as np
a=cv2.imread('th/kloppenheim_05_puresky.jpg').astype(np.float32)/255; H,W=a.shape[:2]
lin=a**2.2; a0,a1=int(H*(.5-80/180)),int(H*.5); L=lin[a0:a1]
b,g,r=[L[...,i] for i in range(3)]
q=np.clip(r/(b+1e-3),0,1.3)                        # clouds are white, sky is blue
s=cv2.resize(q,(W//8,L.shape[0]//8),interpolation=cv2.INTER_AREA)
pad=200; s=np.hstack([s[:,-pad:],s,s[:,:pad]])
bg=cv2.erode(cv2.GaussianBlur(s,(0,0),1.5),np.ones((9,61),np.uint8)); bg=cv2.GaussianBlur(bg,(0,0),sigmaX=26,sigmaY=5)[:,pad:-pad]
bg=cv2.resize(bg,(W,L.shape[0]),interpolation=cv2.INTER_CUBIC)
al=np.clip((q-bg-.035)/(np.maximum(.97-bg,.12))*1.25,0,1)
el=(1-np.linspace(0,1,L.shape[0]))*80
al*=np.clip((el-.4)/2.5,0,1)[:,None]; al*=np.clip((66-el)/10,0,1)[:,None]     # the high veil near the zenith holds the sun: drop it
lum=(.3*r+.6*g+.1*b); m=al>.35
# shading relative to the brightest cloud nearby
w=(al>.5).astype(np.float32); hi=cv2.dilate(lum*w,np.ones((61,121),np.uint8)); hi=cv2.GaussianBlur(hi,(0,0),40); hi=np.maximum(hi,.25)
sh=np.clip(lum/hi,0,1.1)/1.1
wf=(al>.62).astype(np.float32); f=np.full_like(sh,.8)
for sg in (60,25,10,4):
    a_=cv2.GaussianBlur(wf,(0,0),sg); v_=cv2.GaussianBlur(sh*wf,(0,0),sg)/(a_+1e-4); k_=np.clip(a_*6,0,1); f=f*(1-k_)+v_*k_
k_=np.clip((al-.45)/.4,0,1); sh=np.clip(sh*k_+f*(1-k_),0,1)
print(al.mean(),L.shape); 
# cirrus wisps from another CC0 sky into blue
c=cv2.imread('th/autumn_field_puresky.jpg').astype(np.float32)/255; c=(c**2.2)[a0:a1]; q=c[...,2]/(c[...,0]+1e-3); s=cv2.resize(q,(W//8,c.shape[0]//8),interpolation=cv2.INTER_AREA)
bg=cv2.GaussianBlur(cv2.erode(cv2.GaussianBlur(s,(0,0),2),np.ones((25,41),np.uint8)),(0,0),18); ci=np.clip((q-cv2.resize(bg,(W,c.shape[0]),interpolation=cv2.INTER_CUBIC)-.05)*3.2,0,1)
X=np.arange(W)/W; ci*=(np.clip((X-.665)/.05,0,1)*np.clip((.84-X)/.05,0,1))[None]*(np.clip((el-6)/8,0,1)*np.clip((44-el)/8,0,1))[:,None]
ci=np.clip((ci-.13)/.87,0,1); ci=cv2.GaussianBlur(ci,(0,0),4); ci=np.roll(ci,int(W*.36),1)
o=np.dstack([ci,al,sh]); o=cv2.resize(o,(6144,int(6144/360*80)),interpolation=cv2.INTER_AREA); o=(np.clip(o,0,1)*255).astype(np.uint8)   # file: R shade, G cumulus, B cirrus
import os; os.makedirs('../public/light',exist_ok=True)
cv2.imwrite('../public/light/clouds.webp',o,[cv2.IMWRITE_WEBP_QUALITY,86]); print(o.shape,os.path.getsize('../public/light/clouds.webp'))
v=np.vstack([cv2.resize(o,(1800,400)),cv2.cvtColor(o[400:,2500:4300,1],cv2.COLOR_GRAY2BGR)[:700],cv2.cvtColor(o[400:,2500:4300,2],cv2.COLOR_GRAY2BGR)[:700]]); cv2.imwrite('cl.jpg',v)
