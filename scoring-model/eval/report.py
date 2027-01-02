import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]
import sys, pickle, numpy as np
from collections import Counter
def rep(R, thr=None, label=""):
    """thr: flag when P(expected) < thr; None = flag when argmax != expected."""
    out = {}
    for comp in ("ini", "fin", "tone"):
        def flagged(r):
            return (r['h_' + comp] != r['exp'][{"ini":0,"fin":1,"tone":2}[comp]]) if thr is None else (r['pe_' + comp] < thr)
        idx = {"ini":0,"fin":1,"tone":2}[comp]
        nat = [r for r in R if r['kind'] is None and (comp != "tone" or True)]
        err = [r for r in R if r['kind'] == comp]
        fa = np.mean([flagged(r) for r in nat]); det = np.mean([flagged(r) for r in err]) if err else float('nan')
        diag = np.mean([r['h_' + comp] == r['true'][idx] for r in err if flagged(r)]) if err else float('nan')
        nflag = sum(flagged(r) for r in nat)
        out[comp] = (fa, det, diag, len(nat), len(err))
    print(label, " | ".join(f"{c}: false-alarm {100*v[0]:.1f}% detect {100*v[1]:.1f}% diagnose {100*v[2]:.1f}% (n={v[3]}/{v[4]})" for c, v in out.items()))
    return out
if __name__ == "__main__":
    R = pickle.load(open(sys.argv[1], 'rb'))
    rep(R, None, "argmax")
    for t in (0.5, 0.3, 0.1, 0.03): rep(R, t, f"thr{t}")
