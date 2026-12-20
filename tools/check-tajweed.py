#!/usr/bin/env python3
"""يقارن data/tajweed_words.json (بعد التحويل) ببيانات المصدر المنشورة، آية بآية.

يقارن تسلسل القواعد حرفًا بحرف لكل آية من الآيات الـ6236، بعد نفس خطوات التحويل
(حذف المسافات والمحارف الصفرية وعلامة السجدة، والمحاذاة على الحروف الأساسية).

    python3 tools/check-tajweed.py --src <مجلد بيانات الحزمة> --app .
"""
import argparse, glob, json, os, sys, unicodedata

SKIP=' \u200b\u200c\u200d\ufeff\u06e9<>'
def is_mark(ch): return unicodedata.category(ch) in ('Mn','Me')

ap=argparse.ArgumentParser()
ap.add_argument('--src',required=True); ap.add_argument('--app',default='.')
a=ap.parse_args()

legend=json.load(open(os.path.join(a.src,'index.json'),encoding='utf-8'))['legend']
src={}
for f in sorted(glob.glob(os.path.join(a.src,'surah_*.json'))):
    d=json.load(open(f,encoding='utf-8'))
    s=d['surah'] if isinstance(d['surah'],int) else d['surah'].get('number')
    for ay in d['ayahs']:
        ch=[]
        for text,rules in ay['s']:
            r=legend[rules[0]] if rules else None
            ch+= [(c,r) for c in text if c not in SKIP]
        src[(s,ay['ayah'])]=ch

pages=json.load(open(os.path.join(a.app,'data/mushaf_pages.json'),encoding='utf-8'))
tw=json.load(open(os.path.join(a.app,'data/tajweed_words.json'),encoding='utf-8'))
order={}
for pg,lines in pages.items():
    for li,line in enumerate(lines):
        for wi,w in enumerate(line):
            t,k=w[0],w[1]
            if all(c.isdigit() or '\u0660'<=c<='\u0669' or '\u06f0'<=c<='\u06f9' for c in t): continue
            s,an=map(int,k.split(':'))
            order.setdefault((s,an),[]).append((pg,li,wi,t))

same=0;diff=[];missing=0
for key,words in order.items():
    chars=src.get(key)
    if chars is None: missing+=1; continue
    ours=[]
    for pg,li,wi,text in words:
        per=[None]*len(text)
        for s0,e0,r in tw.get(pg,{}).get(str(li),{}).get(str(wi),[]):
            for i in range(s0,min(e0,len(text))): per[i]=r
        ours+=[(c,per[i]) for i,c in enumerate(text) if c not in ' \u06e9\u00b7<>' and not is_mark(c)]
    # المصدر: قاعدة كل حرف أساس = أول قاعدة غير فارغة بينه وبين الحرف الأساسي التالي
    theirs=[];seg=[]
    for c,r in chars:
        if is_mark(c):
            if seg: seg[-1].append(r)
        else:
            seg.append([r]); theirs.append(c)
    theirs_rules=[next((r for r in g if r),None) for g in seg]
    if [c for c,_ in ours]==theirs and [r for _,r in ours]==theirs_rules: same+=1
    else: diff.append(key)

print('آيات مطابقة:',same,'من',len(order),'— مختلفة:',len(diff),'— ناقصة:',missing)
if diff: print('أول الفروق:',diff[:10])
sys.exit(0 if not diff else 1)
