// Adapter for the pronunciation scorer (scoring interface v0.2).
// The scorer is a browser module served beside the app at ./scoring-model/ (scorer.js, models/, ort/).
// When it is not there, or fails to load, `state` is 'absent' and the app shows no automatic verdicts.

const MODEL_BASE_URL = new URL('../scoring-model/', import.meta.url).href;

let scorer = null;
let state = 'idle'; // 'idle' | 'loading' | 'ready' | 'absent'
let loading = null;
let loadMs = 0;

export const scorerState = () => state;
export const scorerLoadMs = () => loadMs;

/** Load the scorer once (about 31 MB the first time). Resolves with the final state. */
export function loadScorer() {
  if (loading) return loading;
  state = 'loading';
  loading = (async () => {
    const t0 = performance.now();
    try {
      const head = await fetch(`${MODEL_BASE_URL}scorer.js`, { method: 'HEAD' });
      if (!head.ok) throw new Error('no scorer here');
      const mod = await import(`${MODEL_BASE_URL}scorer.js`);
      scorer = await mod.createScorer({ modelBaseUrl: MODEL_BASE_URL });
      loadMs = Math.round(performance.now() - t0);
      state = 'ready';
    } catch (e) {
      state = 'absent';
    }
    return state;
  })();
  return loading;
}

/** Target in the interface's shape. Citation tones: the scorer accepts correct sandhi itself. */
export function toTarget(syls, hanzi) {
  return syls.filter((s) => !s.bad).map((s, i) => ({
    hanzi: hanzi[i] || '',
    pinyin: s.written,
    initial: s.initial,
    final: s.final.startsWith('i(') ? 'i' : s.final,
    tone: s.tone,
  }));
}

/**
 * Returns the interface's result object, or null when no scorer is connected or it could not
 * score this target (it throws on syllables that are not real Mandarin).
 */
export async function score({ pcm, syls, hanzi, accent = 'tw', speakerPitchHz = null }) {
  if (state !== 'ready') return null;
  try {
    const t0 = performance.now();
    const result = await scorer.score({ audio: pcm, sampleRate: 16000, target: toTarget(syls, hanzi), accent, speakerPitchHz });
    result.ms = Math.round(performance.now() - t0);
    return result;
  } catch (e) {
    return null;
  }
}

/** How to show one part (tone, initial or final) of a syllable result. */
export function verdict(part) {
  if (!part || part.ok === null || part.ok === undefined) return 'none';
  if (part.ok) return part.accepted_variant ? 'variant' : 'ok';
  if (part.confidence >= 0.6) return 'miss';
  if (part.confidence >= 0.4) return 'unsure';
  return 'none'; // too unsure to call it either way
}
