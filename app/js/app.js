import { UNITS } from './curriculum.js';
import { parsePhrase, tagsFor, hasHan, hanChars } from './pinyin.js';
import { MicSource, takeFromBlob, checkTake, pitchTrack } from './audio.js';
import { loadScorer, scorerState, scorerLoadMs, score, verdict } from './scorer.js';
import { TONES, TONE_NAMES, PAIRS, ERRORS, WARNINGS, initialTip, finalTip, toneErrorAdvice } from './coaching.js';
import { store } from './store.js';

export const APP_VERSION = '0.2.0';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Content ----------

function makeItem(raw, drill) {
  const [hz, py, en] = raw.split('|');
  return { id: `${drill.id}:${py}`, hz, py, en, syls: parsePhrase(py), kind: drill.kind, focus: drill.focus, note: drill.note, drill: drill.title };
}
for (const u of UNITS) for (const d of u.drills) d.items = d.raw.map((r) => makeItem(r, d));
const ALL_ITEMS = UNITS.flatMap((u) => u.drills.flatMap((d) => d.items));

/** The tags an item's result counts toward, limited to what the drill is about. */
function focusTags(item) {
  if (item.kind === 'all' || item.kind === 'own') return [];
  let tags = tagsFor(item.syls, item.kind);
  if (item.focus) tags = tags.filter((t) => item.focus.includes(t.slice(2)));
  return tags;
}

const drillDone = (d) => d.items.filter((i) => store.item(i.id).last === 'ok').length;

// ---------- Small pieces ----------

function toneGlyph(tone, last) {
  const shapes = {
    1: '<path d="M4 5H28"/>',
    2: '<path d="M4 18L28 5"/>',
    3: last ? '<path d="M4 20L15 27L28 17"/>' : '<path d="M4 20L28 27"/>',
    4: '<path d="M4 5L28 27"/>',
    5: '<circle cx="16" cy="18" r="2.5" fill="currentColor" stroke="none"/>',
  };
  return `<svg class="glyph" viewBox="0 0 32 32" aria-hidden="true"><path class="rail" d="M2 4V28"/>${shapes[tone] || ''}</svg>`;
}

function sylCells(item, showHanzi) {
  const han = hanChars(item.hz || '');
  return `<div class="syls">${item.syls.map((s, i) => `
    <div class="syl t${s.said}">
      ${toneGlyph(s.said, s.last)}
      <span class="py">${esc(s.written)}</span>
      ${showHanzi && han[i] ? `<span class="hz">${esc(han[i])}</span>` : ''}
      ${s.said !== s.tone && s.tone ? `<span class="sandhi">said as tone ${s.said}</span>` : ''}
    </div>`).join('')}</div>`;
}

/** What to aim for, chosen by what the drill is about. */
function howTips(item) {
  const tips = [];
  const ok = item.syls.filter((s) => !s.bad);
  const toneTips = () => {
    if (ok.length === 2) {
      const pair = PAIRS[`${ok[0].tone}-${ok[1].tone}`];
      if (pair) { tips.push({ label: `Tone ${ok[0].tone} then tone ${ok[1].tone}`, how: pair, fix: pair }); return; }
    }
    const seen = new Set();
    for (const s of ok) {
      if (seen.has(s.said) || seen.size >= 2) continue;
      seen.add(s.said);
      const t = TONES[s.said];
      tips.push({ label: TONE_NAMES[s.said], how: t.how, fix: t.fix, tw: t.tw });
    }
  };
  const partTips = (lookup, key, name) => {
    const seen = new Set();
    for (const s of ok) {
      const v = s[key];
      if (!v || (item.focus && !item.focus.includes(v))) continue;
      for (const g of lookup(v)) {
        if (seen.has(g) || seen.size >= 2) continue;
        seen.add(g);
        tips.push({ label: `${name} ${g.keys.filter((k) => ok.some((x) => x[key] === k)).map(showFinal).join(', ')}`, how: g.how, fix: g.fix, tw: g.tw });
      }
    }
  };
  if (item.kind === 'initial') partTips(initialTip, 'initial', 'The sound');
  else if (item.kind === 'final') partTips(finalTip, 'final', 'The sound');
  if (item.kind === 'tone' || !tips.length) toneTips();
  return tips.slice(0, 2);
}

