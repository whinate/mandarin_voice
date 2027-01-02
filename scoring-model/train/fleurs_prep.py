import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]
import sys, re, json; 
from pypinyin import lazy_pinyin, Style
import pinyin as P
split=sys.argv[1]; out=[]
ok=set(P.base_table())
for l in open(f'/tmp/dl/fleurs/cmn_hans_cn/{split}.tsv',encoding='utf8'):
    f=l.rstrip('\n').split('\t'); txt=f[3].replace(' ','')
    if not re.fullmatch(r'[\u4e00-\u9fa5]+',txt): continue
    py=lazy_pinyin(txt,style=Style.TONE3,neutral_tone_with_five=True)
    try: syl=[P.parse(p) for p in py]
    except Exception: continue
    if len(syl)!=len(txt) or any((s[0],s[1]) not in ok for s in syl): continue
    out.append(dict(id=f[0],wav=f'/tmp/dl/fleurs/cmn_hans_cn/audio/{split}/{f[1]}',text=txt,syl=syl,gender=f[-1]))
json.dump(out,open(f'/tmp/work/fleurs_{split}.json','w'),ensure_ascii=False)
print(split,len(out), sum(len(o['syl']) for o in out))
