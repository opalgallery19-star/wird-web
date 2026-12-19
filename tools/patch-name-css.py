import io, sys

def patch(path, pairs):
    s = io.open(path, encoding='utf-8').read()
    for old, new, count in pairs:
        n = s.count(old)
        if n != count:
            print('!! %s expected %d of %r found %d' % (path, count, old[:70], n)); sys.exit(1)
        s = s.replace(old, new)
    io.open(path, 'w', encoding='utf-8').write(s)
    print('ok', path)

# ---------- styles.css ----------
css = [
 ('.hs-hero{position:relative;background:var(--primary)}',
  '.hs-hero{position:relative;container-type:inline-size;background:var(--primary)}\n'
  '.hs-word{position:absolute;inset-inline:0;top:40.4%;transform:translateY(-50%);text-align:center;font:700 43px/1 H,serif;font-size:11.1cqw;color:#1F712D;pointer-events:none;letter-spacing:0}', 1),
 ('#loginGate .ls .lg-word{top:calc(278*var(--u));left:50%;transform:translateX(-50%);width:calc(138*var(--u))}',
  '#loginGate .ls .lg-word{top:calc(278*var(--u));left:50%;transform:translateX(-50%);font:700 calc(89.6*var(--u))/1 H,serif;color:var(--green);text-align:center;white-space:nowrap}', 1),
]
patch('styles.css', css)

# ---------- index.html splash overlay ----------
idx = [
 ('#splash img{width:100%;max-width:430px;height:100%;object-fit:cover;object-position:center 40%;display:block}',
  '#splash img{width:100%;max-width:430px;height:100%;object-fit:cover;object-position:center 40%;display:block}'
  '#splash .splash-word{position:absolute;inset-inline:0;top:28.1%;transform:translateY(-50%);text-align:center;font:700 84px/1 H,serif;font-size:10.5vh;color:#0E7742;pointer-events:none}', 1),
]
patch('index.html', idx)

# ---------- login-screen.html ----------
ls = [
 ('.ls .word{top:calc(278*var(--u));left:50%;transform:translateX(-50%);width:calc(138*var(--u))}',
  '.ls .word{top:calc(278*var(--u));left:50%;transform:translateX(-50%);font:700 calc(89.6*var(--u))/1 Amiri,serif;color:#0E3A21;text-align:center;white-space:nowrap}', 1),
]
patch('login-screen.html', ls)
print('CSS DONE')