/** After a miss: the drill's tips, plus each tone's own fix when the tip shown was for a pair. */
function fixTips(item, tips) {
  if (item.kind !== 'tone' || item.syls.length !== 2) return tips;
  const seen = new Set();
  const extra = item.syls.filter((s) => !s.bad && !seen.has(s.said) && seen.add(s.said))
    .map((s) => ({ label: TONE_NAMES[s.said], fix: TONES[s.said].fix }));
  return [...tips.filter((t) => !extra.some((e) => e.label === t.label)), ...extra];
}

const showFinal = (f) => (f === 'i(z)' || f === 'i(zh)' ? 'i' : f);

function tagLabel(tag) {
  const [k, v] = [tag.slice(0, tag.indexOf(':')), tag.slice(tag.indexOf(':') + 1)];
  if (k === 't') return TONE_NAMES[v];
  if (k === 'tp') return `Tone ${v.replace('-', ' then tone ')}`.replace('tone 5', 'neutral');
  if (k === 'i') return `${v}-`;
  if (v === 'i(z)') return 'i after z, c, s';
  if (v === 'i(zh)') return 'i after zh, ch, sh, r';
  return `-${v}`;
}

// ---------- Voice playback (device voice) ----------

const canSpeak = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
function speak(text) {
  if (!canSpeak) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => /zh[-_]TW/i.test(x.lang)) || voices.find((x) => /^zh/i.test(x.lang));
    if (v) u.voice = v;
    u.lang = 'zh-TW';
    u.rate = 0.75;
    speechSynthesis.speak(u);
  } catch (e) { /* no voice here */ }
}

// ---------- Screens ----------

const main = $('#main');
let session = null;
let mic = null;
let meterRaf = 0;

function route() {
  const name = (location.hash || '#drills').slice(1);
  return ['drills', 'own', 'weak'].includes(name) ? name : 'drills';
}

function render() {
  document.body.classList.toggle('in-session', !!session);
  if (session) return renderSession();
  const r = route();
  document.querySelectorAll('nav a').forEach((a) => a.setAttribute('aria-current', a.getAttribute('href') === `#${r}` ? 'page' : 'false'));
  if (r === 'drills') renderDrills();
  else if (r === 'own') renderOwn();
  else renderWeak();
  window.scrollTo(0, 0);
}

function renderDrills() {
  const next = UNITS.flatMap((u) => u.drills).find((d) => drillDone(d) < d.items.length);
  main.innerHTML = `
    <header class="top">
      <h1>Mandarin pronunciation</h1>
      <p class="sub">Taiwan Mandarin · say it, hear it back, fix it</p>
    </header>
    ${next ? `<button class="continue" data-drill="${next.id}">
      <span class="eyebrow">${drillDone(next) ? 'Carry on' : 'Start here'}</span>
      <span class="ctitle">${esc(next.title)}</span>
      <span class="cmeta">${drillDone(next)} of ${next.items.length} matched</span>
    </button>` : ''}
    ${UNITS.map((u, ui) => `
      <section class="unit">
        <h2><span class="num">${ui + 1}</span>${esc(u.title)}</h2>
        <p class="blurb">${esc(u.blurb)}</p>
        <ul class="drills">
          ${u.drills.map((d) => {
            const done = drillDone(d); const pct = Math.round((done / d.items.length) * 100);
            return `<li><button class="drill" data-drill="${d.id}">
              <span class="dtitle">${esc(d.title)}</span>
              <span class="dmeta">${done}/${d.items.length}</span>
              <span class="bar"><i style="width:${pct}%"></i></span>
            </button></li>`;
          }).join('')}
        </ul>
      </section>`).join('')}
    <footer class="foot">
      <label class="check"><input type="checkbox" id="show-hanzi" ${store.settings.hanzi ? 'checked' : ''}> Show characters under the pinyin</label>
      <p>${gradingStatus()}</p>
      <p>Version ${APP_VERSION}</p>
    </footer>`;
}

function gradingStatus() {
  const st = scorerState();
  if (st === 'ready') return 'Automatic grading is on (early version).';
  if (st === 'loading') return 'Getting the grading model, about 31 MB the first time…';
  return 'Automatic grading is not available here. You rate each take yourself.';
}

