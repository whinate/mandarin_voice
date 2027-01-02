// How each sound is made, the usual slip for English speakers, and the fix.
// `how` is shown before speaking, `fix` after a miss. Taiwan notes are marked tw.

export const TONE_NAMES = { 1: 'Tone 1 · high level', 2: 'Tone 2 · rising', 3: 'Tone 3 · low', 4: 'Tone 4 · falling', 5: 'Neutral · light' };

export const TONES = {
  1: {
    how: 'Start high and hold it flat, like singing one steady note near the top of your range.',
    fix: 'If it sags or wobbles, start higher than feels natural and keep it level to the very end. Do not let it drop as you run out of breath.',
  },
  2: {
    how: 'Start in the middle and climb straight up, like the surprised English "What?".',
    fix: 'Begin lower than you think and start climbing right away. A late or tiny rise sounds like tone 3 or tone 1.',
  },
  3: {
    how: 'Stay low. Drop to the bottom of your voice and stay there, a little creaky is fine. Think "low tone", not "dipping tone".',
    fix: 'Most misses come from rising too much, which turns it into tone 2. Before another syllable there is no rise at all: just go low. Only a word said alone gets a small lift at the end.',
    tw: 'In Taiwan the third tone is almost always just low, even at the end of a phrase.',
  },
  4: {
    how: 'Start at the very top and drop fast, like a firm English "No!".',
    fix: 'Start higher and fall all the way down, quickly. English speakers tend to start too low, so it sounds flat or like tone 3.',
  },
  5: {
    how: 'Short and light, with no shape of its own. It borrows its pitch from the syllable before it.',
    fix: 'Make it shorter and softer. If it sounds as long as the syllable before it, it will be heard as a full tone.',
    tw: 'Taiwan uses the neutral tone less than mainland Mandarin. Many second syllables keep their full tone.',
  },
};

export const PAIRS = {
  '3-3': 'Two third tones in a row: say the first one as a rising tone 2, then go low on the second. nǐ hǎo is said ní hǎo.',
  '3-1': 'Low, then jump up high and hold. Do not let the low tone rise on its way there.',
  '3-2': 'Low, then rise. Keep the first syllable flat and low so the two do not both sound rising.',
  '3-4': 'Low, then start again from the top and fall. The jump up between the two is what makes it clear.',
  '2-3': 'Rise, then drop straight to low and stay there.',
  '2-2': 'Two rises. Reset to the middle before the second one or it turns into one long climb.',
  '2-1': 'Rise to the top, then stay up there flat.',
  '2-4': 'Rise, then fall from where the rise ended.',
  '1-1': 'Both high and flat, at the same height. The second one must not sag.',
  '1-2': 'High flat, then reset to the middle and rise.',
  '1-3': 'High flat, then drop straight to the bottom.',
  '1-4': 'High flat, then fall from that same height.',
  '4-1': 'Fall, then jump back up high and hold.',
  '4-2': 'Fall, then rise from the bottom.',
  '4-3': 'Fall, then stay low. The second syllable does not come back up.',
  '4-4': 'Two falls. The first is a shorter fall, then reset to the top for the second.',
};

// Groups of initials that share one piece of advice.
export const INITIALS = [
  { keys: ['zh', 'ch', 'sh'],
    how: 'Curl the tongue tip up and back a little, so it points at the ridge behind your top teeth. Lips relaxed, not pushed out like English "sh".',
    fix: 'If it comes out as z, c, s, the tongue tip is too far forward and flat. Pull the tip up and back.',
    tw: 'Taiwan speakers curl less than Beijing speakers, and in casual speech zh ch sh drift toward z c s. A light curl is the right target.' },
  { keys: ['r'],
    how: 'Same tongue position as sh, but with voice, like the "s" in "measure" made with the tongue tip curled up. Lips stay relaxed.',
    fix: 'Do not round your lips as for English "r", and do not let the tip tap as for "l". Hold sh, then switch your voice on.',
    tw: 'In Taiwan this sound is soft, often close to a "z" with the tongue tip raised.' },
  { keys: ['z', 'c', 's'],
    how: 'Tongue tip flat, right behind the bottom or top front teeth. z is like "ds" in "kids", c is like "ts" in "cats" with a puff of air.',
    fix: 'Keep the tongue tip forward and flat. If it curls back it turns into zh, ch, sh.' },
  { keys: ['j', 'q', 'x'],
    how: 'Tongue tip down behind the bottom teeth, the flat middle of the tongue up against the roof of the mouth, lips spread as in a smile.',
    fix: 'These are not English "j", "ch", "sh". Keep the tip of the tongue down and smile. If your lips round or the tip lifts, you get zh, ch, sh.' },
  { keys: ['p', 't', 'k', 'q', 'ch', 'c'],
    how: 'Release with a strong puff of air. A sheet of paper held in front of your mouth should jump.',
    fix: 'More air. Without the puff it is heard as its partner: p as b, t as d, k as g, q as j, ch as zh, c as z.' },
  { keys: ['b', 'd', 'g', 'j', 'zh', 'z'],
    how: 'No puff of air and no voicing: closer to the "p" in "spy" than the "b" in "buy".',
    fix: 'Hold back the air. If paper in front of your mouth moves, it is heard as p, t, k, q, ch or c.' },
  { keys: ['h'],
    how: 'Rougher than English "h": made at the back of the mouth, with a light scrape like a soft "ch" in "Bach".',
    fix: 'Add a little friction at the back of the mouth, and keep the lips off the teeth so it does not turn into f.' },
  { keys: ['n', 'l'],
    how: 'n sends the air through the nose with the tongue sealed against the ridge. l lets the air out around the sides of the tongue.',
    fix: 'Pinch your nose: n should stop, l should carry on. Practise the pair until they feel different.' },
  { keys: ['f'],
    how: 'Top teeth on the bottom lip, as in English.',
    fix: 'Keep the teeth touching the lip. Without that contact it turns into h.' },
];

