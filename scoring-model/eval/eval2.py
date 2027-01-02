"""Evaluate the full scorer (score_json). Modes: fleurs (false alarms + simulated errors), iso_a / iso_b
(single syllables: false alarms, and simulated errors by altering the target)."""
import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]

import sys, json, glob, random, pickle, os, re; 
import numpy as np, soundfile as sf
from multiprocessing import Pool
import pinyin as P
from evalsim import alter
from syl_eval import load
SC = None; KW = {}
def get():
    global SC
    if SC is None:
        from scorer import Scorer
        SC = Scorer(glob.glob('/tmp/dl/kws/sherpa*')[0], **KW)
    return SC
def rec(out, true, tgt, kinds, uid):
    R = []
    for o, t, e, k in zip(out['syllables'], true, tgt, kinds):
        R.append(dict(utt=uid, true=t, exp=e, kind=k, ok=(o['initial']['ok'], o['final']['ok'], o['tone']['ok']),
                      heard=(o['initial']['heard'], o['final']['heard'], o['tone']['heard']),
                      conf=(o['initial']['confidence'], o['final']['confidence'], o['tone']['confidence']),
                      var=(o['initial']['accepted_variant'], o['final']['accepted_variant'], o['tone']['accepted_variant']), shape=o['tone']['shape'], warn=out['warnings']))
    return R
def work(a):
    mode, d, seed, accent = a; sc = get(); rng = random.Random(seed)
    try:
        if mode in ('fleurs', 'cvtw'):
            x = sf.read(d['wav'], dtype='float32')[0] if d['wav'].endswith('.wav') else load(d['wav']); true = [tuple(s) for s in d['syl']]; hz = list(d['text'])
            tgt = list(true); kinds = [None] * len(true); i = rng.randrange(0, 6)
            while i < len(true):
                al = alter(true[i], rng)
                if al and al[1] in sc.cidx and hz[i] not in '一不': kinds[i], tgt[i] = al
                i += rng.randrange(5, 9)
            uid = d['id']
        else:
            path, name = d; true = [P.parse(name)]
            if true[0] not in sc.cidx: return []
            x = load(path); x = x - x.mean(); x = np.concatenate([np.zeros(4800, np.float32), x, np.zeros(4800, np.float32)])
            tgt = list(true); kinds = [None]; hz = [None]; uid = name
            if seed % 2 == 1:
                al = alter(true[0], rng)
                if al and al[1] in sc.cidx: kinds[0], tgt[0] = al
        target = [dict(hanzi=h, initial=s[0], final=s[1], tone=s[2]) for h, s in zip(hz, tgt)]
        return rec(sc.score_json(x, target, accent=accent), true, tgt, kinds, uid)
    except Exception as e:
        import traceback; traceback.print_exc(); return []
def report(R, label=""):
    names = ("initial", "final", "tone"); kk = ("ini", "fin", "tone"); line = []
    for i in range(3):
        nat = [r for r in R if r['kind'] is None]; err = [r for r in R if r['kind'] == kk[i]]
        fa = np.mean([not r['ok'][i] for r in nat]) if nat else float('nan')
        det = np.mean([not r['ok'][i] for r in err]) if err else float('nan')
        dg = [r['heard'][i] == r['true'][i] for r in err if not r['ok'][i]]
        line.append(f"{names[i]}: false-alarm {100*fa:.1f}% | catches {100*det:.1f}% | names the right sound {100*np.mean(dg) if dg else float('nan'):.1f}% (n={len(nat)}/{len(err)})")
    print(label, "\n  " + "\n  ".join(line), flush=True)
if __name__ == "__main__":
    mode, outp, n, kw = sys.argv[1], sys.argv[2], int(sys.argv[3]), json.loads(sys.argv[4]); accent = sys.argv[5] if len(sys.argv) > 5 else "cn"
    KW.update(kw)
    if mode in ('fleurs', 'cvtw'):
        D = json.load(open(f'/tmp/work/{mode}_test.json')); random.Random(0).shuffle(D); D = D[:n]
    elif mode == 'iso_a':
        D = [(f, re.sub(r'^cmn-', '', os.path.basename(f)[:-4])) for f in sorted(glob.glob('/tmp/dl/audiocmn/audio-cmn-master/64k/syllabs/*.mp3'))]
        D = [(f, m) for f, m in D if re.fullmatch(r'[a-z]+[1-4]', m)][:n]
    else:
        D = [(f, os.path.basename(f)[:-4].replace('u:', 'ü').replace('v', 'ü')) for f in sorted(glob.glob('/tmp/dl/pinyinmp3/*/mp3/*.mp3'))]
        D = [(f, m) for f, m in D if re.fullmatch(r'[a-zü]+[1-4]', m)][:n]
    with Pool(4) as p: R = p.map(work, [(mode, d, i, accent) for i, d in enumerate(D)], chunksize=4)
    R = [r for rr in R for r in rr]; pickle.dump(R, open(outp, 'wb')); report(R, f"{mode} {kw} accent={accent} syllables={len(R)}")