function renderWeak() {
  const tags = store.allTags();
  const groups = [
    ['Tones', 't:'], ['Tone pairs', 'tp:'], ['Consonants', 'i:'], ['Vowels and endings', 'f:'],
  ];
  const rows = (prefix) => Object.entries(tags).filter(([t]) => t.startsWith(prefix))
    .map(([t, s]) => ({ t, n: s.ok + s.miss, acc: s.ok / (s.ok + s.miss) }))
    .sort((a, b) => a.acc - b.acc || b.n - a.n);
  const any = Object.keys(tags).length > 0;
  main.innerHTML = `
    <header class="top">
      <h1>Weak points</h1>
      <p class="sub">Sounds you have missed most, weakest first</p>
    </header>
    <p class="notice">${scorerState() === 'ready'
      ? 'These numbers come from the automatic grading, which is an early version and sometimes wrong, and from your own answers where a take could not be graded.'
      : 'These numbers come from your own "Matched it" and "Not yet" answers while automatic grading is not available.'}</p>
    ${any ? `<button class="primary wide" id="practise-weak">Practise my weakest sounds</button>` : `
      <div class="empty"><p>Nothing here yet. Work through a drill and every tone, consonant and vowel you practise will show up here with how often you matched it.</p>
      <a class="primary" href="#drills">Go to drills</a></div>`}
    ${groups.map(([name, prefix]) => {
      const r = rows(prefix);
      if (!r.length) return '';
      return `<section class="unit"><h2>${name}</h2><ul class="stats">
        ${r.map((x) => `<li class="${x.acc < 0.6 ? 'low' : x.acc < 0.85 ? 'mid' : 'high'}">
          <span class="slabel">${esc(tagLabel(x.t))}</span>
          <span class="bar"><i style="width:${Math.round(x.acc * 100)}%"></i></span>
          <span class="snum">${Math.round(x.acc * 100)}% <small>of ${x.n}</small></span>
        </li>`).join('')}
      </ul></section>`;
    }).join('')}
    ${any ? '<footer class="foot"><button class="link" id="reset">Clear my progress</button></footer>' : ''}`;
}

function weakestItems() {
  const worst = Object.entries(store.allTags())
    .map(([t, s]) => ({ t, acc: s.ok / (s.ok + s.miss), n: s.ok + s.miss }))
    .filter((x) => x.acc < 1).sort((a, b) => a.acc - b.acc || b.n - a.n).slice(0, 4).map((x) => x.t);
  if (!worst.length) return [];
  const pool = ALL_ITEMS.filter((i) => focusTags(i).some((t) => worst.includes(t)));
  const seen = new Set();
  return pool.sort(() => Math.random() - 0.5).filter((i) => !seen.has(i.py) && seen.add(i.py)).slice(0, 10);
}

function renderOwn() {
  const d = store.draft;
  main.innerHTML = `
    <header class="top">
      <h1>Your own words</h1>
      <p class="sub">Type anything you want to say, then practise it like a drill</p>
    </header>
    <form class="own" id="own-form">
      <label for="own-hz">Characters <small>optional</small></label>
      <input id="own-hz" type="text" lang="zh-Hant" autocomplete="off" placeholder="我想喝珍珠奶茶" value="${esc(d.hz)}">
      <label for="own-py">Pinyin <small>tone marks or numbers, like ni3 hao3</small></label>
      <textarea id="own-py" rows="2" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="wǒ xiǎng hē zhēn zhū nǎi chá">${esc(d.py)}</textarea>
      <p class="hint" id="own-hint"></p>
      <label for="own-en">English meaning <small>optional</small></label>
      <input id="own-en" type="text" autocomplete="off" placeholder="I would like a bubble tea" value="${esc(d.en)}">
      <div id="own-preview"></div>
      <button class="primary wide" type="submit">Practise this</button>
    </form>
    ${store.own.length ? `<section class="unit"><h2>Saved</h2><ul class="drills">
      ${store.own.map((o, i) => `<li class="saved"><button class="drill" data-own="${i}">
        <span class="dtitle">${esc(o.py)}</span><span class="dmeta">${esc(o.en || o.hz || '')}</span></button>
        <button class="del" data-del="${i}" aria-label="Remove ${esc(o.py)}">×</button></li>`).join('')}
    </ul></section>` : ''}`;
  previewOwn();
}

