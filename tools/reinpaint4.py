from PIL import Image, ImageFilter
import os

def ink(p):
    r,g,b = p
    return (g - r) > -2

def clean(path, box, exclude, dst, quality=90):
    im = Image.open(path).convert('RGB')
    W,H = im.size
    px = im.load()
    x0,y0,x1,y1 = box
    ex0,ey0,ex1,ey1 = exclude
    fill = im.copy(); fp = fill.load()
    inside = lambda x,y: (x0<=x<=x1 and y0<=y<=y1 and not (ex0<=x<=ex1 and ey0<=y<=ey1))
    for x in range(x0, x1+1):
        # nearest clean rows above / below the box for this column
        ya = None; yb = None
        y = y0-1
        while y >= max(0,y0-60):
            if not ink(px[x,y]): ya = y; break
            y -= 1
        y = y1+1
        while y <= min(H-1,y1+60):
            if not ink(px[x,y]): yb = y; break
            y += 1
        A = px[x,ya] if ya is not None else (px[x,yb] if yb is not None else None)
        B = px[x,yb] if yb is not None else A
        if A is None: continue
        for y in range(y0, y1+1):
            if not inside(x,y): continue
            t = (y-ya)/(yb-ya) if (ya is not None and yb is not None and yb!=ya) else 0.5
            t = max(0.0,min(1.0,t))
            fp[x,y] = (int(A[0]*(1-t)+B[0]*t), int(A[1]*(1-t)+B[1]*t), int(A[2]*(1-t)+B[2]*t))
    fill = fill.filter(ImageFilter.BoxBlur((3,0))).filter(ImageFilter.GaussianBlur(1.2))
    # feather composite mask over the box (excluding the keep zone)
    mask = Image.new('L',(W,H),0); mp = mask.load()
    F = 3
    for y in range(y0, y1+1):
        for x in range(x0, x1+1):
            if not inside(x,y): continue
            d = min(x-x0, x1-x, y-y0, y1-y)
            mp[x,y] = 255 if d>=F else int(255*(d+1)/(F+1))
    mask = mask.filter(ImageFilter.GaussianBlur(1.0))
    out = im.copy()
    out.paste(fill, (0,0), mask)
    out.save(dst, 'WEBP', quality=quality, method=6)
    print('  saved', dst, os.path.getsize(dst))

clean('/downloads/wird-name/hero-art.webp', (300,108,570,207), (378,108,478,121), '/tmp/v33/img/home/hero-art.webp')
clean('/downloads/wird-name/splash.png',    (330,656,730,900), (0,0,0,0),          '/tmp/v33/img/splash.webp')
