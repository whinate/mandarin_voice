"""Common Voice zh-TW (CC0, HF copy JacobLinCool/common_voice_19_0_zh-TW): unpack audio, make target pinyin."""
import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]

import sys, re, json, os, random; 
import pyarrow.parquet as pq
from pypinyin import lazy_pinyin, Style
import pinyin as P
from collections import Counter, defaultdict
ok = set(P.base_table()); D = '/tmp/dl/cvtw'
def rows(fn, limit_per_spk, skip_clients=()):
    out = []; per = Counter(); pf = pq.ParquetFile(f'{D}/{fn}')
    for g in range(pf.num_row_groups):
        for r in pf.read_row_group(g).to_pylist():
            txt = re.sub(r'[，。？！、：；「」『』（）《》〈〉…—\s,.?!]', '', r['sentence'] or '')
            if not re.fullmatch(r'[\u4e00-\u9fff]{2,25}', txt): continue
            c = r['client_id']
            if c in skip_clients or per[c] >= limit_per_spk or (r['down_votes'] or 0) > 0: continue
            try: syl = [P.parse(p) for p in lazy_pinyin(txt, style=Style.TONE3, neutral_tone_with_five=True)]
            except Exception: continue
            if len(syl) != len(txt) or any((s[0], s[1]) not in ok for s in syl): continue
            per[c] += 1; name = os.path.basename(r['audio']['path'] or f'{len(out)}.mp3'); path = f'{D}/audio/{name}'
            if not os.path.exists(path): open(path, 'wb').write(r['audio']['bytes'])
            out.append(dict(id=name[:-4], wav=path, text=txt, syl=syl, client=c, gender=r['gender'], accents=r['accents']))
    return out
test = rows('test-00000-of-00001.parquet', 6); tc = {t['client'] for t in test}
train = rows('validated_without_test-00000-of-00003.parquet', 12, tc)
random.Random(0).shuffle(test); random.Random(0).shuffle(train)
json.dump(test, open('/tmp/work/cvtw_test.json', 'w'), ensure_ascii=False); json.dump(train, open('/tmp/work/cvtw_train.json', 'w'), ensure_ascii=False)
print('test', len(test), 'speakers', len(tc), 'syll', sum(len(t['syl']) for t in test)); print('train', len(train), 'speakers', len({t['client'] for t in train}), 'syll', sum(len(t['syl']) for t in train))
print(Counter(t['accents'] for t in test).most_common(6)); print(test[0]['text'], test[0]['syl'][:5])