let fillTimer = 0;
let autoFilled = '';
async function fillPinyin() {
  const hz = $('#own-hz').value.trim();
  const pyEl = $('#own-py');
  if (!hasHan(hz) || (pyEl.value.trim() && pyEl.value !== autoFilled)) return;
  try {
    if (!window.pinyinPro) {
      await new Promise((res, rej) => {
        const s = document.createElement('script'); s.src = 'vendor/pinyin-pro.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s);
      });
      // Standard Taiwan readings for common words the library reads the mainland way.
      window.pinyinPro.customPinyin({ 垃圾: 'lè sè', 星期: 'xīng qí', 企業: 'qì yè', 研究: 'yán jiù', 危險: 'wéi xiǎn', 法國: 'fà guó', 微笑: 'wéi xiào', 俄國: 'è guó', 液體: 'yì tǐ', 品質: 'pǐn zhí', 擁抱: 'yǒng bào', 銀行: 'yín háng' });
    }
    autoFilled = window.pinyinPro.pinyin(hz, { type: 'array', toneType: 'symbol', nonZh: 'removed' }).join(' ');
    pyEl.value = autoFilled;
    $('#own-hint').textContent = 'Pinyin filled in from the characters. Check it before you practise: a few readings differ in Taiwan, and you can edit it.';
    saveDraft(); previewOwn();
  } catch (e) {
    $('#own-hint').textContent = 'Could not look up the pinyin. Type it in yourself.';
  }
}

function saveDraft() {
  store.setDraft({ hz: $('#own-hz').value, py: $('#own-py').value, en: $('#own-en').value });
}

function ownItem(o) {
  const syls = parsePhrase(o.py);
  return { id: `own:${o.py}`, hz: o.hz || '', py: syls.map((s) => s.written).join(' '), en: o.en || '', syls, kind: 'own', note: '', drill: 'Your own words' };
}

function previewOwn() {
  const py = $('#own-py').value.trim();
  const box = $('#own-preview');
  if (!py) { box.innerHTML = ''; return; }
  const item = ownItem({ py, hz: $('#own-hz').value });
  const bad = item.syls.filter((s) => s.bad);
  box.innerHTML = sylCells(item, true) + (bad.length ? `<p class="hint warn">Not recognised as pinyin: ${bad.map((s) => esc(s.written)).join(', ')}. Put a space between syllables and add a tone to each.</p>` : '');
}

// ---------- Session ----------

function startSession(title, items, note) {
  if (!items.length) return;
  session = { title, note, queue: items.slice(), total: items.length, cleared: 0, retried: new Set(), phase: 'prompt', take: null, result: null, rated: null, error: '' };
  render();
}

function endSession() {
  stopMic();
  if (session && session.take) URL.revokeObjectURL(session.take.url);
  session = null;
  render();
}

function stopMic() {
  cancelAnimationFrame(meterRaf);
  if (mic) { mic.release(); mic = null; }
}

function renderSession() {
  const s = session;
  if (!s.queue.length) return renderSummary();
  const item = s.queue[0];
  const tips = howTips(item);
  const auto = scorerState() === 'ready';
  main.innerHTML = `
    <header class="sbar">
      <button class="icon" id="quit" aria-label="Leave this drill">←</button>
      <div class="stitle">${esc(s.title)}</div>
      <div class="scount">${s.cleared + 1} / ${s.total}</div>
    </header>
    <div class="progress"><i style="width:${(s.cleared / s.total) * 100}%"></i></div>
    <article class="card">
      ${item.en ? `<p class="en">${esc(item.en)}</p>` : ''}
      ${sylCells(item, store.settings.hanzi)}
      ${item.note ? `<p class="note">${esc(item.note)}</p>` : ''}
    </article>
    ${s.phase === 'feedback' ? feedbackHtml(item, tips, auto) : `
      <section class="tips">
        ${tips.map((t) => `<div class="tip"><h3>${esc(t.label)}</h3><p>${esc(t.how)}</p>${t.tw ? `<p class="tw"><b>Taiwan</b> ${esc(t.tw)}</p>` : ''}</div>`).join('')}
      </section>
      ${s.error ? `<p class="notice err">${esc(s.error)}</p>` : ''}
      <div class="actions rec-row">
        <button class="rec ${s.phase === 'recording' ? 'live' : ''}" id="rec" ${s.phase === 'working' ? 'disabled' : ''}>
          <span class="dot"></span>${s.phase === 'recording' ? 'Stop' : s.phase === 'working' ? esc(s.workLabel || 'Listening back…') : 'Record'}
        </button>
        ${canSpeak && item.hz ? `<button class="ghost" id="hear">Hear it<small>device voice</small></button>` : ''}
        <label class="ghost file">Use a file<small>audio recording</small><input type="file" id="file" accept="audio/*" hidden></label>
      </div>`}`;
  if (s.phase === 'feedback') drawPitch();
  if (s.phase === 'recording') tickMeter();
}

