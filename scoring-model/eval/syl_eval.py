"""Isolated syllables (audio-cmn 'syllabs', one native speaker; davinfifield mp3 set, another voice)."""
import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]

import sys, glob, re, os, subprocess, pickle, io; 
import numpy as np, soundfile as sf
from multiprocessing import Pool
import pinyin as P
def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "quiet", "-i", path, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32)
SC = None
def work(a):
    global SC
    path, name = a
    if SC is None:
        from scorer import Scorer
        SC = Scorer(glob.glob('/tmp/dl/kws/sherpa*')[0])
    try: syl = P.parse(name)
    except Exception: return None
    if syl not in SC.cidx: return None
    x = load(path)
    if len(x) < 1600: return None
    x = np.concatenate([np.zeros(4800, np.float32), x, np.zeros(4800, np.float32)])
    try: res, info = SC.score(x, [syl])
    except Exception as e: return None
    r = res[0]; pi, pf, pt = r['p_ini'], r['p_fin'], r['p_tone']
    enc = SC.am.encode(x); h, _ = SC.am.greedy(enc)
    return dict(name=name, exp=syl, h_ini=max(pi, key=pi.get), h_fin=max(pf, key=pf.get), h_tone=int(pt.argmax()) + 1,
                pe_ini=pi[syl[0]], pe_fin=pf[syl[1]], pe_tone=pt[syl[2] - 1], greedy=' '.join(SC.am.tokens[k] for k in h), dur=len(x) / 16000)
if __name__ == "__main__":
    which = sys.argv[1]
    if which == "audiocmn":
        files = [(f, re.sub(r'^cmn-', '', os.path.basename(f)[:-4])) for f in sorted(glob.glob('/tmp/dl/audiocmn/audio-cmn-master/64k/syllabs/*.mp3'))]
    else:
        files = [(f, os.path.basename(f)[:-4]) for f in sorted(glob.glob('/tmp/dl/pinyinmp3/*/mp3/*.mp3'))]
    files = [(f, n.replace('u:', 'ü').replace('v', 'ü')) for f, n in files if re.fullmatch(r'[a-zü:]+[1-5]', n)]
    with Pool(4) as p: R = [r for r in p.map(work, files, chunksize=8) if r]
    pickle.dump(R, open(f'/tmp/work/r_syl_{which}.pkl', 'wb'))
    n = len(R); print(which, 'files', len(files), 'scored', n)
    for c, i in (("ini", 0), ("fin", 1), ("tone", 2)):
        print(c, 'agree', round(100 * np.mean([r['h_' + c] == r['exp'][i] for r in R]), 1))
    print('all three', round(100 * np.mean([all(r['h_' + c] == r['exp'][i] for c, i in (("ini", 0), ("fin", 1), ("tone", 2))) for r in R]), 1))
    from collections import Counter
    print('tone confusions (exp,heard):', Counter((r['exp'][2], r['h_tone']) for r in R if r['h_tone'] != r['exp'][2]).most_common(12))
    print('ini confusions:', Counter((r['exp'][0], r['h_ini']) for r in R if r['h_ini'] != r['exp'][0]).most_common(12))
    print('fin confusions:', Counter((r['exp'][1], r['h_fin']) for r in R if r['h_fin'] != r['exp'][1]).most_common(12))
    print('empty greedy', sum(r['greedy'] == '' for r in R))
