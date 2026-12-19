from PIL import Image
import numpy as np
a = np.array(Image.open('/tmp/splash-orig.webp').convert('RGB')).astype(int)
r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
m = (g > 40) & (g < 160) & (g - r > 25) & (g - b > 12)
rows = m.sum(axis=1)
print('image', a.shape)
run = None
for y in range(len(rows)):
    if rows[y] > 8:
        if run is None:
            run = [y, y, rows[y]]
        else:
            run[1] = y; run[2] = max(run[2], rows[y])
    else:
        if run:
            print('band y', run[0], '-', run[1], 'peak', run[2]); run = None
if run:
    print('band y', run[0], '-', run[1], 'peak', run[2])
# horizontal extent of the band between 550 and 900
sub = m[550:900, :]
cols = sub.sum(axis=0)
nz = np.nonzero(cols > 3)[0]
print('wordmark x range', nz[0], nz[-1])