function feedbackHtml(item, tips, auto) {
  const s = session;
  const warn = s.take.warnings.map((w) => `<p class="notice err">${esc(WARNINGS[w] || w)}</p>`).join('');
  let body;
  if (auto && s.result) body = autoFeedback(item, s.result);
  else if (s.rated === null) {
    body = `
      <p class="notice">${auto
        ? 'This take could not be graded. Play it back, compare the pitch line with the tone shapes above, and judge it yourself, or record again.'
        : 'Automatic grading is not available here, so there is no verdict. Play your take, compare the pitch line with the tone shapes above, and judge it yourself.'}</p>
      <div class="rate">
        <button class="miss" id="rate-miss">Not yet</button>
        <button class="ok" id="rate-ok">Matched it</button>
      </div>`;
  } else {
    body = `
      <section class="tips fix">
        <h3 class="fixhead">What usually goes wrong, and the fix</h3>
        ${fixTips(item, tips).map((t) => `<div class="tip"><h3>${esc(t.label)}</h3><p>${esc(t.fix)}</p></div>`).join('')}
      </section>
      <div class="actions two">
        <button class="ghost" id="again">Try again</button>
        <button class="primary" id="next">Come back to it later</button>
      </div>`;
  }
  return `
    <section class="take">
      <audio controls src="${s.take.url}" id="player"></audio>
      <figure class="pitch">
        <canvas id="pitch" width="640" height="220"></canvas>
        <figcaption>The pitch of your voice in this take, measured on your phone. Up is higher.${s.result ? ' The labels show where each syllable was heard.' : ''}</figcaption>
      </figure>
      ${warn}
    </section>
    ${body}
    ${s.rated === null && !(auto && s.result) ? `<div class="actions one"><button class="ghost" id="again">Record again</button></div>` : ''}`;
}

/** One syllable's pitch as the scorer heard it (five points), over the faint target shape. */
function contour(tone, last, pitch) {
  const ideal = {
    1: 'M6 9H42', 2: 'M6 22L42 8', 3: last ? 'M6 27L22 34L42 26' : 'M6 27L42 34', 4: 'M6 8L42 34', 5: '',
  }[tone] || '';
  const y = (v) => Math.max(3, Math.min(37, 20 - v * 7));
  const heard = pitch ? `<polyline points="${pitch.map((v, i) => `${6 + i * 9},${y(v).toFixed(1)}`).join(' ')}"/>` : '';
  return `<svg class="contour" viewBox="0 0 48 40" aria-hidden="true"><path class="ideal" d="${ideal}"/>${heard}</svg>`;
}

const quote = (v) => `"${showFinal(v)}"`;

/** Heading and advice for one flagged, unsure or variant part. */
function partNote(syl, name, p, v) {
  const like = v === 'unsure' ? 'may have sounded like' : 'sounded like';
  if (v === 'variant') {
    const what = name === 'tone' ? `tone ${p.expected} ${like} tone ${p.heard}` : `${quote(p.expected)} ${like} ${quote(p.heard)}`;
    return { v, head: `${syl.written} · ${what}`.replace(/tone 5/g, 'a neutral tone'), text: 'That is normal in Taiwan Mandarin, so it counts as right.' };
  }
  if (name === 'tone') {
    return { v, head: `${syl.written} · tone ${p.expected} ${like} tone ${p.heard}`.replace(/tone 5/g, 'a neutral tone'), text: toneErrorAdvice(p.expected, p.heard) };
  }
  let head;
  if (!p.expected) head = `an extra ${quote(p.heard)} was heard at the start`;
  else if (!p.heard) head = `the ${name === 'initial' ? 'first sound' : 'vowel'} ${quote(p.expected)} was not heard`;
  else head = `${quote(p.expected)} ${like} ${quote(p.heard)}`;
  const group = (name === 'initial' ? initialTip(p.expected) : finalTip(p.expected))[0];
  return { v, head: `${syl.written} · ${head}`, text: ERRORS[p.error] || (group ? group.fix : '') };
}

