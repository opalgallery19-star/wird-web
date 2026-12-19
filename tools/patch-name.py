import io, re, sys

def patch(path, pairs):
    s = io.open(path, encoding='utf-8').read()
    orig = s
    for old, new, count in pairs:
        n = s.count(old)
        if n != count:
            print('!! %s: expected %d of %r, found %d' % (path, count, old[:60], n))
            sys.exit(1)
        s = s.replace(old, new)
    io.open(path, 'w', encoding='utf-8').write(s)
    print('ok', path, len(s) - len(orig))

# ---------------- index.html ----------------
idx = [
 ('<header><span>ورد</span>', '<header><span>وِرد</span>', 1),
 ('alt="ورد — رفيقك في القرآن والعبادة"', 'alt="وِرد — رفيقك في القرآن والعبادة"', 1),
 ('<h1 class="hs-visually-hidden">ورد، رفيقك في القرآن والعبادة</h1>',
  '<h1 class="hs-visually-hidden">وِرد، رفيقك في القرآن والعبادة</h1>', 1),
 ("pageTitle('ملفي الشخصي','حسابك وبياناتك في ورد')", "pageTitle('ملفي الشخصي','حسابك وبياناتك في وِرد')", 1),
 ('<b>طلب مساعدة إدارة ورد</b>', '<b>طلب مساعدة إدارة وِرد</b>', 1),
 ('>متابعة إلى ورد</button>', '>متابعة إلى وِرد</button>', 1),
 ('المجموعات تحتاج حسابًا في ورد.', 'المجموعات تحتاج حسابًا في وِرد.', 1),
 ("'مجتمع ورد'", "'مجتمع وِرد'", 1),
 ('<span class="group-mark">ورد</span>', '<span class="group-mark">وِرد</span>', 1),
 ('مجتمع لجميع مستخدمي ورد.', 'مجتمع لجميع مستخدمي وِرد.', 1),
 ('المجتمع العام لمستخدمي ورد', 'المجتمع العام لمستخدمي وِرد', 1),
 ('مساحة عامة لكل مستخدمي ورد.', 'مساحة عامة لكل مستخدمي وِرد.', 1),
 ('أهلًا بك في ورد', 'أهلًا بك في وِرد', 1),
 ('جهّز ورد على جهازك', 'جهّز وِرد على جهازك', 1),
 ('ورد مثبّت بالفعل.', 'وِرد مثبّت بالفعل.', 1),
 ('«تثبيت ورد»', '«تثبيت وِرد»', 1),
 ("'إنشاء حساب في ورد'", "'إنشاء حساب في وِرد'", 1),
 ('إعداد ورد على جهازك', 'إعداد وِرد على جهازك', 1),
 ('<h1>مرحبًا بك في ورد</h1>', '<h1>مرحبًا بك في وِرد</h1>', 1),
 ("esc(title||'ورد')", "esc(title||'وِرد')", 1),
 ('<img class="lg-word" src="img/login/wordmark.png" alt="ورد">', '<span class="lg-word">وِرد</span>', 1),
 # wordmark overlays
 ('<img src="img/home/hero-art.webp" width="852" height="391" alt="">',
  '<img src="img/home/hero-art.webp" width="852" height="391" alt=""><span class="hs-word" aria-hidden="true">وِرد</span>', 1),
 ('<div id="splash" aria-hidden="true"><img src="img/splash.webp" alt="وِرد — رفيقك في القرآن والعبادة" decoding="async" fetchpriority="high"></div>',
  '<div id="splash" aria-hidden="true"><img src="img/splash.webp" alt="وِرد — رفيقك في القرآن والعبادة" decoding="async" fetchpriority="high"><span class="splash-word">وِرد</span></div>', 1),
 ('styles.css?v=43', 'styles.css?v=44', 1),
]
patch('index.html', idx)

# ---------------- login-screen.html ----------------
ls = [
 ('<img class="word" src="img/login/wordmark.png" alt="ورد">', '<span class="word">وِرد</span>', 1),
 ('<h1>مرحبًا بك في ورد</h1>', '<h1>مرحبًا بك في وِرد</h1>', 1),
]
patch('login-screen.html', ls)

# ---------------- sw.js ----------------
sw = [
 ("const title=data.title||'ورد';", "const title=data.title||'وِرد';", 1),
 ('لديك تذكير من ورد.', 'لديك تذكير من وِرد.', 1),
 ('wird-offline-v43', 'wird-offline-v44', 1),
 ("'styles.css?v=43'", "'styles.css?v=44'", 1),
]
patch('sw.js', sw)

# ---------------- push payload ----------------
pp = [
 ("title: title || 'ورد',", "title: title || 'وِرد',", 1),
]
patch('lib/push-payload.cjs', pp)

# ---------------- cron ----------------
cr = [
 ("await notify(device.subscription, 'ورد',", "await notify(device.subscription, 'وِرد',", 1),
 ('افتح ورد لقراءة أذكار الصباح.', 'افتح وِرد لقراءة أذكار الصباح.', 1),
 ('افتح ورد لقراءة أذكار المساء.', 'افتح وِرد لقراءة أذكار المساء.', 1),
 ('افتح ورد وأكمل قراءتك.', 'افتح وِرد وأكمل قراءتك.', 1),
]
patch('api/cron.js', cr)
print('ALL PATCHED')
