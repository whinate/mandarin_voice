"""Acoustic model wrapper: streaming zipformer transducer with pinyin initial / toned-final tokens.
Runs encoder, decoder, joiner with onnxruntime so we can get full posteriors (sherpa-onnx hides them)."""
import numpy as np, onnxruntime as ort, os
import kaldi_native_fbank as knf

def log_softmax(x):
    m = x.max(-1, keepdims=True); y = x - m
    return y - np.log(np.exp(y).sum(-1, keepdims=True))

class AM:
    def __init__(self, d, tag="epoch-12-avg-2-chunk-16-left-64", int8=False, threads=2):
        so = ort.SessionOptions(); so.intra_op_num_threads = threads; so.inter_op_num_threads = 1
        sfx = ".int8.onnx" if int8 else ".onnx"
        self.enc = ort.InferenceSession(f"{d}/encoder-{tag}{sfx}", so)
        self.dec = ort.InferenceSession(f"{d}/decoder-{tag}{sfx}", so)
        self.joi = ort.InferenceSession(f"{d}/joiner-{tag}{sfx}", so)
        meta = self.enc.get_modelmeta().custom_metadata_map
        self.T = int(meta["T"]); self.shift = int(meta["decode_chunk_len"])
        self.tokens = [l.split()[0] for l in open(f"{d}/tokens.txt", encoding="utf8")]
        self.tok2id = {t: i for i, t in enumerate(self.tokens)}
        self.V = int(self.dec.get_modelmeta().custom_metadata_map["vocab_size"])
        self.ctx = int(self.dec.get_modelmeta().custom_metadata_map["context_size"])
        self.state_in = self.enc.get_inputs()[1:]
        self.out_names = [o.name for o in self.enc.get_outputs()]
        self.frame_s = 0.04
        self._dec_cache = {}

    def fbank(self, wav):
        o = knf.FbankOptions(); o.frame_opts.dither = 0; o.frame_opts.snip_edges = False
        o.frame_opts.samp_freq = 16000; o.mel_opts.num_bins = 80; o.mel_opts.high_freq = -400
        f = knf.OnlineFbank(o); f.accept_waveform(16000, wav.tolist()); f.input_finished()
        return np.stack([f.get_frame(i) for i in range(f.num_frames_ready)]).astype(np.float32)

    def encode(self, wav, tail_pad=0.6):
        """wav: float32 16k. Returns encoder_out [T', 320] at 25 Hz."""
        wav = np.concatenate([wav.astype(np.float32), np.zeros(int(16000 * tail_pad), np.float32)])
        feats = self.fbank(wav)
        states = {}
        for i in self.state_in:
            shp = [1 if isinstance(s, str) else s for s in i.shape]
            states[i.name] = np.zeros(shp, np.int64 if "int64" in i.type else np.float32)
        outs = []; pos = 0
        while pos + self.T <= len(feats):
            x = feats[pos:pos + self.T][None]
            res = self.enc.run(None, {"x": x, **states})
            outs.append(res[0][0])
            for n, v in zip(self.out_names[1:], res[1:]):
                states[n.replace("new_", "")] = v
            pos += self.shift
        return np.concatenate(outs) if outs else np.zeros((0, 320), np.float32)

    def decoder_out(self, ctxs):
        """ctxs: list of tuples (len ctx) -> [n,320], cached."""
        need = [c for c in set(ctxs) if c not in self._dec_cache]
        if need:
            o = self.dec.run(None, {"y": np.array(need, np.int64)})[0]
            for c, v in zip(need, o): self._dec_cache[c] = v
        return np.stack([self._dec_cache[c] for c in ctxs])

    def joint(self, enc, dec):
        """enc [n,320], dec [n,320] -> log probs [n,V]"""
        return log_softmax(self.joi.run(None, {"encoder_out": enc.astype(np.float32), "decoder_out": dec.astype(np.float32)})[0])

    def greedy(self, enc, max_sym=1):
        ctx = (0,) * self.ctx; hyp = []; times = []; 
        for t in range(len(enc)):
            for _ in range(max_sym):
                lp = self.joint(enc[t:t+1], self.decoder_out([ctx]))[0]
                k = int(lp.argmax())
                if k == 0: break
                hyp.append(k); times.append(t); ctx = ctx[1:] + (k,)
        return hyp, times

    def lattice(self, enc, ys):
        """log probs for teacher-forced token sequence ys. Returns L [T, U+1, V]."""
        U = len(ys); pad = [0] * self.ctx + list(ys)
        ctxs = [tuple(pad[u:u + self.ctx]) for u in range(U + 1)]
        dec = self.decoder_out(ctxs)  # [U+1,320]
        T = len(enc)
        e = np.repeat(enc, U + 1, axis=0); d = np.tile(dec, (T, 1))
        return self.joint(e, d).reshape(T, U + 1, -1)

    def align(self, L, ys, one_per_frame=False):
        """Viterbi RNN-T alignment. Returns emission frame for each token and total log prob."""
        T, U1, _ = L.shape; U = U1 - 1
        NEG = -1e30
        blank = L[:, :, 0]; emit = np.stack([L[:, u, ys[u]] for u in range(U)], 1) if U else np.zeros((T, 0))
        D = np.full((T + 1, U + 1), NEG); D[0, 0] = 0; B = np.zeros((T + 1, U + 1), np.int8)
        for t in range(T + 1):
            for u in range(U + 1):
                if t == 0 and u == 0: continue
                a = D[t - 1, u] + blank[t - 1, u] if t > 0 else NEG
                b = D[t, u - 1] + emit[t, u - 1] if (u > 0 and t < T) else NEG
                if a >= b: D[t, u] = a; B[t, u] = 0
                else: D[t, u] = b; B[t, u] = 1
        t, u = T, U; fr = [0] * U
        while t > 0 or u > 0:
            if B[t, u] == 1: u -= 1; fr[u] = t
            else: t -= 1
        return fr, D[T, U]
