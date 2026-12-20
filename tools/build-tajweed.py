#!/usr/bin/env python3
"""يبني data/tajweed_words.json محوَّلًا مباشرة من بيانات التجويد المنشورة، بلا أي تعديل يدوي.

المصدر: حقل text_uthmani_tajweed من Quran.com API، كما يُشحن مُقطَّعًا جاهزًا في حزمة
npm «react-native-quran-tajweed» — النسخة 0.1.3، سُحبت بتاريخ 2026-12-19، رخصة MIT.
(المصدر الأصلي للبيانات: api.quran.com/api/v4 — verses/by_key/...?fields=text_uthmani_tajweed)

التشغيل:
    python3 tools/build-tajweed.py --src node_modules/react-native-quran-tajweed/lib/commonjs/data

المخرج: {page: {line: {wordIndex: [[start, end, rule]]}}} — الإزاحات داخل نص الكلمة نفسها،
بنفس ترتيب الكلمات في data/mushaf_pages.json.

قواعد التحويل (ثابتة، موثّقة):
1. المصدر يعطي مقاطع [نص, [أرقام قواعد]] لكل آية؛ نص الآية بلا أرقام آيات.
2. تُحذف المسافات والمحارف الصفرية (U+200B..U+200D, U+FEFF) من نص المصدر.
3. كلماتنا تحتوي رقم الآية كلمةً مستقلة؛ تُستثنى الكلمات الرقمية تمامًا (لا قواعد لها).
4. المحاذاة على الحروف الأساسية فقط (بدون حركات، Unicode Mn/Me)، لأن النصين قد
   يختلفان في علامة ضبط واحدة؛ إن اختلف تسلسل الحروف الأساسية تُسجَّل الآية كمشكلة.
5. قاعدة الحرف الأساسي = أول قاعدة غير فارغة بينه وبين الحرف الأساسي التالي في المصدر،
   وتُطبَّق على الحرف وحركاته في نصنا.
6. تُقسَّم المديات على حدود الكلمات، والإزاحات تُحسب داخل كل كلمة.
"""
import argparse, glob, json, os, sys, unicodedata

SKIP = ' \u200b\u200c\u200d\ufeff\u06e9<>'  # مسافة + محارف صفرية + علامة السجدة + رموز < >
def is_mark(ch): return unicodedata.category(ch) in ('Mn','Me')

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--src',required=True,help='مجلد بيانات الحزمة (index.json وsurah_XXX.json)')
    ap.add_argument('--app',default='.',help='جذر التطبيق (فيه data/)')
    args=ap.parse_args()

    legend=json.load(open(os.path.join(args.src,'index.json'),encoding='utf-8'))['legend']
    src={}
    for f in sorted(glob.glob(os.path.join(args.src,'surah_*.json'))):
        d=json.load(open(f,encoding='utf-8'))
        s=d['surah'] if isinstance(d['surah'],int) else d['surah'].get('number')
        for a in d['ayahs']:
            chars=[]
            for text,rules in a['s']:
                rule=legend[rules[0]] if rules else None
                for ch in text:
                    if ch in SKIP: continue
                    chars.append((ch,rule))
            src[(s,a['ayah'])]=chars

    pages=json.load(open(os.path.join(args.app,'data/mushaf_pages.json'),encoding='utf-8'))
    order={}
    for pg,lines in pages.items():
        for li,line in enumerate(lines):
            for wi,w in enumerate(line):
                text,key=w[0],w[1]
                if not text or all(c.isdigit() or '\u0660'<=c<='\u0669' or '\u06f0'<=c<='\u06f9' for c in text):
                    continue
                s,an=map(int,key.split(':'))
                order.setdefault((s,an),[]).append((pg,li,wi,text))

    out={};problems=[];used=set()
    for key,words in order.items():
        chars=src.get(key)
        if chars is None: problems.append((key,'missing'));continue
        concat=''.join(w[3] for w in words)
        src_base=[c for c,r in chars if not is_mark(c)]
        our_base=[i for i,c in enumerate(concat) if not is_mark(c) and c not in ' \u06e9\u00b7<>']
        if src_base!=[concat[i] for i in our_base]:
            problems.append((key,'text'));continue
        seg=[[] for _ in src_base];k=-1
        for c,r in chars:
            if not is_mark(c): k+=1
            if k>=0: seg[k].append(r)
        bounds=our_base+[len(concat)]
        per=[None]*len(concat)
        for k in range(len(src_base)):
            rule=next((r for r in seg[k] if r),None)
            for i in range(bounds[k],bounds[k+1]): per[i]=rule
        off=0
        for pg,li,wi,text in words:
            runs=[];i=0;n=len(text)
            while i<n:
                r=per[off+i];j=i
                while j<n and per[off+j]==r: j+=1
                if r: runs.append([i,j,r]);used.add(r)
                i=j
            if runs: out.setdefault(pg,{}).setdefault(str(li),{})[str(wi)]=runs
            off+=n

    print('ayahs',len(order),'problems',len(problems),problems[:5])
    print('rules used',sorted(used))
    if problems:
        print('لم يُكتب الملف: المحاذاة فشلت في',len(problems),'آية');sys.exit(1)
    tmp=os.path.join(args.app,'data/tajweed_words.json.tmp')
    json.dump(out,open(tmp,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
    os.replace(tmp,os.path.join(args.app,'data/tajweed_words.json'))
    print('wrote data/tajweed_words.json',os.path.getsize(os.path.join(args.app,'data/tajweed_words.json')),'bytes')

main()
