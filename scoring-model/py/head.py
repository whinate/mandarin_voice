"""Syllable head (our own trained add-on): ONNX inference + window building shared with training."""
import numpy as np, onnxruntime as ort, json
from f0 import track
MAXL = 24

def pitch_feats(x, T, ref=None):
    f0, st, rms = track(x)
    v = f0 > 0
    if ref is None: ref = float(np.median(f0[v])) if v.sum() >= 5 else 150.0
    semi = np.where(v, 12 * np.log2(np.maximum(f0, 1) / ref), 0.0) / 6.0
    feat = np.stack([semi, np.where(v, st, 0.0), np.clip((rms - rms.max()) / 40.0, -1.5, 0)], 1)
    n = T * 4
    if len(feat) < n: feat = np.concatenate([feat, np.tile([[0, 0, -1.5]], (n - len(feat), 1))])
    return feat[:n].reshape(T, 12).astype(np.float32), ref, f0

def window(enc, pf, a, b, nx, pv):
    """a,b: first/last token emission frame of the syllable; nx: next syllable's first frame (or None); pv: previous token frame (or None)."""
    T = len(enc)
    nx = nx if nx is not None else min(T, b + 10)
    pv = pv if pv is not None else max(0, a - 10)
    lo = max(0, min(a - 4, pv)); lo = max(lo, a - 10); hi = min(T, max(nx + 1, b + 3)); hi = min(hi, b + 12)
    idx = np.arange(lo, hi)
    mark = np.stack([idx < a, (idx >= a) & (idx <= b), (idx > b) & (idx < nx), idx >= nx], 1).astype(np.float32)
    return np.concatenate([enc[lo:hi], pf[lo:hi], mark], 1).astype(np.float32)[:MAXL]

class Head:
    def __init__(self, path):
        self.s = ort.InferenceSession(path)
        meta = json.loads(self.s.get_modelmeta().custom_metadata_map["labels"])
        self.inis = meta["inis"]; self.fins = meta["fins"]
    def __call__(self, wins):
        L = max(len(w) for w in wins); B = len(wins)
        x = np.zeros((B, L, wins[0].shape[1]), np.float32); m = np.zeros((B, L), np.float32)
        for i, w in enumerate(wins): x[i, :len(w)] = w; m[i, :len(w)] = 1
        o = self.s.run(None, {"x": x, "m": m})
        def sm(z):
            z = z - z.max(-1, keepdims=True); e = np.exp(z); return e / e.sum(-1, keepdims=True)
        return sm(o[0]), sm(o[1]), sm(o[2])
