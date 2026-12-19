from PIL import Image, ImageFilter
import numpy as np
from scipy.ndimage import gaussian_filter

def hfill(im, rect, pad=5, blur=1.6, feather=5):
    """Replace rect by a per-row horizontal interpolation between the clean columns just outside it."""
    a = np.array(im.convert('RGB')).astype(np.float32)
    x0, y0, x1, y1 = rect
    left = a[y0:y1, x0-pad]          # (h,3)
    right = a[y0:y1, x1+pad-1]       # (h,3)
    w = x1 - x0
    band = np.zeros((y1-y0, w, 3), np.float32)
    for i in range(w):
        t = (i + 1) / (w + 1)
        band[:, i, :] = left * (1 - t) + right * t
    band = gaussian_filter(band, sigma=(2.0, 1.0, 0))
    out = a.copy()
    out[y0:y1, x0:x1] = band
    m = np.zeros(a.shape[:2], np.float32)
    m[y0:y1, x0:x1] = 1
    m = gaussian_filter(m, sigma=feather)[..., None]
    out = a * (1 - m) + out * m
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

hero = Image.open('/tmp/hero-orig.webp').convert('RGB')
h2 = hfill(hero, (300, 113, 556, 206), pad=6, feather=6)
h2.save('img/home/hero-art.webp', 'WEBP', quality=90, method=6)
h2.save('/downloads/wird-name/hero-patched.png')
h2.crop((250, 20, 620, 260)).resize((740, 480), Image.LANCZOS).save('/downloads/wird-name/hero-patch-zoom.png')

sp = Image.open('/tmp/splash-orig.webp').convert('RGB')
s2 = hfill(sp, (370, 434, 782, 644), pad=8, feather=8)
s2.save('img/splash.webp', 'WEBP', quality=88, method=6)
s2.save('/downloads/wird-name/splash-patched.png')
s2.crop((300, 380, 860, 700)).save('/downloads/wird-name/splash-patch-zoom.png')
print('done')
