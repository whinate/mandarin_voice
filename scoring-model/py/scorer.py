"""Pronunciation scorer: forced alignment + candidate re-scoring with the base acoustic model, fused with
our own syllable head (initial / final / tone from encoder features + pitch), then verdicts and error codes."""
import numpy as np
from am import AM
import pinyin as P
import codes as C
from head import Head, pitch_feats, window

def logsumexp(x, axis=None):
    m = np.max(x, axis=axis, keepdims=True)
    return (m + np.log(np.sum(np.exp(x - m), axis=axis, keepdims=True))).squeeze(axis)

class Scorer:
    def __init__(self, model_dir, head_path=None, int8=False, ilm=0.0, temp=1.0, maxwin=14, w_am=0.5, thr=None, top_initials=12):
        self.am = AM(model_dir, int8=int8)
        self.ilm = ilm; self.temp = temp; self.maxwin = maxwin; self.w_am = w_am; self.thr = thr or dict(initial=0.05, final=0.1, tone=0.3); self.top_initials = top_initials
        self.head = Head(head_path) if head_path else None
        t2i = self.am.tok2id
        self.cands = []  # (ini, fin, tone, tok ids tuple)
        for ini, fin in P.base_table():
            for tone in (1, 2, 3, 4, 5):
                toks = P.to_model_tokens(ini, fin, tone)
                if all(t in t2i for t in toks):
                    self.cands.append((ini, fin, tone, tuple(t2i[t] for t in toks)))
        self.cidx = {(c[0], c[1], c[2]): i for i, c in enumerate(self.cands)}
        self.inis = sorted({c[0] for c in self.cands}); self.fins = sorted({c[1] for c in self.cands})
        self.c_ini = np.array([self.inis.index(c[0]) for c in self.cands])
        self.c_fin = np.array([self.fins.index(c[1]) for c in self.cands])
        self.c_tone = np.array([c[2] - 1 for c in self.cands])
        self.one = np.array([len(c[3]) == 1 for c in self.cands])
        self.c1 = np.array([c[3][0] for c in self.cands]); self.c2 = np.array([c[3][-1] for c in self.cands])
        self._ilm_cache = {}

    def tokens_for(self, syl):
        ini, fin, tone = syl
        return [self.am.tok2id[t] for t in P.to_model_tokens(ini, fin, tone)]

    def _lp(self, enc_win, ctxs):
        """log probs [len(ctxs), W, V] for each context over window frames (with optional ILM subtraction)."""
        am = self.am; W = len(enc_win); n = len(ctxs)
        dec = am.decoder_out(ctxs)
        lp = am.joint(np.tile(enc_win, (n, 1)), np.repeat(dec, W, axis=0)).reshape(n, W, -1)
        if self.ilm:
            miss = [c for c in set(ctxs) if c not in self._ilm_cache]
            if miss:
                d = am.decoder_out(miss); z = am.joint(np.zeros_like(d), d)
                z = z.copy(); z[:, 0] = -1e9  # blank not part of ILM
                z = z - logsumexp(z, axis=1)[:, None]; z[:, 0] = 0
                for c, v in zip(miss, z): self._ilm_cache[c] = v
            ilm = np.stack([self._ilm_cache[c] for c in ctxs])
            lp = lp - self.ilm * ilm[:, None, :]
        return lp

    def score_syllable(self, enc, ctx0, a, b, nxt, exp_idx=None):
        """Score all candidate syllables in frame window [a,b]. ctx0: 2 previous tokens. nxt: next token id or None.
        Returns log-scores [C]."""
        am = self.am; W = b - a + 1; ew = enc[a:b + 1]; C = len(self.cands)
        p2 = ctx0[1]
        lp0 = self._lp(ew, [ctx0])[0]                       # [W,V]
        cs0 = np.concatenate([[0], np.cumsum(lp0[:, 0])])
        ft = sorted(set(self.c1.tolist()))
        best_ft = {k: float((cs0[:W] + lp0[:, k]).max()) for k in ft}
        keep_tok = set(sorted(ft, key=lambda k: -best_ft[k])[:self.top_initials])
        if exp_idx is not None: keep_tok.add(int(self.c1[exp_idx]))
        keep = np.array([int(k) in keep_tok for k in self.c1])
        return self._score_kept(ew, W, lp0, cs0, p2, nxt, keep)

    def _score_kept(self, ew, W, lp0, cs0, p2, nxt, keep):
        C = len(self.cands)
        u1 = sorted(set(self.c1[(~self.one) & keep].tolist()))
        lp1 = self._lp(ew, [(p2, k) for k in u1]) if u1 else np.zeros((0, W, lp0.shape[1]))
        i1 = {k: i for i, k in enumerate(u1)}
        ctx2 = [((p2, c[3][0]) if len(c[3]) == 1 else (c[3][0], c[3][1])) for c in self.cands]
        u2 = sorted(set(c for c, k in zip(ctx2, keep) if k)); lp2 = self._lp(ew, u2); i2 = {k: i for i, k in enumerate(u2)}
        cs1 = np.concatenate([np.zeros((len(u1), 1)), np.cumsum(lp1[:, :, 0], 1)], 1)
        cs2 = np.concatenate([np.zeros((len(u2), 1)), np.cumsum(lp2[:, :, 0], 1)], 1)
        tt = np.arange(W)
        if not hasattr(self, "_c2ctx"):
            self._c2ctx = None
        j2 = np.array([i2.get(c, 0) for c in ctx2])
        if nxt is not None:
            tail = (cs2[j2, W - 1][:, None] - cs2[j2][:, :W]) + lp2[j2, W - 1, nxt][:, None]
        else:
            tail = cs2[j2, W][:, None] - cs2[j2][:, :W]
        out = np.full(C, -1e30)
        o = self.one & keep
        s1 = cs0[None, :W] + lp0[:, self.c1[o]].T + tail[o]
        out[o] = s1.max(1)
        t = (~self.one) & keep
        if not t.any(): return out
        j1 = np.array([i1[k] for k in self.c1[t]])
        e1 = lp0[:, self.c1[t]].T                                  # [C2,W]
        h = cs0[None, :W] + e1 - cs1[j1][:, :W]
        hm = np.maximum.accumulate(h, axis=1)
        e2 = lp1[j1, :, self.c2[t]]                                # [C2,W]
        s2 = hm + cs1[j1][:, :W] + e2 + tail[t]
        out[t] = s2.max(1)
        return out

    def score(self, wav, target, want_feats=False):
        """target: list of (ini, fin, tone). Returns list of per-syllable dicts."""
        am = self.am; enc = am.encode(wav); T = len(enc)
        toks = []; spans = []
        for s in target:
            t = self.tokens_for(s); spans.append((len(toks), len(toks) + len(t))); toks += t
        L = am.lattice(enc, toks); fr, total = am.align(L, toks)
        res = []
        for si, s in enumerate(target):
            u0, u1 = spans[si]
            pad = [0, 0] + toks
            ctx0 = (pad[u0], pad[u0 + 1])
            a = fr[u0 - 1] if u0 > 0 else max(0, fr[u0] - 6)
            if u1 < len(toks): b = fr[u1]; nxt = toks[u1]
            else: b = min(T - 1, fr[u1 - 1] + 6); nxt = None
            # cap window
            if b - a + 1 > self.maxwin:
                mid0, mid1 = fr[u0], fr[u1 - 1]
                a = max(a, mid0 - self.maxwin // 2); b = min(b, max(mid1 + self.maxwin // 2, a + 1))
                if u1 < len(toks) and b < fr[u1]: nxt_eff = None
                else: nxt_eff = nxt
            else: nxt_eff = nxt
            sc = self.score_syllable(enc, ctx0, a, b, nxt_eff, self.cidx.get(s)) / self.temp
            post = np.exp(sc - logsumexp(sc))
            pi = np.bincount(self.c_ini, post, len(self.inis)); pf = np.bincount(self.c_fin, post, len(self.fins))
            pt = np.bincount(self.c_tone, post, 5)
            top = int(post.argmax())
            res.append(dict(expected=s, start=fr[u0] * am.frame_s, end=(fr[u1 - 1] + 1) * am.frame_s, a=fr[u0], b=fr[u1 - 1],
                            nx=(fr[u1] if u1 < len(toks) else None), pv=(fr[u0 - 1] if u0 > 0 else None),
                            p_ini=dict(zip(self.inis, pi)), p_fin=dict(zip(self.fins, pf)), p_tone=pt,
                            best=self.cands[top][:3], p_best=float(post[top]),
                            p_exp=float(post[self.cidx[s]]) if s in self.cidx else 0.0))
        return res, dict(align_logp=float(total), frames=T, enc=enc, ntok=len(toks))

    # ---------------------------------------------------------------- full scoring, interface v0.2
    def free_decode(self, wav):
        """Free speech: what the base model hears, as (ini, fin, tone) syllables."""
        am = self.am; h, _ = am.greedy(am.encode(wav)); syls = []; i = 0
        tok2syl = {c[3]: c[:3] for c in self.cands}
        while i < len(h):
            if i + 1 < len(h) and (h[i], h[i + 1]) in tok2syl: syls.append(tok2syl[(h[i], h[i + 1])]); i += 2
            elif (h[i],) in tok2syl: syls.append(tok2syl[(h[i],)]); i += 1
            else: i += 1
        return syls

    def _fuse(self, p_am, p_hd):
        if p_hd is None: return p_am
        l = self.w_am * np.log(p_am + 1e-6) + (1 - self.w_am) * np.log(p_hd + 1e-6)
        e = np.exp(l - l.max()); return e / e.sum()

    def score_json(self, wav, target=None, accent="tw", speaker_ref=None):
        """target: list of dicts {hanzi, initial, final, tone} (or tuples), or None for free speech."""
        wav = np.asarray(wav, np.float32); warnings = []
        peak = float(np.abs(wav).max()) if len(wav) else 0.0
        if len(wav) < 0.25 * 16000: warnings.append("too_short")
        if peak < 0.02: warnings.append("too_quiet")
        if peak > 0.99 and (np.abs(wav) > 0.99).mean() > 0.002: warnings.append("clipped")
        if 0 < peak < 0.3: wav = wav * (0.3 / peak)
        free = target is None
        if free:
            syls = self.free_decode(wav); hanzi = None
            if not syls: return dict(version="0.2", overall=None, syllables=[], warnings=warnings + ["could_not_align"], free=True)
        else:
            syls = [(t["initial"], t["final"], int(t["tone"])) if isinstance(t, dict) else tuple(t) for t in target]
            hanzi = [t.get("hanzi") for t in target] if isinstance(target[0], dict) else None
            if hanzi and not all(hanzi): hanzi = None
        # The base model has no neutral-tone unit for some finals (e.g. xie5). Then it scores the syllable
        # with another tone as a stand-in, and the tone verdict comes from our own model alone.
        am_syls = []; proxy = []
        for sy in syls:
            if sy in self.cidx: am_syls.append(sy); proxy.append(False); continue
            alt = next(((sy[0], sy[1], t) for t in (4, 1, 2, 3) if (sy[0], sy[1], t) in self.cidx), None) if sy[2] == 5 else None
            if alt is None: raise ValueError(f"unknown syllable(s): {[sy]}")
            am_syls.append(alt); proxy.append(True)
        res, info = self.score(wav, am_syls); enc = info["enc"]; T = len(enc)
        if not free:
            nh = len(self.free_decode(wav))
            if nh == 0: warnings.append("could_not_align")
            if nh >= len(syls) + 2 or nh > 1.5 * len(syls) + 1: warnings.append("extra_syllables")
            if nh <= len(syls) - 2 or nh < 0.6 * len(syls) - 0.5: warnings.append("missing_syllables")
        pf, ref, f0 = pitch_feats(wav, T, None)
        if speaker_ref: ref_show = speaker_ref
        else: ref_show = ref
        hp = self.head([window(enc, pf, r["a"], r["b"], r["nx"], r["pv"]) for r in res]) if self.head else None
        surf = C.surface_tones(syls, hanzi)
        out = []; nok = 0; ntot = 0
        for i, (r, s) in enumerate(zip(res, syls)):
            pi = np.array([r["p_ini"][k] for k in self.inis]); pfn = np.array([r["p_fin"][k] for k in self.fins]); pt_am = np.asarray(r["p_tone"])
            if hp is not None:
                hi = np.array([hp[0][i][self.head.inis.index(k)] for k in self.inis]); hf = np.array([hp[1][i][self.head.fins.index(k)] for k in self.fins]); ht = hp[2][i]
            else: hi = hf = ht = None
            pi = self._fuse(pi, hi); pfn = self._fuse(pfn, hf)
            # tone: head judges the surface (sandhi-applied) tone, base model the citation tone
            acc = surf[i] | {s[2]}      # the citation tone is always accepted (a missed sandhi is not flagged yet)
            if ht is not None and proxy[i]:
                heard_t = int(ht.argmax()) + 1; p_exp_t = float(min(1.0, sum(ht[t - 1] for t in acc)))
            elif ht is not None:
                p_exp_t = float(np.exp(self.w_am * np.log(pt_am[s[2] - 1] + 1e-6) + (1 - self.w_am) * np.log(sum(ht[t - 1] for t in acc) + 1e-6)))
                heard_t = int(ht.argmax()) + 1
                p_heard_t = float(np.exp(self.w_am * np.log(pt_am[heard_t - 1] + 1e-6) + (1 - self.w_am) * np.log(ht[heard_t - 1] + 1e-6)))
                z = max(1e-6, p_exp_t + (p_heard_t if heard_t not in acc else 0.0)); p_exp_t = p_exp_t / z if heard_t not in acc else min(1.0, p_exp_t)
            else:
                p_exp_t = float(pt_am[s[2] - 1]); heard_t = int(pt_am.argmax()) + 1
            parts = {}
            for part, exp, probs, labels in (("initial", s[0], pi, self.inis), ("final", s[1], pfn, self.fins)):
                pe = float(probs[labels.index(exp)]); heard = labels[int(probs.argmax())]
                ok = heard == exp or pe >= self.thr[part]
                code = None; var = False
                if not ok:
                    code = (C.initial_code if part == "initial" else C.final_code)(exp, heard)
                    if C.accepted_variant(part, exp, heard, accent, s[0]): ok = True; var = True
                parts[part] = dict(expected=exp, heard=exp if (ok and not var) else heard, ok=bool(ok), confidence=round(pe if (ok and not var) else 1 - pe, 3), error=code, accepted_variant=var)
            ok = (heard_t in acc) or p_exp_t >= self.thr['tone'] or free
            code = None; var = False
            if not ok:
                code = C.tone_code(s[2], heard_t)
                if C.accepted_variant("tone", s[2], heard_t, accent): ok = True; var = True
            # pitch contour of the syllable (5 points, semitones re speaker reference, /3 so about -2..+2)
            t0 = max(0, (r["a"] - 1) * 4); t1 = min(len(f0), ((r["nx"] if r["nx"] is not None else r["b"] + 8)) * 4)
            seg = f0[t0:t1]; vi = np.nonzero(seg > 0)[0]; contour = None; shape = None
            if len(vi) >= 4:
                # longest voiced run
                runs = np.split(vi, np.nonzero(np.diff(vi) > 2)[0] + 1); run = max(runs, key=len)
                if len(run) >= 4:
                    st = 12 * np.log2(seg[run] / ref_show)
                    c = np.interp(np.linspace(0, len(st) - 1, 5), np.arange(len(st)), st)
                    contour = [round(float(v) / 3.0, 2) for v in c]
                    shape = self._shape(s[2], acc, c) if (ok and not var and not free and len(syls) <= 2) else None
            parts["tone"] = dict(expected=s[2], heard=s[2] if (ok and not var) else heard_t, ok=bool(ok), confidence=round(p_exp_t if (ok and not var) else 1 - p_exp_t, 3),
                                 error=code, accepted_variant=var, shape=shape, pitch=contour)
            if free:   # nothing was intended: report what was heard (fused best guess) and how sure
                for part, probs, labels in (("initial", pi, self.inis), ("final", pfn, self.fins)):
                    k = int(probs.argmax()); parts[part].update(expected=None, heard=labels[k], ok=None, confidence=round(float(probs[k]), 3), error=None)
                tk = heard_t if ht is not None else int(pt_am.argmax()) + 1
                parts["tone"].update(expected=None, heard=tk, ok=None, confidence=round(float(ht[tk - 1] if ht is not None else pt_am[tk - 1]), 3), error=None)
            else:
                for p in parts.values(): ntot += 1; nok += bool(p["ok"])
            end = (r["nx"] if r["nx"] is not None else min(T, r["b"] + 6)) * self.am.frame_s
            out.append(dict(index=i, start=round(max(0.0, (r["a"] - 1) * self.am.frame_s), 2), end=round(end, 2), **parts))
        return dict(version="0.2", overall=(round(nok / ntot, 3) if ntot else None), syllables=out, warnings=warnings, free=free,
                    speaker_pitch_hz=round(ref, 1))

    @staticmethod
    def _shape(tone, acc, c):
        """Advisory shape note when the tone category is right. c: 5 contour points in semitones."""
        if len(acc) != 1: return None
        t = next(iter(acc)); rng = float(c.max() - c.min())
        if t == 1 and rng > 3.5: return "tone1_not_level"
        if t == 2 and c[-1] - c.min() < 1.5: return "tone2_rise_too_small"
        if t == 4 and c.max() - c[-1] < 2.5: return "tone4_fall_too_small"
        return None
