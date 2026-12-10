"""重新算出網站的場景圖：主視覺、層板、木框、格柵牆。

用法（需要 Blender 4.5，以及 Python 的 numpy 與 pillow）：
    python tools/scene/build.py "C:/路徑/blender.exe"

想換主視覺相框裡的作品，替換 prints/ 裡的 left.jpg（約 1.41:1）、middle.jpg（約 0.71:1）、right.jpg（約 0.83:1）。
"""
import os,subprocess,sys
import numpy as np
from PIL import Image
HERE=os.path.dirname(os.path.abspath(__file__)); R=HERE+'/out/'; O=os.path.join(HERE,'..','..','assets','img','scene','')
os.makedirs(R,exist_ok=True)
JOBS=[('hero','hero_on',2880,1640,320,'wide',1),('hero','hero_off',2880,1640,320,'wide',0),('hero','heroM_on',1400,1400,320,'mob',1),('hero','heroM_off',1400,1400,320,'mob',0),
      ('shelf','shelf_on',2880,1000,256,1),('shelf','shelf_off',2880,1000,256,0),('panel','panel',1600,1500,256)]
def blender(script,*args): subprocess.run([sys.argv[1],'-b','--factory-startup','-P',f'{HERE}/{script}.py','--',*map(str,args)],check=True,stdout=subprocess.DEVNULL)
for script,name,w,h,samples,*extra in JOBS: print('render',name,flush=True); blender(script,w,h,samples,R+name+'.png',*extra)
for tone in ('oak','walnut'): print('render frame',tone,flush=True); blender('frame',800,200,R+f'frame_{tone}.png',tone)
PAGE=np.array([253,252,250])/255
def enc(y): return np.where(y<=.0031308,y*12.92,1.055*np.clip(y,1e-6,None)**(1/2.4)-.055)
def dec(y): return np.where(y<=.04045,y/12.92,((y+.055)/1.055)**2.4)
def tm(x,knee=.80,desat=.55):
    x=np.maximum(x,0); m=x.max(-1,keepdims=True)+1e-6; k=knee; mm=np.where(m<k,m,k+(1-k)*(1-np.exp(-(m-k)/(1-k))))
    y=x*(mm/m); over=np.clip((m-1.0)/3.2,0,1)**.8; return enc(y+(mm-y)*over*desat)
def inv_tm_white():  # linear value that tone-maps onto the page colour
    t=dec(PAGE); lo=t.max(); k=.80; return t*( (k-(1-k)*np.log(1-(lo-k)/(1-k)))/lo )
W=inv_tm_white(); rng=np.random.default_rng(2); ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def save(img,name,q=90):
    out=np.clip(np.round(img*255),0,255).astype(np.uint8); im=Image.fromarray(out); im.save(O+name+'.webp',quality=q,method=6); print(name,im.size,os.path.getsize(O+name+'.webp')//1024,'KB'); return im
def load(n): return np.load(R+n+'.npy')[...,:3].astype(np.float64)
# shelf tile: far field becomes exactly the page colour, so it repeats down the page without a seam
on,off=load('shelf_on'),load('shelf_off'); far=on[4:40].mean((0,1)); H=on.shape[0]; y=(np.arange(H)/H)[:,None,None]
fade=ss(.10,.42,y)*(1-ss(.86,1.0,y))
for a,n in ((on,'shelf-on'),(off,'shelf-off')):
    x=tm(a/far*W); x=PAGE*(1-fade)+x*fade; save(x,n,94)
# hero: normalise to the brightest quiet wall, dissolve the foot into the page
for base,n in (('hero','hero'),('heroM','hero-m')):
    a,b=load(base+'_on'),load(base+'_off'); ref=a[30:160,60:900].mean((0,1)) if base=='hero' else a[20:120,40:700].mean((0,1))
    H=a.shape[0]; y=(np.arange(H)/H)[:,None,None]; f=1-ss(.80,.995,y); t=1-ss(0,.22,y)
    for im,s in ((a,'-on'),(b,'-off')):
        x=tm(im/ref*W); f=f*ss(0,.16,y) if base=='hero' else f*ss(0,.10,y); x=PAGE*(1-f)+x*f; save(x,n+s,93)
Image.open(R+'panel.png').convert('RGB').crop((330,328,1260,1372)).save(O+'oak-wall.webp',quality=86,method=6)
for n in ('oak','walnut'): Image.open(R+f'frame_{n}.png').save(O+f'frame-{n}.webp',quality=92,method=6)
print({f:os.path.getsize(O+f)//1024 for f in os.listdir(O)})