/** Real results from the scorer (scoring interface v0.2). */
function autoFeedback(item, result) {
  const syls = item.syls.filter((x) => !x.bad);
  const notes = [];
  const cells = result.syllables.map((r, i) => {
    const syl = syls[i]; if (!syl) return '';
    const parts = [['initial', 'start', r.initial], ['final', 'vowel', r.final], ['tone', 'tone', r.tone]].map(([name, label, p]) => {
      if (name === 'initial' && !syl.initial && verdict(p) === 'ok') return '';
      const v = verdict(p);
      if (v === 'miss' || v === 'unsure' || v === 'variant') notes.push(partNote(syl, name, p, v));
      else if (name === 'tone' && v === 'ok' && p.shape && ERRORS[p.shape]) notes.push({ v: 'shape', head: `${syl.written} · right tone, but the shape could be clearer`, text: ERRORS[p.shape] });
      const mark = { ok: '✓', variant: '✓', miss: '✗', unsure: '?', none: '' }[v];
      return `<span class="part ${v}">${label} ${mark}</span>`;
    }).join('');
    return `<div class="syl t${syl.said}">${contour(syl.said, syl.last, r.tone && r.tone.pitch)}<span class="py">${esc(syl.written)}</span>${parts}</div>`;
  }).join('');
  const warns = (result.warnings || []).filter((w) => !session.take.warnings.includes(w)).map((w) => `<p class="notice err">${esc(WARNINGS[w] || w)}</p>`).join('');
  const clean = !notes.some((n) => n.v === 'miss');
  const order = { miss: 0, unsure: 1, shape: 2, variant: 3 };
  notes.sort((x, y) => order[x.v] - order[y.v]);
  return `
    <section class="verdict">
      <div class="syls small">${cells}</div>
      <p class="legend">Bold line: your pitch on each syllable. Faint line: the target shape.</p>
      ${warns}
      ${clean ? `<p class="allok">${notes.some((n) => n.v === 'unsure') ? 'Nothing clearly wrong.' : 'Every sound and tone matched.'}</p>` : ''}
      ${notes.length ? `<ul class="fixes">${notes.map((n) => `<li class="${n.v}"><b>${esc(n.head)}</b>${n.text ? `<span>${esc(n.text)}</span>` : ''}</li>`).join('')}</ul>` : ''}
      <p class="early"><b>Early grading.</b> It learned from native speakers, mostly with a mainland accent, and has not been tested on learners or Taiwan speakers yet. It will sometimes flag a sound you said correctly, so trust your ear and try again if a verdict looks off.</p>
    </section>
    <div class="actions two">
      <button class="ghost" id="again">Try again</button>
      <button class="primary" id="${clean ? 'next-ok' : 'next'}">${clean ? 'Next' : 'Come back to it later'}</button>
    </div>`;
}

function recordAuto(item, result) {
  const syls = item.syls.filter((x) => !x.bad);
  let clean = true;
  result.syllables.forEach((r, i) => {
    const syl = syls[i]; if (!syl) return;
    [['t', syl.said, r.tone], ['i', syl.initial, r.initial], ['f', syl.final, r.final]].forEach(([k, key, p]) => {
      const v = verdict(p);
      if (!key || v === 'none' || v === 'unsure') return;
      store.recordTags([`${k}:${key}`], v !== 'miss');
      if (v === 'miss') clean = false;
    });
    const nx = result.syllables[i + 1];
    if (nx && syls[i + 1]) store.recordTags([`tp:${syl.said}-${syls[i + 1].said}`], verdict(r.tone) !== 'miss' && verdict(nx.tone) !== 'miss');
  });
  store.recordItem(item.id, clean);
  if (!clean) session.retried.add(item.id);
}

function renderSummary() {
  const s = session;
  const first = s.total - s.retried.size;
  main.innerHTML = `
    <header class="sbar"><button class="icon" id="quit" aria-label="Back">←</button><div class="stitle">${esc(s.title)}</div><div class="scount"></div></header>
    <div class="progress"><i style="width:100%"></i></div>
    <article class="card done">
      <p class="en">Drill finished</p>
      <p class="big">${first} of ${s.total}</p>
      <p class="note">matched on the first go${s.retried.size ? `. ${s.retried.size} needed another try, and those count toward your weak points.` : '.'}</p>
    </article>
    <div class="actions two">
      <a class="ghost" href="#weak" id="to-weak">See weak points</a>
      <button class="primary" id="quit2">Back to drills</button>
    </div>`;
}

function tickMeter() {
  const btn = $('#rec');
  const loop = () => {
    if (!mic || !btn.isConnected) return;
    btn.style.setProperty('--level', mic.level().toFixed(2));
    meterRaf = requestAnimationFrame(loop);
  };
  loop();
}

