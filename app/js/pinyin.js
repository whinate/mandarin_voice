// Pinyin parsing: syllable -> { initial, final, tone }, tone marks <-> numbers,
// tone sandhi for what is actually said.

const MARKS = {
  a: ['ā', 'á', 'ǎ', 'à'], e: ['ē', 'é', 'ě', 'è'], i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'], u: ['ū', 'ú', 'ǔ', 'ù'], 'ü': ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
};
const UNMARK = {};
for (const [base, arr] of Object.entries(MARKS)) arr.forEach((m, i) => { UNMARK[m] = [base, i + 1]; });

const INITIALS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's'];

// y/w spellings are zero-initial syllables; map them to the underlying final.
const YW = {
  yi: 'i', ya: 'ia', ye: 'ie', yao: 'iao', you: 'iu', yan: 'ian', yin: 'in', yang: 'iang', ying: 'ing', yong: 'iong', yo: 'o',
  yu: 'ü', yue: 'üe', yuan: 'üan', yun: 'ün',
  wu: 'u', wa: 'ua', wo: 'uo', wai: 'uai', wei: 'ui', wan: 'uan', wen: 'un', wang: 'uang', weng: 'ueng',
};

const FINALS = new Set(['a', 'o', 'e', 'i', 'u', 'ü', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'ong', 'er',
  'ia', 'ie', 'iao', 'iu', 'ian', 'in', 'iang', 'ing', 'iong',
  'ua', 'uo', 'uai', 'ui', 'uan', 'un', 'uang', 'ueng', 'üe', 'üan', 'ün', 'ê']);

/** Strip the tone from one written syllable. Returns { base, tone } with tone 1-5 (5 = neutral). */
export function stripTone(syl) {
  let s = syl.toLowerCase().normalize('NFC').replace(/v/g, 'ü').replace(/u:/g, 'ü');
  let tone = 5;
  const num = s.match(/^(.*?)([0-5])$/);
  if (num) { s = num[1]; tone = num[2] === '0' ? 5 : Number(num[2]); }
  let base = '';
  for (const ch of s) {
    if (UNMARK[ch]) { base += UNMARK[ch][0]; tone = UNMARK[ch][1]; } else base += ch;
  }
  return { base, tone };
}

/** Put a tone mark on a toneless syllable. */
export function markTone(base, tone) {
  if (tone < 1 || tone > 4) return base;
  let idx = -1;
  if (base.includes('a')) idx = base.indexOf('a');
  else if (base.includes('e')) idx = base.indexOf('e');
  else if (base.includes('ou')) idx = base.indexOf('o');
  else for (let i = base.length - 1; i >= 0; i--) if (MARKS[base[i]]) { idx = i; break; }
  if (idx < 0) return base;
  return base.slice(0, idx) + MARKS[base[idx]][tone - 1] + base.slice(idx + 1);
}

/** Parse one syllable. Returns null when it is not a valid pinyin syllable. */
export function parseSyllable(syl) {
  const { base, tone } = stripTone(syl);
  if (!base || /[^a-zü]/.test(base)) return null;
  let initial = '';
  let final = base;
  if (YW[base]) {
    final = YW[base];
  } else {
    const ini = INITIALS.find((i) => base.startsWith(i));
    if (ini) { initial = ini; final = base.slice(ini.length); }
    if ('jqx'.includes(initial) && initial && final.startsWith('u')) final = 'ü' + final.slice(1);
    if (final === 'ue') final = 'üe';
  }
  if (!FINALS.has(final)) return null;
  // zi ci si / zhi chi shi ri: the vowel is a buzz, not "ee".
  let finalKey = final;
  if (final === 'i' && ['z', 'c', 's'].includes(initial)) finalKey = 'i(z)';
  if (final === 'i' && ['zh', 'ch', 'sh', 'r'].includes(initial)) finalKey = 'i(zh)';
  return { written: markTone(base, tone), base, initial, final: finalKey, tone, said: tone };
}

/** Split free text into written syllables. Spaces and apostrophes always split. */
export function splitSyllables(text) {
  const out = [];
  const chunks = text.toLowerCase().normalize('NFC').replace(/v/g, 'ü').split(/[^a-zü\u00e0-\u01dc0-5]+/).filter(Boolean);
  const V = 'aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ';
  const re = new RegExp(`(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?[${V}]+(?:ng(?![${V}])|n(?![${V}])|r(?![${V}]))?[0-5]?`, 'g');
  for (const c of chunks) {
    const m = c.match(re);
    if (m && m.join('') === c) out.push(...m); else out.push(c);
  }
  return out;
}

/**
 * Parse a phrase into syllables and apply tone sandhi to `said`:
 * a third tone before another third tone is said as a second tone.
 * (不 and 一 changes are already written into the pinyin in the drills.)
 */
export function parsePhrase(text) {
  const syls = splitSyllables(text).map((s) => parseSyllable(s) || { written: s, base: s, initial: '', final: '', tone: 0, said: 0, bad: true });
  for (let i = 0; i < syls.length - 1; i++) {
    if (syls[i].tone === 3 && syls[i + 1].tone === 3) syls[i].said = 2;
  }
  syls.forEach((s, i) => { s.last = i === syls.length - 1; });
  return syls;
}

/** Tags used for weak-point tracking. */
export function tagsFor(syls, kind) {
  const tags = new Set();
  const ok = syls.filter((s) => !s.bad);
  if (kind === 'tone' || kind === 'all') {
    ok.forEach((s) => tags.add(`t:${s.said}`));
    for (let i = 0; i < ok.length - 1; i++) tags.add(`tp:${ok[i].said}-${ok[i + 1].said}`);
  }
  if (kind === 'initial' || kind === 'all') ok.forEach((s) => s.initial && tags.add(`i:${s.initial}`));
  if (kind === 'final' || kind === 'all') ok.forEach((s) => tags.add(`f:${s.final}`));
  return [...tags];
}

export const hasHan = (s) => /[\u3400-\u9fff]/.test(s);
export const hanChars = (s) => [...s].filter((c) => /[\u3400-\u9fff]/.test(c));