export const FINALS = [
  { keys: ['ü', 'üe', 'üan', 'ün'],
    how: 'Say "ee", then round your lips into a tight whistle shape without moving your tongue. After j, q, x and y this sound is written u.',
    fix: 'If it sounds like "oo", your tongue slid back. Keep the tongue in the "ee" position and move only the lips.' },
  { keys: ['u', 'uo', 'ua', 'uai', 'uan', 'uang'],
    how: 'Lips tightly rounded and the tongue pulled back, like a deep "oo".',
    fix: 'Round the lips more and keep the tongue back. If the tongue comes forward it turns into ü.' },
  { keys: ['an', 'en', 'in', 'ian', 'un', 'uan'],
    how: 'End with the tongue tip touching the ridge behind the top teeth, and keep the vowel bright and forward.',
    fix: 'Finish with the tongue tip up and touching. If the back of the tongue rises instead, it is heard as -ng.',
    tw: 'Many Taiwan speakers let in and ing, or en and eng, sound alike in casual speech. Keeping them apart is still the clearest target.' },
  { keys: ['ang', 'eng', 'ing', 'ong', 'iang', 'iong', 'uang', 'ueng'],
    how: 'End with the back of the tongue raised, as in "sing", tongue tip down. The vowel before it sits further back in the mouth.',
    fix: 'Keep the tongue tip down and let the sound ring in the back of the mouth. Do not add a hard "g" at the end.' },
  { keys: ['e'],
    how: 'Not English "e". Say "uh" with the back of the tongue raised and the lips spread, unrounded.',
    fix: 'Spread the lips and pull the tongue back. If the lips round it turns into o, and if the tongue is forward it turns into "eh".' },
  { keys: ['er'],
    how: 'Start on "uh" and curl the tongue tip back.',
    fix: 'Curl the tongue tip, not the lips.',
    tw: 'Taiwan speakers curl only lightly here, and rarely add -r to the ends of other words.' },
  { keys: ['i(z)'],
    how: 'After z, c, s the letter i is not "ee". Hold the consonant and keep buzzing, with the tongue staying where it was.',
    fix: 'Do not move to "ee". Say "zzz" and simply add voice.' },
  { keys: ['i(zh)'],
    how: 'After zh, ch, sh, r the letter i is not "ee". Keep the tongue curled where the consonant left it and hum.',
    fix: 'Do not move to "ee" or "er". Freeze the tongue in the consonant position and voice it.' },
  { keys: ['iu'],
    how: 'iu is short for i-o-u: it sounds like "yo" in "yo-yo", ending on "oo".',
    fix: 'Let the "o" be heard in the middle: li-o-u, not "lew".' },
  { keys: ['ui'],
    how: 'ui is short for u-e-i: it sounds like "way".',
    fix: 'Let the "e" be heard in the middle: du-e-i, not "dwee".' },
  { keys: ['un'],
    how: 'un is short for u-e-n: it sounds like "wun" with a quick "uh" in the middle.',
    fix: 'Do not say "oon". Slip a short "uh" in before the n.' },
  { keys: ['ian', 'üan'],
    how: 'The a in ian and üan sounds like the "e" in "yen", not the "a" in "father".',
    fix: 'Say "yen". If it sounds like "yahn", raise the vowel.' },
  { keys: ['uo', 'o'],
    how: 'uo starts with rounded "oo" and opens to "aw". After b, p, m, f it is written o but still has that short glide.',
    fix: 'Start with the lips tightly rounded, then open. Do not say English "oh".' },
  { keys: ['ou'],
    how: 'Like "oh" in "go", starting open and closing to "oo".',
    fix: 'Begin with the mouth open and close it. If you begin rounded it turns into uo.' },
];

