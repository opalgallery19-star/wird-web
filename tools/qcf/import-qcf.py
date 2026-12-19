import json,sqlite3,collections
j=json.load(open('/tmp/qpcj/qpc-v4.json'))
db=sqlite3.connect('/tmp/qpc/qpc-v4-tajweed-15-lines.db');c=db.cursor()
words={}
ayah=[]
for v in sorted(j.values(),key=lambda x:int(x['id'])):
    words[int(v['id'])]=v['text']
    ayah.append(v['surah']+':'+v['ayah'])
W=[words[i] for i in range(1,83669)]
out={'meta':{'mushaf':19,'pages':604,'lines':15,'words':83668},'words':W,'ayah':ayah,'pages':{}}
for pn,ln,typ,cent,f,l,sn in c.execute("select page_number,line_number,line_type,is_centered,first_word_id,last_word_id,surah_number from pages order by page_number,line_number"):
    e={'t':{'ayah':'a','basmallah':'b','surah_name':'n'}[typ],'c':int(cent or 0)}
    if typ=='ayah':e['w']=[int(f),int(l)]
    else:e['s']=int(sn) if sn not in ('',None) else None
    out['pages'].setdefault(str(pn),[]).append(e)
s=json.dumps(out,ensure_ascii=False,separators=(',',':'))
open('/downloads/work/qcf-build/qcf_v4.json','w',encoding='utf-8').write(s)
print('bytes',len(s.encode()))
import gzip;print('gzip',len(gzip.compress(s.encode(),9)))
print('pages',len(out['pages']),'words',len(W))
