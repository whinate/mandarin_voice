"""Train the syllable head: (encoder feats + pitch feats) window -> initial / final / tone."""
import os, sys
_H = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(_H, '..', d) for d in ('py', 'train', 'eval')]

import sys, pickle, json, random, re, os; 
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
import pinyin as P
torch.set_num_threads(4)
BASE = P.base_table()
INIS = sorted({i for i, f in BASE}); FINS = sorted({f for i, f in BASE})
MAXL = 24

def surface_tones(exs, texts):
    """exs: consecutive examples of one utterance. Returns tone labels (1-5) or 0 = ignore, after sandhi."""
    tones = [e['y'][2] for e in exs]; out = list(tones)
    utt = exs[0]['utt']; kind = exs[0]['kind']
    txt = texts.get(utt) if kind == 'fleurs' else (utt[2:] if kind == 'word' else None)
    n = len(tones)
    i = 0
    while i < n:                       # runs of 3rd tones
        if tones[i] == 3:
            j = i
            while j + 1 < n and tones[j + 1] == 3: j += 1
            if j - i == 1: out[i] = 2
            elif j - i >= 2:
                for k in range(i, j): out[k] = 0
                out[j - 1] = 2
            i = j + 1
        else: i += 1
    if txt and len(txt) == n:
        for k, ch in enumerate(txt):
            if ch in '一不': out[k] = 0
    return out

def load(names, texts, rep=None):
    X = []; Y = []; K = []; U = []
    for nm in names:
        ex = pickle.load(open(f'/tmp/work/feats_{nm}.pkl', 'rb'))
        i = 0
        while i < len(ex):
            j = i
            while j < len(ex) and ex[j]['utt'] == ex[i]['utt']: j += 1
            g = ex[i:j]; i = j
            if g[0]['kind'] == 'word' and ('儿' in g[0]['utt'] or '_' in g[0]['utt'][2:]): continue
            st = surface_tones(g, texts)
            for e, t in zip(g, st):
                X.append(e['x']); Y.append((INIS.index(e['y'][0]), FINS.index(e['y'][1]), t - 1)); K.append(e['kind']); U.append(e['utt'])
    return X, np.array(Y), np.array(K), U

def batchify(X, idx, train):
    L = min(MAXL, max(len(X[i]) for i in idx)); B = len(idx)
    x = np.zeros((B, L, X[0].shape[1]), np.float32); m = np.zeros((B, L), np.float32)
    for bi, i in enumerate(idx):
        a = X[i].astype(np.float32)[:L]
        x[bi, :len(a)] = a; m[bi, :len(a)] = 1
    x = torch.from_numpy(x); m = torch.from_numpy(m)
    if train:
        semi = x[:, :, 320:332:3]; voiced = (x[:, :, 321:332:3] > 0).float()
        semi += voiced * (torch.randn(B, 1, 1) * 0.25)                # register jitter (1.5 semitone sd)
        x[:, :, 320:332:3] = semi * (1 + 0.1 * torch.randn(B, 1, 1))  # range jitter
        x[:, :, :320] += 0.05 * torch.randn(B, L, 320) * x[:, :, :320].std()
        if random.random() < 0.3: x[:, :, 322:332:3] += torch.randn(B, 1, 1) * 0.1
    return x, m

class Head(nn.Module):
    def __init__(s, d=336, h=128):
        super().__init__()
        s.ln = nn.LayerNorm(320); s.inp = nn.Linear(d, 192); s.drop = nn.Dropout(0.2)
        s.gru = nn.GRU(192, h, num_layers=2, batch_first=True, bidirectional=True, dropout=0.2)
        s.att = nn.ModuleList([nn.Linear(2 * h, 1) for _ in range(3)])
        s.out = nn.ModuleList([nn.Linear(2 * h, n) for n in (len(INIS), len(FINS), 5)])
    def forward(s, x, m):
        x = torch.cat([s.ln(x[:, :, :320]), x[:, :, 320:]], -1)
        h, _ = s.gru(s.drop(torch.relu(s.inp(x))))
        outs = []
        for att, out in zip(s.att, s.out):
            w = att(h).squeeze(-1).masked_fill(m == 0, -1e9).softmax(-1)
            outs.append(out(s.drop((h * w.unsqueeze(-1)).sum(1))))
        return outs

def evaluate(model, X, Y, K, name):
    model.eval(); P_ = [[], [], []]
    with torch.no_grad():
        for i in range(0, len(X), 512):
            x, m = batchify(X, list(range(i, min(len(X), i + 512))), False)
            for k, o in enumerate(model(x, m)): P_[k].append(o.argmax(-1).numpy())
    P_ = [np.concatenate(p) for p in P_]; res = {}
    for kind in sorted(set(K)):
        s = K == kind; tm = s & (Y[:, 2] >= 0)
        res[kind] = (100 * (P_[0][s] == Y[s, 0]).mean(), 100 * (P_[1][s] == Y[s, 1]).mean(), 100 * (P_[2][tm] == Y[tm, 2]).mean(), int(s.sum()))
    print(name, {k: tuple(round(float(a), 1) for a in v) for k, v in res.items()}, flush=True)
    return res, P_

if __name__ == "__main__":
    train_names = sys.argv[1].split(','); test_names = sys.argv[2].split(','); outp = sys.argv[3]; epochs = int(sys.argv[4]) if len(sys.argv) > 4 else 14
    texts = {}
    for sp in ('fleurs_train', 'fleurs_dev', 'fleurs_test', 'cvtw_train', 'cvtw_test'):
        if not os.path.exists(f'/tmp/work/{sp}.json'): continue
        for d in json.load(open(f'/tmp/work/{sp}.json')): texts[d['id'] + '_' + os.path.basename(d['wav'])] = d['text']
    X, Y, K, U = load(train_names, texts); print('train', len(X), {k: int((K == k).sum()) for k in set(K)})
    tests = {n: load([n], texts) for n in test_names}
    w = np.where(K == 'iso', 8.0, np.where(K == 'word', 2.0, 1.0)); w /= w.sum()
    model = Head(); opt = torch.optim.AdamW(model.parameters(), 2e-3, weight_decay=1e-2)
    nb = len(X) // 128; sched = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=epochs * nb)
    print('params', sum(p.numel() for p in model.parameters()))
    for ep in range(epochs):
        model.train(); tot = 0
        for b in range(nb):
            idx = np.random.choice(len(X), 128, p=w)
            x, m = batchify(X, idx, True); y = torch.from_numpy(Y[idx])
            o = model(x, m)
            loss = F.cross_entropy(o[0], y[:, 0], label_smoothing=0.05) + F.cross_entropy(o[1], y[:, 1], label_smoothing=0.05) + 1.5 * F.cross_entropy(o[2], y[:, 2], ignore_index=-1, label_smoothing=0.05)
            opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(model.parameters(), 5.0); opt.step(); sched.step(); tot += loss.item()
        print('epoch', ep, round(tot / nb, 3), flush=True)
        if ep % 3 == 2 or ep == epochs - 1:
            for n, (tx, ty, tk, tu) in tests.items(): evaluate(model, tx, ty, tk, n)
    torch.save(dict(state=model.state_dict(), inis=INIS, fins=FINS), outp)
