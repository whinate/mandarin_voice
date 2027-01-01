// Adapter for the pronunciation scorer described in scoring-interface.md (v0.1).
// The real scorer is a browser module (scorer.js + ONNX files) that is not delivered yet.
// Until it is, `ready` stays false and the app shows no automatic verdicts at all.

const MODEL_BASE_URL = './scoring-model/';

let scorer = null;
let state = 'absent'; // 'absent' | 'loading' | 'ready'

export const scorerState = () => state;

/** Try to load the scorer module. Safe to call at start-up: absence is the normal case for now. */
export async function loadScorer() {
  if (state !== 'absent') return state;
  try {
    const head = await fetch(`${MODEL_BASE_URL}scorer.js`, { method: 'HEAD' });
    if (!head.ok) return state;
    state = 'loading';
    const mod = await import(`../scoring-model/scorer.js`);
    scorer = await mod.createScorer({ modelBaseUrl: MODEL_BASE_URL });
    state = 'ready';
  } catch (e) {
    state = 'absent';
  }
  return state;
}

/** Target in the interface's shape. Citation tones: the scorer applies sandhi itself. */
export function toTarget(syls, hanzi) {
  return syls.filter((s) => !s.bad).map((s, i) => ({
    hanzi: hanzi[i] || '',
    pinyin: s.written,
    initial: s.initial,
    final: s.final.startsWith('i(') ? 'i' : s.final,
    tone: s.tone,
  }));
}

/** Returns the interface's result object, or null when no scorer is connected. */
export async function score({ pcm, syls, hanzi, accent = 'tw' }) {
  if (state !== 'ready') return null;
  return scorer.score({ audio: pcm, sampleRate: 16000, target: toTarget(syls, hanzi), accent });
}

/** How to show one part (tone, initial or final) of a syllable result. */
export function verdict(part) {
  if (!part) return 'none';
  if (part.ok) return part.accepted_variant ? 'variant' : 'ok';
  if (part.confidence >= 0.6) return 'miss';
  if (part.confidence >= 0.4) return 'unsure';
  return 'none'; // too unsure to call it either way
}
