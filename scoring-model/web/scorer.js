// Mandarin pronunciation scorer for the browser (and Node, for tests).
// Mirrors scoring-model/py/{am,f0,head,codes,scorer}.py. See scoring-interface.md for input and output.
//
//   import { createScorer } from './scorer.js';
//   const scorer = await createScorer();                       // browser: loads ./ort and ./models next to this file
//   const result = await scorer.score({ audio, target, accent: 'tw' });
//
// Options: `modelBaseUrl` (folder that holds models/), or `base` (the models folder itself); `ort` to pass an
// ONNX runtime yourself (onnxruntime-node in tests), `meta` to pass meta.json already parsed.

const SR = 16000;

// ---------------------------------------------------------------- feature extraction (Kaldi-style fbank)
function makeFbank() {
  const WIN = 400, SHIFT = 160, NFFT = 512, NB = 80;
  const win = new Float64Array(WIN);
  for (let i = 0; i < WIN; i++) win[i] = Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)), 0.85);
  const mel = (f) => 1127 * Math.log(1 + f / 700);
  const ml = mel(20), mh = mel(SR / 2 - 400), d = (mh - ml) / (NB + 1);
  const bins = [];
  for (let b = 0; b < NB; b++) {
    const left = ml + b * d, center = left + d, right = center + d;
    let first = -1; const w = [];
    for (let i = 0; i < NFFT / 2; i++) {
      const m = mel((i * SR) / NFFT);
      if (m > left && m < right) {
        if (first < 0) first = i;
        w.push(m <= center ? (m - left) / (center - left) : (right - m) / (right - center));
      }
    }
    bins.push({ first, w: Float64Array.from(w) });
  }
  // radix-2 FFT tables
  const rev = new Uint16Array(NFFT); const bits = 9;
  for (let i = 0; i < NFFT; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); rev[i] = r; }
  const cosT = new Float64Array(NFFT / 2), sinT = new Float64Array(NFFT / 2);
  for (let i = 0; i < NFFT / 2; i++) { cosT[i] = Math.cos((2 * Math.PI * i) / NFFT); sinT[i] = Math.sin((2 * Math.PI * i) / NFFT); }
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT), fr = new Float64Array(WIN);
  return function fbank(wav) {
    const N = wav.length, nf = Math.floor((N + SHIFT / 2) / SHIFT);
    const out = new Float32Array(nf * NB);
    for (let t = 0; t < nf; t++) {
      const start = t * SHIFT + SHIFT / 2 - WIN / 2; let mean = 0;
      for (let i = 0; i < WIN; i++) {
        let s = start + i;
        while (s < 0 || s >= N) s = s < 0 ? -s - 1 : 2 * N - 1 - s;
        fr[i] = wav[s]; mean += fr[i];
      }
      mean /= WIN;
      for (let i = 0; i < WIN; i++) fr[i] -= mean;
      for (let i = WIN - 1; i > 0; i--) fr[i] -= 0.97 * fr[i - 1];
      fr[0] -= 0.97 * fr[0];
      re.fill(0); im.fill(0);
      for (let i = 0; i < WIN; i++) re[rev[i]] = fr[i] * win[i];
      for (let size = 2; size <= NFFT; size <<= 1) {
        const half = size >> 1, step = NFFT / size;
        for (let i = 0; i < NFFT; i += size) {
          for (let j = 0, k = 0; j < half; j++, k += step) {
            const a = i + j, b = a + half;
            const tr = re[b] * cosT[k] + im[b] * sinT[k], ti = im[b] * cosT[k] - re[b] * sinT[k];
            re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          }
        }
      }
      for (let b = 0; b < NB; b++) {
        const { first, w } = bins[b]; let e = 0;
        for (let i = 0; i < w.length; i++) { const k = first + i; e += w[i] * (re[k] * re[k] + im[k] * im[k]); }
        out[t * NB + b] = Math.log(Math.max(e, 1.1920928955078125e-7));
      }
    }
    return { data: out, frames: nf };
  };
}

