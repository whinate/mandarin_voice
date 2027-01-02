"""Pitch tracker: normalised autocorrelation candidates + Viterbi path. Pure numpy, simple enough to port to JS.
track(wav) -> (f0_hz [n] with 0 for unvoiced, voicing strength [n], rms_db [n]) at 100 frames/s."""
import numpy as np
SR = 16000; HOP = 160; WIN = 640; FMIN = 65.0; FMAX = 500.0; NC = 4

def track(wav, fmin=FMIN, fmax=FMAX):
    x = np.asarray(wav, np.float32)
    if len(x):                                                          # DC blocker (about 25 Hz high-pass)
        from scipy.signal import lfilter
        x = lfilter([1.0, -1.0], [1.0, -0.99], x.astype(np.float64)).astype(np.float32)
    lmin = int(SR / fmax); lmax = int(SR / fmin)
    n = max(1, 1 + (len(x) - 1) // HOP)
    pad = np.concatenate([np.zeros(WIN // 2, np.float32), x, np.zeros(WIN + lmax, np.float32)])
    idx = np.arange(n)[:, None] * HOP + np.arange(WIN + lmax)[None]
    fr = pad[idx]                                                      # [n, WIN+lmax]
    a = fr[:, :WIN]
    nfft = 1 << int(np.ceil(np.log2(2 * WIN + lmax)))
    A = np.fft.rfft(a, nfft); B = np.fft.rfft(fr, nfft)
    cc = np.fft.irfft(np.conj(A) * B, nfft)[:, :lmax + 1]              # cross-corr of a with fr shifted by lag
    e0 = (a * a).sum(1)
    cs = np.concatenate([np.zeros((n, 1), np.float32), np.cumsum(fr * fr, 1)], 1)
    lags = np.arange(lmax + 1)
    el = cs[:, lags + WIN] - cs[:, lags]
    ncc = cc / np.sqrt(e0[:, None] * el + 1e-9)
    ncc[:, :lmin - 1] = -1                                            # lag lmin-1 kept so lmin is not a fake peak
    rms = 10 * np.log10(e0 / WIN + 1e-10)
    # candidates: top NC local maxima per frame
    mid = ncc[:, 1:-1]; pk = (mid > ncc[:, :-2]) & (mid >= ncc[:, 2:])
    val = np.where(pk, mid, -1.0); val[:, :lmin - 1] = -1.0           # val index i is lag i+1
    order = np.argsort(-val, 1)[:, :NC]
    cval = np.take_along_axis(val, order, 1); clag = order + 1
    # parabolic refinement
    r = np.arange(n)[:, None]
    y0 = ncc[r, clag - 1]; y1 = ncc[r, clag]; y2 = ncc[r, np.minimum(clag + 1, lmax)]
    d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2 - 1e-9); d = np.clip(d, -1, 1)
    cf = SR / (clag + d)
    # Viterbi over NC voiced candidates + 1 unvoiced state
    peak = rms.max() if n else 0
    loud = np.clip((rms - (peak - 45)) / 15, 0, 1)                      # 0 when 45 dB below peak
    vcost = (1 - cval) + 0.08 * np.log2(cf / fmin) * 0 + (cval <= 0) * 10  # local cost of voiced cand
    vcost = vcost + (1 - loud)[:, None] * 0.6 + (loud <= 0)[:, None] * 10
    ucost = np.full(n, 0.42) + loud * 0.12
    S = NC + 1; D = np.zeros((n, S)); Bk = np.zeros((n, S), np.int32)
    D[0, :NC] = vcost[0]; D[0, NC] = ucost[0]
    lf = np.log2(cf)
    for t in range(1, n):
        jump = np.abs(lf[t][None, :] - lf[t - 1][:, None])              # [prev, cur]
        trans = np.minimum(jump, 1.5) * 1.4
        tot = D[t - 1, :NC][:, None] + trans
        fromu = D[t - 1, NC] + 0.25
        best = tot.argmin(0); bv = tot[best, np.arange(NC)]
        use_u = fromu < bv
        D[t, :NC] = np.where(use_u, fromu, bv) + vcost[t]; Bk[t, :NC] = np.where(use_u, NC, best)
        tu = D[t - 1, :NC] + 0.25; bu = tu.argmin()
        if D[t - 1, NC] <= tu[bu]: D[t, NC] = D[t - 1, NC] + ucost[t]; Bk[t, NC] = NC
        else: D[t, NC] = tu[bu] + ucost[t]; Bk[t, NC] = bu
    s = int(D[-1].argmin()); path = np.zeros(n, np.int32)
    for t in range(n - 1, -1, -1):
        path[t] = s; s = Bk[t, s]
    f0 = np.where(path < NC, cf[np.arange(n), np.minimum(path, NC - 1)], 0.0)
    strength = np.where(path < NC, cval[np.arange(n), np.minimum(path, NC - 1)], cval[:, 0])
    return f0.astype(np.float32), strength.astype(np.float32), rms.astype(np.float32)

def semitone(f0, ref):
    out = np.zeros_like(f0); v = f0 > 0
    out[v] = 12 * np.log2(f0[v] / ref); return out
