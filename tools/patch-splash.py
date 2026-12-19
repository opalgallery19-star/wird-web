from PIL import Image
import numpy as np

def hfill(im, rect, pad=8, feather=8):
    a = np.array(im.convert('RGB')).astype(np.float32)
    x0, y0, x1, y1 = rect
    left = np.median(a[y0:y1, x0-pad-4:x0-pad], axis=1)
    right = np.median(a[y0:y1, x1+pad:x1+pad+4], axis=1)
    w = x1 - x0
    band = np.zeros((y1-y0, w, 3), np.float32)
    for i in range(w):
        t = (i + 1) / (w + 1)
        band[:, i, :] = left * (1 - t) + right * t
    from scipy.ndimage import gaussian_filter
    band = gaussian_filter(band, sigma=(2.2, 1.4, 0))
    out = a.copy()
    out[y0:y1, x0:x1] = band
    m = np.zeros(a.shape[:2], np.float32)
    m[y0:y1, x0:x1] = 1
    m = gaussian_filter(m, sigma=feather)[..., None]
    out = a * (1 - m) + out * m
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

sp = Image.open('/tmp/splash-orig.webp').convert('RGB')
s2 = hfill(sp, (298, 626, 780, 924), pad=8, feather=11)
s2.save('img/splash.webp', 'WEBP', quality=88, method=6)
s2.save('/downloads/wird-name/splash-patched.png')
s2.crop((250, 300, 850, 1050)).save('/downloads/wird-name/splash-patch-zoom.png')
print('splash repatched')