async function toggleRecord() {
  const s = session;
  if (s.phase === 'recording') {
    s.phase = 'working'; render();
    cancelAnimationFrame(meterRaf);
    clearTimeout(s.limit);
    try {
      const take = await mic.stop();
      mic = null;
      await acceptTake(take);
    } catch (e) {
      mic = null; s.phase = 'prompt'; s.error = 'That recording could not be read. Try again.'; render();
    }
    return;
  }
  s.error = '';
  if (!MicSource.supported()) {
    s.error = 'This browser cannot record here. Use "Use a file" to pick or make a recording instead.'; render(); return;
  }
  try {
    mic = new MicSource();
    await mic.start();
    s.phase = 'recording'; render();
    s.limit = setTimeout(() => { if (session === s && s.phase === 'recording') toggleRecord(); }, 20000);
  } catch (e) {
    mic = null;
    s.error = e && e.name === 'NotFoundError'
      ? 'No microphone was found on this device.'
      : 'The microphone is not available here. If you are inside the Claude app, open this page in Chrome instead, or use "Use a file".';
    render();
  }
}

async function acceptTake(take) {
  const s = session;
  if (s.take) URL.revokeObjectURL(s.take.url);
  take.warnings = checkTake(take.pcm);
  take.f0 = pitchTrack(take.pcm);
  s.take = take; s.result = null; s.rated = null;
  const item = s.queue[0];
  if (scorerState() === 'loading') {
    s.workLabel = 'Getting the grading model (first time only)…'; render();
    await loadScorer();
  }
  if (scorerState() === 'ready' && !take.warnings.includes('too_short')) {
    s.workLabel = 'Grading…'; render();
    let result = await score({ pcm: take.pcm, syls: item.syls, hanzi: hanChars(item.hz), speakerPitchHz: store.settings.pitchHz || null });
    if (session !== s || s.take !== take) return; // the person moved on while it was grading
    const ungraded = result && ['could_not_align', 'extra_syllables', 'missing_syllables'].find((w) => (result.warnings || []).includes(w));
    if (ungraded) { take.warnings.push(ungraded); result = null; }
    if (result) {
      if (result.speaker_pitch_hz && result.syllables.length > 1) store.setSetting('pitchHz', result.speaker_pitch_hz);
      recordAuto(item, result);
    }
    s.result = result;
  }
  s.workLabel = '';
  s.phase = 'feedback';
  render();
}

function rate(ok) {
  const s = session; const item = s.queue[0];
  store.recordItem(item.id, ok);
  store.recordTags(focusTags(item), ok);
  if (ok) advance(true);
  else { s.retried.add(item.id); s.rated = false; render(); }
}

function advance(cleared) {
  const s = session;
  const item = s.queue.shift();
  if (cleared) s.cleared++;
  else s.queue.splice(Math.min(3, s.queue.length), 0, item); // comes back after a few others
  if (s.take) URL.revokeObjectURL(s.take.url);
  s.take = null; s.result = null; s.rated = null; s.phase = 'prompt'; s.error = '';
  render();
  window.scrollTo(0, 0);
}

function retry() {
  const s = session;
  s.phase = 'prompt'; s.rated = null; s.result = null; s.error = '';
  render();
}

function drawPitch() {
  const cv = $('#pitch'); if (!cv) return;
  const f0 = session.take.f0;
  const css = getComputedStyle(document.documentElement);
  const g = cv.getContext('2d');
  const W = cv.width; const H = cv.height; const padL = 8; const padB = 22;
  g.clearRect(0, 0, W, H);
  const voiced = f0.filter((v) => v > 0);
  g.font = '20px sans-serif'; g.fillStyle = css.getPropertyValue('--muted');
  if (voiced.length < 5) { g.fillText('No clear voice was picked up in this take.', 16, H / 2); return; }
  const sorted = voiced.slice().sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  const st = f0.map((v) => (v > 0 ? 12 * Math.log2(v / med) : null));
  const lo = Math.min(-5, 12 * Math.log2(sorted[0] / med) - 1);
  const hi = Math.max(5, 12 * Math.log2(sorted[sorted.length - 1] / med) + 1);
  const first = f0.findIndex((v) => v > 0); const lastI = f0.length - 1 - f0.slice().reverse().findIndex((v) => v > 0);
  const a = Math.max(0, first - 10); const b = Math.min(f0.length - 1, lastI + 10);
  const x = (i) => padL + ((i - a) / Math.max(1, b - a)) * (W - padL * 2);
  const y = (s) => (H - padB) - ((s - lo) / (hi - lo)) * (H - padB - 10);
  g.strokeStyle = css.getPropertyValue('--line'); g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) { const yy = 10 + (k / 4) * (H - padB - 10); g.beginPath(); g.moveTo(padL, yy); g.lineTo(W - padL, yy); g.stroke(); }
  if (!session.result) g.fillText(`${((b - a) / 100).toFixed(1)} s`, W - 70, H - 2);
  const res = session.result;
  if (res) {
    const syls = session.queue[0].syls.filter((q) => !q.bad);
    g.textAlign = 'center';
    res.syllables.forEach((r, i) => {
      if (r.start == null || r.end == null || !syls[i]) return;
      const x0 = x(r.start * 100); const x1 = x(r.end * 100);
      if (i % 2 === 0) { g.globalAlpha = 0.06; g.fillStyle = css.getPropertyValue('--ink'); g.fillRect(x0, 10, x1 - x0, H - padB - 10); g.globalAlpha = 1; }
      g.fillStyle = css.getPropertyValue('--muted');
      if (res.syllables.length <= 8) g.fillText(syls[i].written, (x0 + x1) / 2, H - 2);
    });
    g.textAlign = 'start';
  }
  g.strokeStyle = css.getPropertyValue('--accent'); g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
  let open = false;
  g.beginPath();
  for (let i = a; i <= b; i++) {
    if (st[i] === null) { open = false; continue; }
    if (!open) { g.moveTo(x(i), y(st[i])); open = true; } else g.lineTo(x(i), y(st[i]));
  }
  g.stroke();
}

