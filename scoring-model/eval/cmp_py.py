import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]
import sys, json, glob; 
import numpy as np, soundfile as sf, time
from scorer import Scorer
from syl_eval import load
HEAD = sys.argv[1]; OUT = sys.argv[2]; SMALL = len(sys.argv) > 3
sc = Scorer(glob.glob('/tmp/dl/kws/sherpa*')[0], head_path=HEAD)
cases = []
D = json.load(open('/tmp/work/fleurs_test.json'))
for k in (() if SMALL else (7, 40, 90)):
    d = D[k]; x, _ = sf.read(d['wav'], dtype='float32')
    tg = [dict(hanzi=h, initial=s[0], final=s[1], tone=s[2]) for h, s in zip(d['text'], d['syl'])]
    tg[3]['tone'] = tg[3]['tone'] % 4 + 1
    cases.append((f'fleurs{k}', x, tg))
for n in (('ma3', 'zhuang1', 'qu4') if SMALL else ('ma3', 'zhuang1', 'qu4', 'shi2', 'er2', 'xue2')):
    x = load(f'/tmp/dl/pinyinmp3/mp3-chinese-pinyin-sound-master/mp3/{n.replace("ü","v")}.mp3'); x = x - x.mean(); x = np.concatenate([np.zeros(4800, np.float32), x, np.zeros(4800, np.float32)])
    import pinyin as P; s = P.parse(n); cases.append((n, x, [dict(hanzi=None, initial=s[0], final=s[1], tone=s[2])]))
    if n == 'qu4': cases.append(('qu4_as_qu5', x, [dict(hanzi=None, initial='q', final='ü', tone=5)]))
    if n == 'ma3': cases.append(('ma3_as_ma2', x, [dict(hanzi=None, initial='m', final='a', tone=2)])); cases.append(('ma3_free', x, None))
out = []
for name, x, tg in cases:
    fname = name.split('_')[0]; x.astype('<f4').tofile(f'{OUT}/case_{fname}.f32'); t = time.time(); r = sc.score_json(x, tg, accent='tw'); out.append(dict(name=name, file=fname, target=tg, result=r, secs=round(time.time() - t, 3), dur=len(x) / 16000))
json.dump(out, open(f'{OUT}/ref.json', 'w'), ensure_ascii=False)
print([(o['name'], o['secs'], round(o['dur'], 1)) for o in out])
