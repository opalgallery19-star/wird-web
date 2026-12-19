from PIL import Image
import os, sys
from collections import deque

def load(p): return Image.open(p).convert('RGB')

def dark_mask(im, thr=150):
    px = im.load(); W,H = im.size
    M = [[False]*W for _ in range(H)]
    for y in range(H):
        row = M[y]
        for x in range(W):
            r,g,b = px[x,y]
            if (g - r) > 8 or (r+g+b)/3 < 175: row[x] = True
    return M

def components(M, W, H):
    seen = [[False]*W for _ in range(H)]
    comps = []
    for y in range(H):
        for x in range(W):
            if M[y][x] and not seen[y][x]:
                q = deque([(x,y)]); seen[y][x] = True; pts = []
                while q:
                    cx,cy = q.popleft(); pts.append((cx,cy))
                    for dx,dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
                        nx,ny = cx+dx, cy+dy
                        if 0<=nx<W and 0<=ny<H and M[ny][nx] and not seen[ny][nx]:
                            seen[ny][nx] = True; q.append((nx,ny))
                xs=[p[0] for p in pts]; ys=[p[1] for p in pts]
                comps.append((len(pts),(min(xs),min(ys),max(xs),max(ys)),pts))
    return comps

def remove_and_inpaint(im, rect, thr=150, pad=2):
    """Remove dark components whose bbox lies inside rect; fill per row by horizontal
    interpolation between the nearest non-removed pixels."""
    W,H = im.size
    px = im.load()
    M = dark_mask(im, thr)
    comps = components(M, W, H)
    rx0,ry0,rx1,ry1 = rect
    kill = [[False]*W for _ in range(H)]
    nremoved = 0
    for area,(bx0,by0,bx1,by1),pts in comps:
        if bx0>=rx0 and by0>=ry0 and bx1<=rx1 and by1<=ry1:
            nremoved += 1
            for (x,y) in pts:
                for yy in range(max(0,y-pad), min(H,y+pad+1)):
                    for xx in range(max(0,x-pad), min(W,x+pad+1)):
                        kill[yy][xx] = True
    if not kill[0] and nremoved==0:
        print('  nothing to remove'); return im, 0
    # bbox of killed pixels
    ys=[y for y in range(H) if any(kill[y])]
    if not ys: print('  nothing to remove'); return im, 0
    y0b,y1b=min(ys),max(ys)
    xs=[x for x in range(W) for y in range(H) if kill[y][x]]
    x0b,x1b=min(xs),max(xs)
    # build a soft blurred fill over that bbox by per-row horizontal interpolation
    out = im.copy(); op = out.load()
    fill = im.copy(); fp = fill.load()
    for y in range(H):
        x = 0
        while x < W:
            if kill[y][x]:
                s = x
                while x < W and kill[y][x]: x += 1
                e = x-1
                # nearest clean pixels left/right
                L = None; R = None
                xx = s-1
                while xx >= 0:
                    if not kill[y][xx]: L = px[xx,y]; break
                    xx -= 1
                xx = e+1
                while xx < W:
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
    from PIL import ImageFilter
    fill = fill.filter(ImageFilter.GaussianBlur(10))
    # mask: dilated kill, feathered
    mask = Image.new('L',(W,H),0); mp = mask.load()
    for y in range(H):
        for x in range(W):
            if kill[y][x]:
                for yy in range(max(0,y-2),min(H,y+3)):
                    for xx in range(max(0,x-2),min(W,x+3)):
                        mp[xx,yy]=255
    mask = mask.filter(ImageFilter.GaussianBlur(6))
    out.paste(fill,(0,0),mask)
    return out, nremoved

jobs = [
    ('/downloads/wird-name/hero-art.webp', (300,95,575,215), '/tmp/v33/img/home/hero-art.webp'),
    ('/downloads/wird-name/splash.png',    (300,600,770,940), '/tmp/v33/img/splash.webp'),
]
for src, rect, dst in jobs:
    im = load(src)
    print(src, im.size, 'rect', rect)
    out, n = remove_and_inpaint(im, rect)
    print('  removed components:', n)
    out.save(dst, 'WEBP', quality=90, method=6)
    print('  saved', dst, os.path.getsize(dst))
