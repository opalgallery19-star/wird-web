from PIL import Image
import numpy as np, sys
p = sys.argv[1] if len(sys.argv) > 1 else '/downloads/wird-v44-renders/S1-splash.png'
im = Image.open(p).convert('RGB')
a = np.array(im).astype(int)
h, w, _ = a.shape
sc = w / 390.0
r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
m = (abs(r - 14) < 30) & (abs(g - 92) < 30) & (abs(b - 51) < 30)
reg = np.zeros_like(m)
reg[int(275 * sc):int(412 * sc), int(115 * sc):int(275 * sc)] = True
m = m & reg
ys, xs = np.nonzero(m)
if len(ys) == 0:
    print('no ink found'); sys.exit()
print('ink css y', round(ys.min() / sc, 1), round(ys.max() / sc, 1),
      'h', round((ys.max() - ys.min()) / sc, 1),
      'cx', round((xs.min() + xs.max()) / 2 / sc, 1),
      'w', round((xs.max() - xs.min()) / sc, 1))
print('target y 285.8..400.0 h 114.3 cx 195')