// ---------------------------------------------------------------- pitch tracker (port of f0.py)
function trackPitch(wav) {
  const HOP = 160, WIN = 640, NC = 4, FMIN = 65, FMAX = 500;
  const lmin = Math.floor(SR / FMAX), lmax = Math.floor(SR / FMIN);
  const N = wav.length;
  const n = Math.max(1, 1 + Math.floor((N - 1) / HOP));
  const pad = new Float64Array(WIN / 2 + N + WIN + lmax + HOP);
  { let px = 0, py = 0; for (let i = 0; i < N; i++) { const y = wav[i] - px + 0.99 * py; px = wav[i]; py = y; pad[WIN / 2 + i] = Math.fround(y); } } // DC blocker, about 25 Hz high-pass
  const f0 = new Float32Array(n), strength = new Float32Array(n), rms = new Float32Array(n);
  const cval = new Float64Array(n * NC), cf = new Float64Array(n * NC);
  const ncc = new Float64Array(lmax + 1), sq = new Float64Array(WIN + lmax + 1);
  for (let t = 0; t < n; t++) {
    const o = t * HOP; let e0 = 0;
    sq[0] = 0;
    for (let i = 0; i < WIN + lmax; i++) sq[i + 1] = sq[i] + pad[o + i] * pad[o + i];
    e0 = sq[WIN];
    rms[t] = 10 * Math.log10(e0 / WIN + 1e-10);
    for (let lag = 0; lag <= lmax; lag++) {
      if (lag < lmin - 1) { ncc[lag] = -1; continue; }
      let c = 0;
      for (let i = 0; i < WIN; i++) c += pad[o + i] * pad[o + i + lag];
      ncc[lag] = c / Math.sqrt(e0 * (sq[lag + WIN] - sq[lag]) + 1e-9);
    }
    // top NC local maxima
    const bl = [0, 0, 0, 0], bv = [-2, -2, -2, -2];
    for (let lag = lmin; lag < lmax; lag++) {
      const v = ncc[lag] > ncc[lag - 1] && ncc[lag] >= ncc[lag + 1] ? ncc[lag] : -1;
      for (let k = 0; k < NC; k++) {
        if (v > bv[k]) { for (let j = NC - 1; j > k; j--) { bv[j] = bv[j - 1]; bl[j] = bl[j - 1]; } bv[k] = v; bl[k] = lag; break; }
      }
    }
    for (let k = 0; k < NC; k++) {
      const lag = bl[k], y0 = ncc[lag - 1], y1 = ncc[lag], y2 = ncc[Math.min(lag + 1, lmax)];
      let d = (0.5 * (y0 - y2)) / (y0 - 2 * y1 + y2 - 1e-9); d = Math.max(-1, Math.min(1, d));
      cval[t * NC + k] = bv[k]; cf[t * NC + k] = SR / (lag + d);
    }
  }
  let peak = -Infinity; for (let t = 0; t < n; t++) peak = Math.max(peak, rms[t]);
  const S = NC + 1, D = new Float64Array(n * S), Bk = new Int32Array(n * S);
  const vcost = (t, k) => { const loud = Math.max(0, Math.min(1, (rms[t] - (peak - 45)) / 15)); const c = cval[t * NC + k]; return 1 - c + (c <= 0 ? 10 : 0) + (1 - loud) * 0.6 + (loud <= 0 ? 10 : 0); };
  const ucost = (t) => 0.42 + Math.max(0, Math.min(1, (rms[t] - (peak - 45)) / 15)) * 0.12;
  for (let k = 0; k < NC; k++) D[k] = vcost(0, k);
  D[NC] = ucost(0);
  for (let t = 1; t < n; t++) {
    const p = (t - 1) * S, q = t * S, fromu = D[p + NC] + 0.25;
    for (let k = 0; k < NC; k++) {
      let best = 0, bvv = Infinity; const lf = Math.log2(cf[t * NC + k]);
      for (let j = 0; j < NC; j++) {
        const v = D[p + j] + Math.min(Math.abs(lf - Math.log2(cf[(t - 1) * NC + j])), 1.5) * 1.4;
        if (v < bvv) { bvv = v; best = j; }
      }
      if (fromu < bvv) { D[q + k] = fromu + vcost(t, k); Bk[q + k] = NC; } else { D[q + k] = bvv + vcost(t, k); Bk[q + k] = best; }
    }
    let bu = 0, tu = Infinity;
    for (let j = 0; j < NC; j++) { const v = D[p + j] + 0.25; if (v < tu) { tu = v; bu = j; } }
    if (D[p + NC] <= tu) { D[q + NC] = D[p + NC] + ucost(t); Bk[q + NC] = NC; } else { D[q + NC] = tu + ucost(t); Bk[q + NC] = bu; }
  }
  let s = 0; { let m = Infinity; for (let k = 0; k < S; k++) if (D[(n - 1) * S + k] < m) { m = D[(n - 1) * S + k]; s = k; } }
  for (let t = n - 1; t >= 0; t--) {
    if (s < NC) { f0[t] = cf[t * NC + s]; strength[t] = cval[t * NC + s]; } else { f0[t] = 0; strength[t] = cval[t * NC]; }
    s = Bk[t * S + s];
  }
  return { f0, strength, rms, n };
}

