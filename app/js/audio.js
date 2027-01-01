// Audio capture behind one small interface, so other sources can be added later.
// Every source ends in the same thing: { pcm: Float32Array @16 kHz mono, url: playable blob URL }.

export const RATE = 16000;

let ctx = null;
function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

/** Decode any audio blob the browser understands to 16 kHz mono PCM. */
export async function blobToPcm(blob) {
  const buf = await blob.arrayBuffer();
  const decoded = await audioCtx().decodeAudioData(buf);
  const frames = Math.max(1, Math.ceil(decoded.duration * RATE));
  const off = new OfflineAudioContext(1, frames, RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  return out.getChannelData(0).slice();
}

/** Microphone source. start() resolves once recording is live; stop() resolves with the take. */
export class MicSource {
  constructor() { this.stream = null; this.rec = null; this.chunks = []; this.analyser = null; }

  static supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  async start() {
    // Ask for the raw microphone: call-style processing smears the pitch detail tones depend on.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
    const ac = audioCtx();
    if (ac.state === 'suspended') await ac.resume();
    this.node = ac.createMediaStreamSource(this.stream);
    this.analyser = ac.createAnalyser();
    this.analyser.fftSize = 1024;
    this.node.connect(this.analyser);
    this.chunks = [];
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start();
  }

  /** Current input level, 0..1, for the live meter. */
  level() {
    if (!this.analyser) return 0;
    const d = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(d);
    let s = 0;
    for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    return Math.min(1, Math.sqrt(s / d.length) * 6);
  }

  async stop() {
    const rec = this.rec;
    if (!rec) return null;
    const done = new Promise((res) => { rec.onstop = res; });
    rec.stop();
    await done;
    this.release();
    const blob = new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' });
    return takeFromBlob(blob);
  }

  release() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.node) this.node.disconnect();
    this.stream = null; this.rec = null; this.analyser = null; this.node = null;
  }
}

/** File source: a recording picked or shared from elsewhere. */
export async function takeFromBlob(blob) {
  const pcm = await blobToPcm(blob);
  return { pcm, url: URL.createObjectURL(blob), seconds: pcm.length / RATE };
}

/** Basic checks on a take, in the scorer's warning vocabulary. */
export function checkTake(pcm) {
  let peak = 0; let sum = 0;
  for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; sum += a * a; }
  const warnings = [];
  if (pcm.length < RATE * 0.25) warnings.push('too_short');
  if (peak < 0.03) warnings.push('too_quiet');
  if (peak > 0.99) warnings.push('clipped');
  return warnings;
}

/**
 * Pitch track with the YIN method. Returns one value per 10 ms:
 * fundamental frequency in Hz, or 0 where there is no clear voice.
 */
export function pitchTrack(pcm, rate = RATE) {
  const W = Math.round(rate * 0.032);
  const hop = Math.round(rate * 0.01);
  const tauMin = Math.floor(rate / 500);
  const tauMax = Math.ceil(rate / 65);
  const out = [];
  const d = new Float32Array(tauMax + 1);
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; }
  const gate = Math.max(0.01, peak * 0.08);
  for (let start = 0; start + W + tauMax < pcm.length; start += hop) {
    let e = 0;
    for (let j = 0; j < W; j++) e += pcm[start + j] * pcm[start + j];
    if (Math.sqrt(e / W) < gate) { out.push(0); continue; }
    let run = 0; let best = -1;
    d[0] = 1;
    for (let tau = 1; tau <= tauMax; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const x = pcm[start + j] - pcm[start + j + tau]; s += x * x; }
      run += s;
      d[tau] = run > 0 ? (s * tau) / run : 1;
    }
    for (let tau = tauMin; tau < tauMax; tau++) {
      if (d[tau] < 0.15) {
        while (tau + 1 < tauMax && d[tau + 1] < d[tau]) tau++;
        best = tau; break;
      }
    }
    if (best < 0) { out.push(0); continue; }
    // Parabolic interpolation for a finer estimate.
    const a = d[best - 1]; const b = d[best]; const c = d[best + 1];
    const denom = a + c - 2 * b;
    const shift = denom ? (a - c) / (2 * denom) : 0;
    out.push(rate / (best + shift));
  }
  return cleanTrack(out);
}

function cleanTrack(f0) {
  const voiced = f0.filter((v) => v > 0).sort((x, y) => x - y);
  if (!voiced.length) return f0;
  const med = voiced[Math.floor(voiced.length / 2)];
  // Fold octave slips back toward the speaker's median, drop lone frames.
  const out = f0.map((v) => {
    if (!v) return 0;
    let x = v;
    while (x > med * 1.9) x /= 2;
    while (x < med / 1.9) x *= 2;
    return x;
  });
  for (let i = 0; i < out.length; i++) {
    if (out[i] && !(out[i - 1] > 0) && !(out[i + 1] > 0)) out[i] = 0;
  }
  return out;
}
