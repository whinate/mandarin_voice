"""Build syllable-level training examples: encoder features + pitch features + labels."""
import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]

import sys, glob, re, os, json, pickle; 
import numpy as np, soundfile as sf
from multiprocessing import Pool
import pinyin as P
from f0 import track
from syl_eval import load
AMo = None; BASE = None
def init():
    global AMo, BASE
    from am import AM
    AMo = AM(glob.glob('/tmp/dl/kws/sherpa*')[0]); BASE = set(P.base_table())

from head import pitch_feats, window

def featurize(x, syls, am=None):
    """x: wav with padding. Returns list of examples or None if alignment is bad."""
    am = am or AMo
    enc = am.encode(x); T = len(enc)
    toks = []; spans = []
    for s in syls:
        t = [am.tok2id[k] for k in P.to_model_tokens(*s)]; spans.append((len(toks), len(toks) + len(t))); toks += t
    if T < 4 or len(toks) > T * 2: return None
    L = am.lattice(enc, toks); fr, total = am.align(L, toks)
    pf, ref, f0 = pitch_feats(x, T)
    ex = []
    for si, s in enumerate(syls):
        u0, u1 = spans[si]; a = fr[u0]; b = fr[u1 - 1]
        nx = fr[u1] if u1 < len(toks) else None; pv = fr[u0 - 1] if u0 > 0 else None
        ex.append(dict(x=window(enc, pf, a, b, nx, pv).astype(np.float16), y=s, a=a, b=b, nx=nx))
    return ex, total / max(1, len(toks)), ref

def job(a):
    kind, path, syls, uid = a
    if AMo is None: init()
    try:
        x = load(path) if not path.endswith('.wav') else sf.read(path, dtype='float32')[0]
        if len(x) < 1600 or len(x) > 16000 * 25: return None
        if kind != 'fleurs':
            x = x - x.mean(); x = x / (np.abs(x).max() + 1e-9) * 0.5
            x = np.concatenate([np.zeros(6400, np.float32), x, np.zeros(6400, np.float32)])
            x = (x + np.random.default_rng(0).normal(0, 0.0005, len(x))).astype(np.float32)
        r = featurize(x, syls)
        if r is None: return None
        ex, nlp, ref = r
        if kind == 'fleurs':
            h, _ = AMo.greedy(AMo.encode(x)); 
            import difflib
            tg = sum([[AMo.tok2id[k] for k in P.to_model_tokens(*s)] for s in syls], [])
            if difflib.SequenceMatcher(None, h, tg).ratio() < 0.9: return None
        for e in ex: e['utt'] = uid; e['kind'] = kind
        return ex
    except Exception as e:
        return None

def jobs(which):
    from pypinyin import lazy_pinyin, Style
    J = []
    if which == 'iso_a':
        for f in sorted(glob.glob('/tmp/dl/audiocmn/audio-cmn-master/64k/syllabs/*.mp3')):
            n = re.sub(r'^cmn-', '', os.path.basename(f)[:-4])
            if re.fullmatch(r'[a-z]+[1-5]', n): J.append(('iso', f, [P.parse(n)], 'A_' + n))
    elif which == 'iso_b':
        for f in sorted(glob.glob('/tmp/dl/pinyinmp3/*/mp3/*.mp3')):
            n = os.path.basename(f)[:-4].replace('u:', 'ü').replace('v', 'ü')
            if re.fullmatch(r'[a-zü]+[1-5]', n): J.append(('iso', f, [P.parse(n)], 'B_' + n))
    elif which == 'words_c':
        for f in sorted(glob.glob('/tmp/dl/audiocmn/audio-cmn-master/64k/hsk/*.mp3')):
            n = re.sub(r'^cmn-', '', os.path.basename(f)[:-4])
            if re.fullmatch(r'[\u4e00-\u9fa5]{1,6}', n):
                J.append(('word', f, [P.parse(p) for p in lazy_pinyin(n, style=Style.TONE3, neutral_tone_with_five=True)], 'C_' + n))
    else:
        for d in json.load(open(f'/tmp/work/{which}.json')):
            J.append(('fleurs', d['wav'], [tuple(s) for s in d['syl']], d['id'] + '_' + os.path.basename(d['wav'])))
    base = set(P.base_table())
    return [j for j in J if all((s[0], s[1]) in base for s in j[2])]

if __name__ == "__main__":
    which = sys.argv[1]; J = jobs(which)
    if len(sys.argv) > 2: J = J[:int(sys.argv[2])]
    with Pool(4, initializer=init) as p: R = p.map(job, J, chunksize=8)
    ok = [r for r in R if r]; ex = [e for r in ok for e in r]
    pickle.dump(ex, open(f'/tmp/work/feats_{which}.pkl', 'wb'), protocol=4)
    print(which, 'utts', len(J), 'kept', len(ok), 'syllables', len(ex))
