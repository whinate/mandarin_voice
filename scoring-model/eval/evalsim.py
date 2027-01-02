"""Evaluate on native speech: (1) false alarms on unaltered syllables, (2) detection and diagnosis of
simulated errors (target text altered so the audio becomes a 'mispronunciation' of the target)."""
import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]

import sys, json, glob, random, pickle, os; 
import numpy as np, soundfile as sf
from multiprocessing import Pool
import pinyin as P
INI_CONF = [("zh","z"),("ch","c"),("sh","s"),("n","l"),("r","l"),("f","h"),("b","p"),("d","t"),("g","k"),("j","q"),("zh","ch"),("z","c"),
            ("j","zh"),("q","ch"),("x","sh"),("x","s"),("j","z"),("q","c")]
FIN_CONF = [("an","ang"),("en","eng"),("in","ing"),("ian","iang"),("uan","uang"),("u","ü"),("i","ü"),("un","ün"),("uan","üan"),("ie","üe"),
            ("ai","ei"),("ao","ou"),("ou","uo"),("e","o"),("a","e"),("ong","eng"),("ui","ei"),("iu","ou"),("uo","o"),("e","er"),("an","ai"),("ia","a"),("ua","a"),("uo","u"),("ing","eng"),("en","an")]
def alts(x, pairs):
    return [b for a, b in pairs if a == x] + [a for a, b in pairs if b == x]
BASE = set(P.base_table())
def alter(syl, rng):
    ini, fin, tone = syl; kind = rng.choice(["tone", "ini", "fin"])
    if kind == "tone":
        if tone == 5: return None
        return ("tone", (ini, fin, rng.choice([t for t in (1, 2, 3, 4) if t != tone])))
    if kind == "ini":
        c = [a for a in alts(ini, INI_CONF) if (a, fin) in BASE]
        return ("ini", (rng.choice(c), fin, tone)) if c else None
    c = [a for a in alts(fin, FIN_CONF) if (ini, a) in BASE]
    return ("fin", (ini, rng.choice(c), tone)) if c else None
SC = None
def work(args):
    global SC
    d, kw, seed = args
    if SC is None:
        from scorer import Scorer
        SC = Scorer(glob.glob('/tmp/dl/kws/sherpa*')[0], **kw)
    rng = random.Random(seed)
    x, sr = sf.read(d['wav'], dtype='float32'); assert sr == 16000
    true = [tuple(s) for s in d['syl']]; tgt = list(true); kinds = [None] * len(true)
    i = rng.randrange(0, 6)
    while i < len(true):
        a = alter(true[i], rng)
        if a and a[1] in SC.cidx: kinds[i], tgt[i] = a
        i += rng.randrange(5, 9)
    try: res, info = SC.score(x, tgt)
    except Exception as e: return []
    out = []
    for r, t, k in zip(res, true, kinds):
        e = r['expected']
        pi = r['p_ini']; pf = r['p_fin']; pt = r['p_tone']
        out.append(dict(utt=d['id'], true=t, exp=e, kind=k, h_ini=max(pi, key=pi.get), h_fin=max(pf, key=pf.get), h_tone=int(pt.argmax()) + 1,
                        pe_ini=pi[e[0]], pe_fin=pf[e[1]], pe_tone=pt[e[2] - 1], pt_ini=pi[t[0]], pt_fin=pf[t[1]], pt_tone=pt[t[2]-1],
                        nlp=info['align_logp'] / max(1, len(true)), gender=d.get('gender')))
    return out
if __name__ == "__main__":
    src, outp, n = sys.argv[1], sys.argv[2], int(sys.argv[3]); kw = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
    D = json.load(open(src)); random.Random(0).shuffle(D); D = D[:n]
    with Pool(4) as p: R = p.map(work, [(d, kw, i) for i, d in enumerate(D)], chunksize=4)
    R = [r for rr in R for r in rr]; pickle.dump(R, open(outp, 'wb')); print(len(R))