/** Advice for an error code from the scorer. Unknown codes fall back to expected and heard. */
export const ERRORS = {
  retroflex_as_dental: 'The tongue tip was flat and forward. Curl it up and back a little.',
  dental_as_retroflex: 'The tongue curled back. Keep the tip flat, right behind the teeth.',
  unaspirated: 'Not enough air. Release with a clear puff.',
  overaspirated: 'Too much air. Release cleanly with no puff.',
  palatal_as_retroflex: 'The tongue tip lifted or the lips rounded. Tip down behind the bottom teeth, and smile.',
  retroflex_as_palatal: 'The tongue was too flat and forward. Curl the tip up and relax the smile.',
  n_as_l: 'Air escaped around the tongue. Seal the tongue against the ridge and send the sound through the nose.',
  l_as_n: 'The sound went through the nose. Let the air out around the sides of the tongue.',
  r_as_l: 'The tongue tip tapped. Hold it curled near the ridge without touching, as for sh, and add voice.',
  r_as_english_r: 'The lips rounded as for English "r". Relax the lips and make it from the sh position.',
  h_as_f: 'The teeth touched the lip. Keep the lips open and make the friction at the back of the mouth.',
  f_as_h: 'The teeth did not touch the lip. Rest the top teeth on the bottom lip.',
  initial_missing: 'The first consonant was not heard. Make it more firmly.',
  n_as_ng: 'It ended at the back of the mouth. Finish with the tongue tip up behind the top teeth.',
  ng_as_n: 'It ended at the front. Keep the tongue tip down and raise the back of the tongue, as in "sing".',
  u_umlaut_as_u: 'The tongue slid back to "oo". Hold the "ee" tongue position and round only the lips.',
  u_as_u_umlaut: 'The tongue came forward. Pull it back for a deep "oo".',
  e_as_english_e: 'It sounded like "eh". Pull the tongue back and spread the lips for an "uh" sound.',
  rounding_missing: 'The lips were not rounded enough. Round them tightly.',
  medial_missing: 'The glide before the main vowel was skipped. Start with the i, u or ü clearly.',
  medial_added: 'An extra glide crept in before the vowel. Go straight to the main vowel.',
  diphthong_flat: 'The vowel did not move. Glide from the first vowel to the second.',
  erhua_missing: 'The -r ending was not heard. Curl the tongue tip at the end.',
  tone1_not_level: 'It wobbled. Hold one steady high note.',
  tone1_too_low: 'Flat, but not high enough. Start near the top of your voice.',
  tone2_rise_too_small: 'The rise was too small. Start lower and climb further.',
  tone2_rise_too_late: 'The rise came late, so it sounded like tone 3. Start climbing right away.',
  tone3_not_low_enough: 'Not low enough. Drop to the bottom of your voice and stay there.',
  tone4_fall_too_small: 'The fall was too small. Drop all the way down, fast.',
  tone4_start_too_low: 'It started too low. Begin at the very top, then fall.',
  neutral_too_long: 'Too long and heavy. Make it short and light.',
};

const TONE_SOUND = { 1: 'high and flat', 2: 'rising', 3: 'low', 4: 'falling', 5: 'short and light' };

/** Advice when tone `expected` was heard as tone `heard`. */
export function toneErrorAdvice(expected, heard) {
  const t = TONES[expected];
  if (!t) return '';
  return `It came out ${TONE_SOUND[heard] || 'different'}. ${t.how}`;
}

export const WARNINGS = {
  too_quiet: 'The recording was very quiet. Hold the phone closer and try again.',
  clipped: 'The recording was too loud and distorted. Move the phone back a little.',
  too_short: 'The recording was too short to hear anything. Try again.',
  extra_syllables: 'More syllables were heard than the card has, so this take was not graded. Try another take.',
  missing_syllables: 'Fewer syllables were heard than the card has, so this take was not graded. Try another take.',
  could_not_align: 'The recording could not be matched to the words on the card. Try again, a little slower.',
};

export const initialTip = (ini) => INITIALS.filter((g) => g.keys.includes(ini));
export const finalTip = (fin) => FINALS.filter((g) => g.keys.includes(fin));
