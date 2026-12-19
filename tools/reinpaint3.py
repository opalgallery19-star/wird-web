from PIL import Image, ImageFilter
import os

def ink(p):
    r,g,b = p
    # green ink on cream: red never exceeds green in the cream background
    return (g - r) > -2

def clean(path, box, exclude, dst, quality=90):
    im = Image.open(path).convert('RGB')
    W,H = im.size
    px = im.load()
    x0,y0,x1,y1 = box
    ex0,ey0,ex1,ey1 = exclude
    kill = [[False]*W for _ in range(H)]
    n=0
    for y in range(y0, y1+1):
        for x in range(x0, x1+1):
            if ex0 <= x <= ex1 and ey0 <= y <= ey1:
                continue
            if ink(px[x,y]):
                kill[y][x] = True; n+=1
    print(f'{path}: kill {n} px in {box} excl {exclude}')
    out = im.copy(); op = out.load()
    fill = im.copy(); fp = fill.load()
    for y in range(y0, y1+1):
        x = x0
        while x <= x1:
            if kill[y][x]:
                s = x
                while x <= x1 and kill[y][x]: x += 1
                e = x-1
                L = R = None
                xx = s-1
                while xx >= max(0,x0-40):
                    if not kill[y][xx]: L = px[xx,y]; break
                    xx -= 1
                xx = e+1
                while xx <= min(W-1,x1+40):
                    if not kill[y][xx]: R = px[xx,y]; break
                    xx += 1
                if L is None: L = R
                if R is None: R = L
                if L is None: continue
                w = e-s+1
                for i in range(w):
                    t = (i+0.5)/w
                    fp[s+i,y] = (int(L[0]*(1-t)+R[0]*t), int(L[1]*(1-t)+R[1]*t), int(L[2]*(1-t)+R[2]*t))
            else:
                x += 1
    fill = fill.filter(ImageFilter.GaussianBlur(3))
    mask = Image.new('L',(W,H),0); mp = mask.load()
    for y in range(y0, y1+1):
        for x in range(x0, x1+1):
            if kill[y][x]:
                for yy in range(max(0,y-2), min(H,y+3)):
                    for xx in range(max(0,x-2), min(W,x+3)):
                        mp[xx,yy] = 255
    mask = mask.filter(ImageFilter.GaussianBlur(2.5))
    out.paste(fill, (0,0), mask)
    out.save(dst, 'WEBP', quality=quality, method=6)
    print('  saved', dst, os.path.getsize(dst))

clean('/downloads/wird-name/hero-art.webp', (300,112,570,206), (388,112,422,120), '/tmp/v33/img/home/hero-art.webp')
clean('/downloads/wird-name/splash.png',    (330,656,730,900), (0,0,0,0),          '/tmp/v33/img/splash.webp')
