from PIL import Image, ImageFilter
import os, random

def ink(p):
    r,g,b = p
    return (g - r) > -2

def clean(path, box, exclude, dst, quality=90, seed=3, F=3):
    random.seed(seed)
    im = Image.open(path).convert('RGB')
    W,H = im.size
    px = im.load()
    x0,y0,x1,y1 = box
    ex0,ey0,ex1,ey1 = exclude
    inside = lambda x,y: (x0<=x<=x1 and y0<=y<=y1 and not (ex0<=x<=ex1 and ey0<=y<=ey1))

    def cleanpx(x,y,dy,dx):
        for k in range(0,60):
            xx=x+dx*k; yy=y+dy*k
            if not (0<=xx<W and 0<=yy<H): break
            if not ink(px[xx,yy]): return px[xx,yy]
        return None

    T=[cleanpx(x,y0,-1,0) or (240,235,205) for x in range(W)]
    B=[cleanpx(x,y1, 1,0) or (240,235,205) for x in range(W)]
    L=[cleanpx(x0,y, 0,-1) or (240,235,205) for y in range(H)]
    R=[cleanpx(x1,y, 0, 1) or (240,235,205) for y in range(H)]
    fill = im.copy(); fp = fill.load()
    for y in range(y0,y1+1):
        v = (y-y0)/max(1,(y1-y0))
        for x in range(x0,x1+1):
            if not inside(x,y): continue
            u = (x-x0)/max(1,(x1-x0))
            t=T[x]; b=B[x]; l=L[y]; r=R[y]
            n = random.gauss(0,1.2)
            col=[]
            for i in range(3):
                val = 0.5*((1-v)*t[i]+v*b[i]) + 0.5*((1-u)*l[i]+u*r[i]) + n
                col.append(int(max(0,min(255,val))))
            fp[x,y]=tuple(col)
    fill = fill.filter(ImageFilter.GaussianBlur(1.2))
    mask = Image.new('L',(W,H),0); mp = mask.load()
    for y in range(y0,y1+1):
        for x in range(x0,x1+1):
            if not inside(x,y): continue
            d = min(x-x0, x1-x, y-y0, y1-y)
            mp[x,y] = 255 if d>=F else int(255*(d+1)/(F+1))
    mask = mask.filter(ImageFilter.GaussianBlur(1.0))
    out = im.copy()
    out.paste(fill,(0,0),mask)
    # touch-up: any ink still visible inside the box gets replaced by the fill colour at full opacity
    op = out.load()
    fixed = 0
    for y in range(y0,y1+1):
        for x in range(x0,x1+1):
            if not inside(x,y): continue
            if ink(op[x,y]) or sum(op[x,y])/3 < 200:
                src = fp[x,y]
                for yy in range(max(0,y-1),min(H,y+2)):
                    for xx in range(max(0,x-1),min(W,x+2)):
                        if inside(xx,yy):
                            op[xx,yy] = src
                fixed += 1
    print('  touch-up px', fixed)
    out = out.filter(ImageFilter.GaussianBlur(0.4))
    out.save(dst,'WEBP',quality=quality,method=6)
    print('  saved',dst,os.path.getsize(dst))

clean('/downloads/wird-name/hero-art.webp', (300,108,570,207), (386,108,466,121), '/tmp/v33/img/home/hero-art.webp', F=5)
clean('/downloads/wird-name/splash.png',    (326,644,740,900), (0,0,0,0),          '/tmp/v33/img/splash.webp', F=9)
