from PIL import Image, ImageFilter
import numpy as np

def ink_mask(arr, region):
    """Green wordmark ink inside region, dilated."""
    x0, y0, x1, y1 = region
    sub = arr[y0:y1, x0:x1]
    r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
    m = (g > 45) & (g - r > 22) & (g - b > 12) & (r < 150)
    m = m.astype(np.uint8) * 255
    mi = Image.fromarray(m).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MaxFilter(9))
    out = np.zeros(arr.shape[:2], bool)
    out[y0:y1, x0:x1] = np.array(mi) > 0
    return out

def laplace_fill(im, mask, iters=600):
    a = np.array(im.convert('RGB')).astype(np.float32)
    known = ~mask
    # seed unknown with the mean of known pixels near the region
    fill = a[known].mean(axis=0)
    a[mask] = fill
    for _ in range(iters):
        # 4-neighbour average, keep known pixels fixed
        nb = np.zeros_like(a)
        nb[1:-1, 1:-1] = (a[:-2, 1:-1] + a[2:, 1:-1] + a[1:-1, :-2] + a[1:-1, 2:]) / 4.0
        a[mask] = nb[mask]
    return a

def texture_blend(a_filled, im_orig, mask, dx, strength=0.45):
    src = np.array(im_orig.convert('RGB')).astype(np.float32)
    h, w = mask.shape
    idx = np.arange(w) + dx
    valid = (idx >= 0) & (idx < w)
    shifted = np.zeros_like(src)
    shifted[:, valid] = src[:, idx[valid]]
    out = a_filled.copy()
    out[mask] = a_filled[mask] * (1 - strength) + shifted[mask] * strength
    return out

def soft_seam(im, mask, blur=2.0):
    a = np.array(im.convert('RGB')).astype(np.float32)
    blur_a = np.array(im.filter(ImageFilter.GaussianBlur(blur))).astype(np.float32)
    m = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur * 2))
    m = (np.array(m).astype(np.float32) / 255.0)[..., None]
    out = a * (1 - m) + blur_a * m
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

# ---------- home hero ----------
hero = Image.open('/tmp/hero-orig.webp').convert('RGB')
ha = np.array(hero).astype(np.float32)
hm = ink_mask(ha, (322, 100, 536, 212))
print('hero mask px', int(hm.sum()))
hf = laplace_fill(hero, hm, iters=500)
hero_out = soft_seam(Image.fromarray(np.clip(hf, 0, 255).astype(np.uint8)), hm, blur=1.6)
hero_out.save('img/home/hero-art.webp', 'WEBP', quality=90, method=6)
hero_out.save('/downloads/wird-name/hero-patched.png')

# ---------- splash ----------
sp = Image.open('/tmp/splash-orig.webp').convert('RGB')
sa = np.array(sp).astype(np.float32)
sm = ink_mask(sa, (372, 432, 780, 646))
print('splash mask px', int(sm.sum()))
sf = laplace_fill(sp, sm, iters=500)
sf = texture_blend(sf, sp, sm, dx=-372, strength=0.5)
sp_out = soft_seam(Image.fromarray(np.clip(sf, 0, 255).astype(np.uint8)), sm, blur=2.2)
sp_out.save('img/splash.webp', 'WEBP', quality=88, method=6)
sp_out.save('/downloads/wird-name/splash-patched.png')
print('done')