// ---------- Events ----------

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, a, label');
  if (!t) return;
  if (t.dataset.drill) {
    const d = UNITS.flatMap((u) => u.drills).find((x) => x.id === t.dataset.drill);
    const todo = d.items.filter((i) => store.item(i.id).last !== 'ok');
    startSession(d.title, todo.length ? todo : d.items, d.note);
  } else if (t.dataset.own) {
    startSession('Your own words', [ownItem(store.own[Number(t.dataset.own)])]);
  } else if (t.dataset.del) {
    store.removeOwn(store.own[Number(t.dataset.del)].py); render();
  } else if (t.id === 'quit' || t.id === 'quit2') endSession();
  else if (t.id === 'to-weak') { session = null; setTimeout(render, 0); }
  else if (t.id === 'rec') toggleRecord();
  else if (t.id === 'hear') speak(session.queue[0].hz);
  else if (t.id === 'rate-ok') rate(true);
  else if (t.id === 'rate-miss') rate(false);
  else if (t.id === 'again') retry();
  else if (t.id === 'next') advance(false);
  else if (t.id === 'next-ok') advance(true);
  else if (t.id === 'practise-weak') {
    const items = weakestItems();
    if (items.length) startSession('Your weakest sounds', items);
  } else if (t.id === 'reset') {
    if (t.dataset.sure) { store.reset(); render(); } else { t.dataset.sure = '1'; t.textContent = 'Tap again to clear all progress'; }
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.id === 'show-hanzi') store.setSetting('hanzi', e.target.checked);
  if (e.target.id === 'file' && e.target.files[0] && session) {
    session.phase = 'working'; session.error = ''; render();
    try { await acceptTake(await takeFromBlob(e.target.files[0])); } catch (err) {
      session.phase = 'prompt'; session.error = 'That file could not be read as audio. Try a different recording.'; render();
    }
  }
});

document.addEventListener('input', (e) => {
  if (!['own-hz', 'own-py', 'own-en'].includes(e.target.id)) return;
  saveDraft();
  if (e.target.id === 'own-hz') { clearTimeout(fillTimer); fillTimer = setTimeout(fillPinyin, 500); }
  if (e.target.id !== 'own-en') previewOwn();
});

document.addEventListener('submit', (e) => {
  if (e.target.id !== 'own-form') return;
  e.preventDefault();
  const o = { hz: $('#own-hz').value.trim(), py: $('#own-py').value.trim(), en: $('#own-en').value.trim() };
  const item = ownItem(o);
  if (!o.py || item.syls.some((s) => s.bad)) {
    $('#own-hint').textContent = o.py ? 'Fix the pinyin marked below first.' : 'Type the pinyin for what you want to say.';
    $('#own-hint').classList.add('warn');
    return;
  }
  store.addOwn({ hz: o.hz, py: item.py, en: o.en });
  store.setDraft({ hz: '', py: '', en: '' });
  startSession('Your own words', [item]);
});

window.addEventListener('hashchange', () => { if (!session) render(); });

render();
loadScorer().then(() => { if (!session) render(); });

// Installed copy: fetch updates in the background. Not available inside a sandboxed frame.
try {
  if ('serviceWorker' in navigator && window.top === window && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
} catch (e) { /* fine without it */ }