// ---------------------------------------------------------------- error codes and accent variants (port of codes.py)
const RETRO = { zh: 'z', ch: 'c', sh: 's' }, DENT = { z: 'zh', c: 'ch', s: 'sh' };
const UNASP = { p: 'b', t: 'd', k: 'g', q: 'j', ch: 'zh', c: 'z' }, ASP = { b: 'p', d: 't', g: 'k', j: 'q', zh: 'ch', z: 'c' };
const PAL = { j: 'zh', q: 'ch', x: 'sh' }, PALR = { zh: 'j', ch: 'q', sh: 'x' };
const N2NG = { an: 'ang', en: 'eng', in: 'ing', ian: 'iang', uan: 'uang', un: 'ong' };
const NG2N = { ang: 'an', eng: 'en', ing: 'in', iang: 'ian', uang: 'uan', ong: 'un' };
const UML = { 'ü': 'u', 'üe': 'ue', 'üan': 'uan', 'ün': 'un' }, UMLR = { u: 'ü', uan: 'üan', un: 'ün', i: 'ü' };
const FLAT = { ai: 'a', ei: 'e', ao: 'a', ou: 'o', ie: 'i', uo: 'u', 'üe': 'ü' };
export function initialCode(e, h) {
  if (e === h) return null;
  if (RETRO[e] === h) return 'retroflex_as_dental';
  if (DENT[e] === h) return 'dental_as_retroflex';
  if (UNASP[e] === h) return 'unaspirated';
  if (ASP[e] === h) return 'overaspirated';
  if (PAL[e] === h) return 'palatal_as_retroflex';
  if (PALR[e] === h) return 'retroflex_as_palatal';
  for (const [a, b] of [['n', 'l'], ['l', 'n'], ['r', 'l'], ['h', 'f'], ['f', 'h']]) if (e === a && h === b) return `${a}_as_${b}`;
  if (h === '') return 'initial_missing';
  return 'initial_other';
}
export function finalCode(e, h) {
  if (e === h) return null;
  if (N2NG[e] === h) return 'n_as_ng';
  if (NG2N[e] === h) return 'ng_as_n';
  if (UML[e] === h || (e === 'ü' && h === 'u')) return 'u_umlaut_as_u';
  if (UMLR[e] === h && e !== 'i') return 'u_as_u_umlaut';
  if (e.length > 1 && 'iuü'.includes(e[0]) && h === e.slice(1)) return 'medial_missing';
  if (h.length > 1 && 'iuü'.includes(h[0]) && e === h.slice(1)) return 'medial_added';
  if (FLAT[e] === h) return 'diphthong_flat';
  if (e === 'er') return 'erhua_missing';
  return 'final_other';
}
function acceptedVariant(part, e, h, accent, ini) {
  if (accent !== 'tw') return false;
  if (part === 'initial') return RETRO[e] === h;
  if (part === 'final') {
    const k = `${e}>${h}`;
    return k === 'eng>en' || k === 'ing>in' || k === 'in>ing' || k === 'en>eng' || (e === 'eng' && h === 'ong' && ['b', 'p', 'm', 'f', ''].includes(ini));
  }
  if (part === 'tone') return e === 5;
  return false;
}
function surfaceTones(syls, hanzi) {
  const t = syls.map((s) => s[2]), n = t.length, out = t.map((x) => new Set([x]));
  let i = 0;
  while (i < n) {
    if (t[i] === 3) {
      let j = i;
      while (j + 1 < n && t[j + 1] === 3) j++;
      if (j - i === 1) out[i] = new Set([2]);
      else if (j - i >= 2) { for (let k = i; k < j; k++) out[k] = new Set([2, 3]); out[j - 1] = new Set([2]); }
      i = j + 1;
    } else i++;
  }
  if (hanzi && hanzi.length === n) {
    for (let k = 0; k < n; k++) {
      const nxt = k + 1 < n ? t[k + 1] : null;
      if (hanzi[k] === '不' && t[k] === 4 && nxt === 4) out[k] = new Set([2]);
      if (hanzi[k] === '一' && t[k] === 1) {
        if (nxt === 4) out[k] = new Set([2, 1]);
        else if (nxt === 1 || nxt === 2 || nxt === 3) out[k] = new Set([4, 1]);
        else if (nxt === 5) out[k] = new Set([1, 2, 4]);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- scorer
export async function createScorer({ ort, modelBaseUrl, base, meta, sessionOptions, wAm = 0.5, thr = { initial: 0.05, final: 0.1, tone: 0.3 }, maxwin = 14, topInitials = 12 } = {}) {
  if (!ort) {                                     // browser: load the bundled onnxruntime-web (WebAssembly)
    ort = await import(new URL('./ort/ort.wasm.min.mjs', import.meta.url).href);
    ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
  }
  if (!base) base = modelBaseUrl ? `${modelBaseUrl.replace(/\/$/, '')}/models` : new URL('./models', import.meta.url).href;
  if (!meta) meta = await (await fetch(`${base}/meta.json`)).json();
  const mk = (f) => ort.InferenceSession.create(`${base}/${f}`, sessionOptions);
  const [enc, dec, joi, head] = await Promise.all([mk(meta.files.encoder), mk(meta.files.decoder), mk(meta.files.joiner), mk(meta.files.head)]);
  const V = meta.tokens.length, T_IN = meta.T, SHIFT = meta.shift, DJ = 320, FRAME_S = 0.04, HEAD_D = 336, MAXL = 24;
  const fbank = makeFbank();
  const cands = meta.cands;                       // [iniIdx, finIdx, tone, tok1, tok2 or -1]
  const inis = meta.inis, fins = meta.fins, C = cands.length;
  const candIndex = new Map(cands.map((c, i) => [`${inis[c[0]]}|${fins[c[1]]}|${c[2]}`, i]));
  const tokKey = new Map(cands.map((c, i) => [c[4] < 0 ? `${c[3]}` : `${c[3]},${c[4]}`, i]));
  const decCache = new Map();

  async function encode(wav) {
    const padded = new Float32Array(wav.length + Math.round(0.6 * SR)); padded.set(wav);
    const { data, frames } = fbank(padded);
    let states = {};
    for (const s of meta.enc_states) {
      const size = s.shape.reduce((a, b) => a * b, 1);
      states[s.name] = new ort.Tensor(s.dtype, s.dtype === 'int64' ? new BigInt64Array(size) : new Float32Array(size), s.shape);
    }
    const chunks = [];
    for (let pos = 0; pos + T_IN <= frames; pos += SHIFT) {
      const x = new ort.Tensor('float32', data.slice(pos * 80, (pos + T_IN) * 80), [1, T_IN, 80]);
      const res = await enc.run({ x, ...states });
      chunks.push(res[meta.enc_out].data);
      const ns = {};
      for (const s of meta.enc_states) ns[s.name] = res[s.new_name];
      states = ns;
    }
    const total = chunks.reduce((a, c) => a + c.length, 0), out = new Float32Array(total);
    let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
    return { data: out, T: total / DJ };
  }
  async function decoderOut(ctxs) {                // ctxs: array of [a,b]; returns array of Float32Array(320)
    const need = []; const seen = new Set();
    for (const c of ctxs) { const k = c[0] * 1000 + c[1]; if (!decCache.has(k) && !seen.has(k)) { seen.add(k); need.push(c); } }
    if (need.length) {
      const y = new BigInt64Array(need.length * 2);
      need.forEach((c, i) => { y[2 * i] = BigInt(c[0]); y[2 * i + 1] = BigInt(c[1]); });
      const r = (await dec.run({ y: new ort.Tensor('int64', y, [need.length, 2]) }))[dec.outputNames[0]].data;
      need.forEach((c, i) => decCache.set(c[0] * 1000 + c[1], r.slice(i * DJ, (i + 1) * DJ)));
    }
    return ctxs.map((c) => decCache.get(c[0] * 1000 + c[1]));
  }
  // log-softmax joint for rows (encRows: Float32Array n*320, decRows likewise) -> Float32Array n*V
  async function joint(e, d, n) {
    const out = new Float32Array(n * V), B = 4096;
    for (let s = 0; s < n; s += B) {
      const m = Math.min(B, n - s);
      const r = (await joi.run({ encoder_out: new ort.Tensor('float32', e.subarray(s * DJ, (s + m) * DJ), [m, DJ]), decoder_out: new ort.Tensor('float32', d.subarray(s * DJ, (s + m) * DJ), [m, DJ]) })).logp.data;
      out.set(r, s * V);
    }
    return out;
  }
  // log probs for contexts over window frames [a, a+W): returns Float32Array nctx*W*V
  async function lpWindow(encD, a, W, ctxs) {
    const dcs = await decoderOut(ctxs), n = ctxs.length * W;
    const e = new Float32Array(n * DJ), d = new Float32Array(n * DJ);
    for (let c = 0; c < ctxs.length; c++) for (let t = 0; t < W; t++) {
      const r = (c * W + t) * DJ;
      e.set(encD.subarray((a + t) * DJ, (a + t + 1) * DJ), r); d.set(dcs[c], r);
    }
    return joint(e, d, n);
  }
  async function greedy(encD, T) {
    let ctx = [0, 0], t = 0; const hyp = [];
    while (t < T) {
      const W = T - t, lp = await lpWindow(encD, t, W, [ctx]); let found = -1, tok = 0;
      for (let i = 0; i < W && found < 0; i++) {
        let mx = -Infinity, am = 0; const o = i * V;
        for (let k = 0; k < V; k++) if (lp[o + k] > mx) { mx = lp[o + k]; am = k; }
        if (am !== 0) { found = i; tok = am; }
      }
      if (found < 0) break;
      hyp.push(tok); ctx = [ctx[1], tok]; t += found + 1;
    }
    return hyp;
  }
  function tokensToSyls(h) {
    const syls = []; let i = 0;
    while (i < h.length) {
      if (i + 1 < h.length && tokKey.has(`${h[i]},${h[i + 1]}`)) { syls.push(tokKey.get(`${h[i]},${h[i + 1]}`)); i += 2; }
      else if (tokKey.has(`${h[i]}`)) { syls.push(tokKey.get(`${h[i]}`)); i += 1; } else i += 1;
    }
    return syls.map((ci) => [inis[cands[ci][0]], fins[cands[ci][1]], cands[ci][2]]);
  }
  async function align(encD, T, toks) {
    const U = toks.length, pad = [0, 0, ...toks], ctxs = [];
    for (let u = 0; u <= U; u++) ctxs.push([pad[u], pad[u + 1]]);
    const dcs = await decoderOut(ctxs), n = T * (U + 1);
    const e = new Float32Array(n * DJ), d = new Float32Array(n * DJ);
    for (let t = 0; t < T; t++) for (let u = 0; u <= U; u++) { const r = (t * (U + 1) + u) * DJ; e.set(encD.subarray(t * DJ, (t + 1) * DJ), r); d.set(dcs[u], r); }
    const L = await joint(e, d, n), NEG = -1e30, W1 = U + 1;
    const D = new Float64Array((T + 1) * W1).fill(NEG), B = new Uint8Array((T + 1) * W1); D[0] = 0;
    for (let t = 0; t <= T; t++) for (let u = 0; u <= U; u++) {
      if (t === 0 && u === 0) continue;
      const a = t > 0 ? D[(t - 1) * W1 + u] + L[((t - 1) * W1 + u) * V] : NEG;
      const b = u > 0 && t < T ? D[t * W1 + u - 1] + L[(t * W1 + u - 1) * V + toks[u - 1]] : NEG;
      if (a >= b) { D[t * W1 + u] = a; B[t * W1 + u] = 0; } else { D[t * W1 + u] = b; B[t * W1 + u] = 1; }
    }
    const fr = new Array(U).fill(0); let t = T, u = U;
    while (t > 0 || u > 0) { if (B[t * W1 + u] === 1) { u--; fr[u] = t; } else t--; }
    return { fr, total: D[T * W1 + U] };
  }
  // candidate syllable scores in window [a,b]; returns {idx: kept candidate indices, post: probabilities}
  async function scoreSyllable(encD, ctx0, a, b, nxt, expIdx) {
    const W = b - a + 1, p2 = ctx0[1];
    const lp0 = await lpWindow(encD, a, W, [ctx0]);
    const cs0 = new Float64Array(W + 1); for (let t = 0; t < W; t++) cs0[t + 1] = cs0[t] + lp0[t * V];
    // prune by first token
    const firstTok = new Map();
    for (let ci = 0; ci < C; ci++) if (!firstTok.has(cands[ci][3])) {
      let m = -Infinity; const k = cands[ci][3];
      for (let t = 0; t < W; t++) m = Math.max(m, cs0[t] + lp0[t * V + k]);
      firstTok.set(k, m);
    }
    const keepTok = new Set([...firstTok.entries()].sort((x, y) => y[1] - x[1]).slice(0, topInitials).map((x) => x[0]));
    if (expIdx != null) keepTok.add(cands[expIdx][3]);
    const kept = []; for (let ci = 0; ci < C; ci++) if (keepTok.has(cands[ci][3])) kept.push(ci);
    const ctxList = [], ctxMap = new Map();
    const addCtx = (x, y) => { const k = x * 1000 + y; if (!ctxMap.has(k)) { ctxMap.set(k, ctxList.length); ctxList.push([x, y]); } return ctxMap.get(k); };
    const j1 = new Int32Array(kept.length), j2 = new Int32Array(kept.length);
    kept.forEach((ci, i) => { const c = cands[ci]; j1[i] = addCtx(p2, c[3]); j2[i] = c[4] < 0 ? j1[i] : addCtx(c[3], c[4]); });
    const lp = await lpWindow(encD, a, W, ctxList), nc = ctxList.length;
    const cs = new Float64Array(nc * (W + 1));
    for (let c = 0; c < nc; c++) for (let t = 0; t < W; t++) cs[c * (W + 1) + t + 1] = cs[c * (W + 1) + t] + lp[(c * W + t) * V];
    const sc = new Float64Array(kept.length);
    for (let i = 0; i < kept.length; i++) {
      const c = cands[kept[i]], q1 = j1[i] * (W + 1), q2 = j2[i] * (W + 1); let best = -Infinity, hm = -Infinity;
      for (let t = 0; t < W; t++) {
        const tail = nxt != null ? cs[q2 + W - 1] - cs[q2 + t] + lp[(j2[i] * W + W - 1) * V + nxt] : cs[q2 + W] - cs[q2 + t];
        if (c[4] < 0) best = Math.max(best, cs0[t] + lp0[t * V + c[3]] + tail);
        else {
          hm = Math.max(hm, cs0[t] + lp0[t * V + c[3]] - cs[q1 + t]);
          best = Math.max(best, hm + cs[q1 + t] + lp[(j1[i] * W + t) * V + c[4]] + tail);
        }
      }
      sc[i] = best;
    }
    let mx = -Infinity; for (const v of sc) mx = Math.max(mx, v);
    let sum = 0; const post = new Float64Array(kept.length);
    for (let i = 0; i < kept.length; i++) { post[i] = Math.exp(sc[i] - mx); sum += post[i]; }
    for (let i = 0; i < kept.length; i++) post[i] /= sum;
    return { kept, post };
  }
  function fuse(pa, ph) {
    const n = pa.length, l = new Float64Array(n); let mx = -Infinity;
    for (let i = 0; i < n; i++) { l[i] = wAm * Math.log(pa[i] + 1e-6) + (1 - wAm) * Math.log(ph[i] + 1e-6); mx = Math.max(mx, l[i]); }
    let s = 0; for (let i = 0; i < n; i++) { l[i] = Math.exp(l[i] - mx); s += l[i]; }
    for (let i = 0; i < n; i++) l[i] /= s;
    return l;
  }
  const softmax = (z, o, n) => { let mx = -Infinity; for (let i = 0; i < n; i++) mx = Math.max(mx, z[o + i]); const p = new Float64Array(n); let s = 0; for (let i = 0; i < n; i++) { p[i] = Math.exp(z[o + i] - mx); s += p[i]; } for (let i = 0; i < n; i++) p[i] /= s; return p; };
  const argmax = (p) => { let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return b; };
  const r3 = (x) => Math.round(x * 1000) / 1000, r2 = (x) => Math.round(x * 100) / 100;

  async function score({ audio, target = null, accent = 'tw', speakerPitchHz = null }) {
    let wav = audio instanceof Float32Array ? audio : Float32Array.from(audio);
    const warnings = []; let peak = 0, nclip = 0;
    for (let i = 0; i < wav.length; i++) { const v = Math.abs(wav[i]); if (v > peak) peak = v; if (v > 0.99) nclip++; }
    if (wav.length < 0.25 * SR) warnings.push('too_short');
    if (peak < 0.02) warnings.push('too_quiet');
    if (peak > 0.99 && nclip / wav.length > 0.002) warnings.push('clipped');
    if (peak > 0 && peak < 0.3) { const g = 0.3 / peak; wav = wav.map((v) => v * g); }
    const { data: encD, T } = await encode(wav);
    const free = !target; let syls, hanzi = null, heardCount = null;
    if (free || true) { const h = T ? tokensToSyls(await greedy(encD, T)) : []; heardCount = h.length; if (free) syls = h; }
    if (free) { if (!syls.length) return { version: '0.2', overall: null, syllables: [], warnings: [...warnings, 'could_not_align'], free: true }; }
    else {
      syls = target.map((t) => [t.initial, t.final, Number(t.tone)]);
      hanzi = target.map((t) => t.hanzi); if (!hanzi.every(Boolean)) hanzi = null;
      if (heardCount === 0) warnings.push('could_not_align');
      if (heardCount >= syls.length + 2 || heardCount > 1.5 * syls.length + 1) warnings.push('extra_syllables');
      if (heardCount <= syls.length - 2 || heardCount < 0.6 * syls.length - 0.5) warnings.push('missing_syllables');
    }
    // The base model has no neutral-tone unit for some finals (e.g. xie5). Then it scores the syllable with
    // another tone as a stand-in, and the tone verdict comes from our own model alone.
    const proxy = [], cidx = syls.map((s) => {
      let ci = candIndex.get(`${s[0]}|${s[1]}|${s[2]}`);
      if (ci != null) { proxy.push(false); return ci; }
      if (s[2] === 5) for (const t of [4, 1, 2, 3]) { ci = candIndex.get(`${s[0]}|${s[1]}|${t}`); if (ci != null) break; }
      if (ci == null) throw new Error(`unknown syllable(s): ${JSON.stringify([s])}`);
      proxy.push(true); return ci;
    });
    const toks = [], spans = [];
    for (const ci of cidx) { const c = cands[ci], s0 = toks.length; toks.push(c[3]); if (c[4] >= 0) toks.push(c[4]); spans.push([s0, toks.length]); }
    const { fr, total } = await align(encD, T, toks);
    // pitch features
    const pt = trackPitch(wav); let ref = 150; { const v = []; for (let i = 0; i < pt.n; i++) if (pt.f0[i] > 0) v.push(pt.f0[i]); if (v.length >= 5) { v.sort((x, y) => x - y); ref = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2; } }
    let rmsMax = -Infinity; for (let i = 0; i < pt.n; i++) rmsMax = Math.max(rmsMax, pt.rms[i]);
    const pf = new Float32Array(T * 12);
    for (let i = 0; i < T * 4; i++) {
      if (i < pt.n) { const v = pt.f0[i] > 0; pf[i * 3] = v ? (12 * Math.log2(Math.max(pt.f0[i], 1) / ref)) / 6 : 0; pf[i * 3 + 1] = v ? pt.strength[i] : 0; pf[i * 3 + 2] = Math.max(-1.5, Math.min(0, (pt.rms[i] - rmsMax) / 40)); }
      else pf[i * 3 + 2] = -1.5;
    }
    const refShow = speakerPitchHz || ref;
    // per-syllable base-model posteriors and head windows
    const pad = [0, 0, ...toks], info = [], wins = [];
    for (let si = 0; si < syls.length; si++) {
      const [u0, u1] = spans[si], ctx0 = [pad[u0], pad[u0 + 1]];
      let a = u0 > 0 ? fr[u0 - 1] : Math.max(0, fr[u0] - 6), b, nxt;
      if (u1 < toks.length) { b = fr[u1]; nxt = toks[u1]; } else { b = Math.min(T - 1, fr[u1 - 1] + 6); nxt = null; }
      let nxtEff = nxt;
      if (b - a + 1 > maxwin) {
        const half = Math.floor(maxwin / 2);
        a = Math.max(a, fr[u0] - half); b = Math.min(b, Math.max(fr[u1 - 1] + half, a + 1));
        if (u1 < toks.length && b < fr[u1]) nxtEff = null;
      }
      const { kept, post } = await scoreSyllable(encD, ctx0, a, b, nxtEff, cidx[si]);
      const pi = new Float64Array(inis.length), pfn = new Float64Array(fins.length), ptn = new Float64Array(5);
      kept.forEach((ci, i) => { const c = cands[ci]; pi[c[0]] += post[i]; pfn[c[1]] += post[i]; ptn[c[2] - 1] += post[i]; });
      const A = fr[u0], Bf = fr[u1 - 1], nx = u1 < toks.length ? fr[u1] : null, pv = u0 > 0 ? fr[u0 - 1] : null;
      info.push({ pi, pfn, ptn, a: A, b: Bf, nx });
      const nxw = nx != null ? nx : Math.min(T, Bf + 10), pvw = pv != null ? pv : Math.max(0, A - 10);
      let lo = Math.max(0, Math.min(A - 4, pvw)); lo = Math.max(lo, A - 10);
      let hi = Math.min(T, Math.max(nxw + 1, Bf + 3)); hi = Math.min(hi, Bf + 12);
      const L = Math.min(MAXL, hi - lo), w = new Float32Array(L * HEAD_D);
      for (let k = 0; k < L; k++) {
        const f = lo + k, o = k * HEAD_D;
        w.set(encD.subarray(f * DJ, (f + 1) * DJ), o); w.set(pf.subarray(f * 12, (f + 1) * 12), o + 320);
        w[o + 332] = f < A ? 1 : 0; w[o + 333] = f >= A && f <= Bf ? 1 : 0; w[o + 334] = f > Bf && f < nxw ? 1 : 0; w[o + 335] = f >= nxw ? 1 : 0;
      }
      wins.push({ w, L });
    }
    const Lmax = Math.max(...wins.map((x) => x.L)), Bn = wins.length;
    const hx = new Float32Array(Bn * Lmax * HEAD_D), hm = new Float32Array(Bn * Lmax);
    wins.forEach((x, i) => { hx.set(x.w, i * Lmax * HEAD_D); hm.fill(1, i * Lmax, i * Lmax + x.L); });
    const ho = await head.run({ x: new ort.Tensor('float32', hx, [Bn, Lmax, HEAD_D]), m: new ort.Tensor('float32', hm, [Bn, Lmax]) });
    const surf = surfaceTones(syls, hanzi), out = []; let nok = 0, ntot = 0;
    for (let i = 0; i < syls.length; i++) {
      const s = syls[i], r = info[i];
      const pi = fuse(r.pi, softmax(ho.ini.data, i * inis.length, inis.length)), pfn = fuse(r.pfn, softmax(ho.fin.data, i * fins.length, fins.length));
      const ht = softmax(ho.tone.data, i * 5, 5), acc = new Set([...surf[i], s[2]]); // citation tone always accepted
      let hacc = 0; for (const t of acc) hacc += ht[t - 1];
      let pExpT = Math.exp(wAm * Math.log(r.ptn[s[2] - 1] + 1e-6) + (1 - wAm) * Math.log(hacc + 1e-6));
      const heardT = argmax(ht) + 1;
      const pHeardT = Math.exp(wAm * Math.log(r.ptn[heardT - 1] + 1e-6) + (1 - wAm) * Math.log(ht[heardT - 1] + 1e-6));
      pExpT = acc.has(heardT) ? Math.min(1, pExpT) : pExpT / Math.max(1e-6, pExpT + pHeardT);
      if (proxy[i]) pExpT = Math.min(1, hacc);
      const parts = {};
      for (const [part, exp, probs, labels] of [['initial', s[0], pi, inis], ['final', s[1], pfn, fins]]) {
        const pe = probs[labels.indexOf(exp)], heard = labels[argmax(probs)];
        let ok = heard === exp || pe >= thr[part], code = null, v = false;
        if (!ok) { code = part === 'initial' ? initialCode(exp, heard) : finalCode(exp, heard); if (acceptedVariant(part, exp, heard, accent, s[0])) { ok = true; v = true; } }
        parts[part] = { expected: exp, heard: ok && !v ? exp : heard, ok, confidence: r3(ok && !v ? pe : 1 - pe), error: code, accepted_variant: v };
      }
      let ok = acc.has(heardT) || pExpT >= thr.tone || free, code = null, v = false;
      if (!ok) { code = `tone${s[2]}_as_tone${heardT}`; if (acceptedVariant('tone', s[2], heardT, accent)) { ok = true; v = true; } }
      const t0 = Math.max(0, (r.a - 1) * 4), t1 = Math.min(pt.n, (r.nx != null ? r.nx : r.b + 8) * 4);
      let contour = null, shape = null; const vi = [];
      for (let k = t0; k < t1; k++) if (pt.f0[k] > 0) vi.push(k);
      if (vi.length >= 4) {
        let best = [], cur = [vi[0]];
        for (let k = 1; k < vi.length; k++) { if (vi[k] - vi[k - 1] > 2) { if (cur.length > best.length) best = cur; cur = []; } cur.push(vi[k]); }
        if (cur.length > best.length) best = cur;
        if (best.length >= 4) {
          const st = best.map((k) => 12 * Math.log2(pt.f0[k] / refShow)), c = [];
          for (let q = 0; q < 5; q++) { const x = (q * (st.length - 1)) / 4, x0 = Math.floor(x), x1 = Math.min(st.length - 1, x0 + 1); c.push(st[x0] + (st[x1] - st[x0]) * (x - x0)); }
          contour = c.map((x) => r2(x / 3));
          if (ok && !v && !free && syls.length <= 2 && acc.size === 1) {
            const tt = [...acc][0], mxv = Math.max(...c), mnv = Math.min(...c);
            if (tt === 1 && mxv - mnv > 3.5) shape = 'tone1_not_level';
            else if (tt === 2 && c[4] - mnv < 1.5) shape = 'tone2_rise_too_small';
            else if (tt === 4 && mxv - c[4] < 2.5) shape = 'tone4_fall_too_small';
          }
        }
      }
      parts.tone = { expected: s[2], heard: ok && !v ? s[2] : heardT, ok, confidence: r3(ok && !v ? pExpT : 1 - pExpT), error: code, accepted_variant: v, shape, pitch: contour };
      if (free) {   // nothing was intended: report what was heard (fused best guess) and how sure
        for (const [part, probs, labels] of [['initial', pi, inis], ['final', pfn, fins]]) { const k = argmax(probs); Object.assign(parts[part], { expected: null, heard: labels[k], ok: null, confidence: r3(probs[k]), error: null }); }
        Object.assign(parts.tone, { expected: null, heard: heardT, ok: null, confidence: r3(ht[heardT - 1]), error: null });
      }
      else for (const p of Object.values(parts)) { ntot++; if (p.ok) nok++; }
      const end = (r.nx != null ? r.nx : Math.min(T, r.b + 6)) * FRAME_S;
      out.push({ index: i, start: r2(Math.max(0, (r.a - 1) * FRAME_S)), end: r2(end), ...parts });
    }
    return { version: '0.2', overall: ntot ? r3(nok / ntot) : null, syllables: out, warnings, free, speaker_pitch_hz: Math.round(ref * 10) / 10 };
  }
  return { score, _internal: { fbank, trackPitch, encode } };
}
