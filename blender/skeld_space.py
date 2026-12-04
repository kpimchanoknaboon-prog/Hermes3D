import numpy as np, random
from PIL import Image, ImageFilter
W,H=1920,1080; rng=np.random.default_rng(7); random.seed(7)
def fbm(oct=6, base=6):
    acc=np.zeros((H,W)); amp=1; tot=0
    for o in range(oct):
        n=base*2**o; small=rng.random((max(2,int(n*H/W))+1, n+1))
        im=Image.fromarray((small*255).astype(np.uint8)).resize((W,H),Image.BICUBIC)
        acc+=np.asarray(im,float)/255*amp; tot+=amp; amp*=0.72
    return acc/tot
cloud=fbm(8,4); lanes=fbm(7,8); tint=fbm(3,3)
x=np.linspace(0,1,W)[None,:]; y=np.linspace(0,1,H)[:,None]
mask=np.clip((x-0.66)/0.22,0,1)**1.2 * (0.75+0.25*np.sin(y*3.1))
d=np.clip((cloud-0.36)*2.6,0,1)**1.3 * mask
d=d*np.clip(0.35+(lanes-0.35)*2.0,0,1)
c1=np.array([118,92,160]); c2=np.array([80,96,150])
t=np.clip(tint*1.6-0.3,0,1)[...,None]
img=(c1*(1-t)+c2*t)*d[...,None]*0.62
for _ in range(900):
    sx=random.randrange(W); sy=random.randrange(H)
    b=random.random()**3*140+20
    if random.random()<0.4+0.6*mask[sy,sx]:
        img[sy,sx]+=b
        if b>110:
            for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): img[min(H-1,max(0,sy+dy)),min(W-1,max(0,sx+dx))]+=b*0.35
out=Image.fromarray(np.clip(img,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
out.save('skeld-space.jpg',quality=88)
a=np.asarray(out).astype(float); print(a.max(), a[:, int(W*0.85)].mean(0), a[:, :int(W*0.5)].mean(), np.percentile(a[:, int(W*0.8):],99,axis=(0,1)))
