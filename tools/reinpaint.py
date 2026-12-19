from PIL import Image, ImageFilter
import random, os

def load(p): return Image.open(p).convert('RGB')

def inpaint_h(im, rect, feather=5, seed=11):
    """Fill rect by horizontal linear interpolation between the clean columns just
    outside the rect (per row), plus matched grain, feathered at the edges."""
    random.seed(seed)
    x0,y0,x1,y1 = rect
    W,H = im.size
    px = im.load()
    w = x1-x0+1; h = y1-y0+1
    fill = Image.new('RGB',(w,h)); fp = fill.load()
    for j in range(h):
        y = y0+j
        # average 3 clean columns on each side
        def side(xs):
            r=g=b=0
            for x in xs:
                xx=max(0,min(W-1,x)); p=px[xx,y]; r+=p[0]; g+=p[1]; b+=p[2]
            n=len(xs); return (r/n,g/n,b/n)
        L = side([x0-2,x0-3,x0-4]); R = side([x1+2,x1+3,x1+4])
        for i in range(w):
            t = (i+0.5)/w
            n = random.gauss(0,1.5)
            fp[i,j]=(int(max(0,min(255,L[0]*(1-t)+R[0]*t+n))),
                     int(max(0,min(255,L[1]*(1-t)+R[1]*t+n))),
                     int(max(0,min(255,L[2]*(1-t)+R[2]*t+n))))
    fill = fill.filter(ImageFilter.GaussianBlur(0.7))
    mask = Image.new('L',(w,h),0); mp = mask.load()
    for j in range(h):
        for i in range(w):
            d = min(i, j, w-1-i, h-1-j)
            mp[i,j] = 255 if d>=feather else int(255*(d+1)/(feather+1))
    im.paste(fill,(x0,y0),mask)
    return im

def diag(im, rect, thr=150):
    x0,y0,x1,y1 = rect
    px = im.load()
    for y in (y0-6,y0-4,y0-2,y0-1,y1+1,y1+2,y1+4,y1+6):
        c=sum(1 for x in range(x0,x1+1) if sum(px[x,y])/3<thr)
        print(f'   row {y}: dark {c}')

jobs = [
    ('/downloads/wird-name/hero-art.webp', (312,112,560,202), '/tmp/v33/img/home/hero-art.webp'),
    ('/downloads/wird-name/splash.png',    None,               '/tmp/v33/img/splash.webp'),
]
for src, rect, dst in jobs:
    im = load(src)
    if rect is None:
        # splash: find the drawn word only (below the sprig, above the WIRD line)
        px = im.load(); xs=[]; ys=[]
        for y in range(630,946):
            for x in range(250,850):
                if sum(px[x,y])/3 < 150: xs.append(x); ys.append(y)
        print(src,'word bbox', (min(xs),min(ys),max(xs),max(ys)))
        rect = (min(xs)-6, max(min(ys)-6,626), max(xs)+6, max(ys)+6)
    print(src,'rect',rect); diag(im,rect)
    out = inpaint_h(im, rect)
    out.save(dst,'WEBP',quality=90,method=6)
    print(' saved',dst,os.path.getsize(dst))
