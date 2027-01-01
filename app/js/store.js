// Progress kept on this device. Storage can be missing or refuse writes, so every call is guarded.

const KEY = 'mandarin-practice.v1';
const blank = () => ({ items: {}, tags: {}, own: [], settings: { hanzi: true }, draft: { hz: '', py: '', en: '' } });

let data = blank();
try {
  const raw = localStorage.getItem(KEY);
  if (raw) data = { ...blank(), ...JSON.parse(raw) };
} catch (e) { /* start fresh */ }

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* keep in memory only */ }
}

export const store = {
  get settings() { return data.settings; },
  setSetting(k, v) { data.settings[k] = v; save(); },

  item(id) { return data.items[id] || { ok: 0, miss: 0, last: null }; },
  recordItem(id, ok) {
    const it = data.items[id] || (data.items[id] = { ok: 0, miss: 0, last: null });
    if (ok) it.ok++; else it.miss++;
    it.last = ok ? 'ok' : 'miss';
    save();
  },

  recordTags(tags, ok) {
    for (const t of tags) {
      const s = data.tags[t] || (data.tags[t] = { ok: 0, miss: 0 });
      if (ok) s.ok++; else s.miss++;
    }
    save();
  },
  tag(t) { return data.tags[t] || { ok: 0, miss: 0 }; },
  allTags() { return data.tags; },

  get own() { return data.own; },
  addOwn(p) {
    data.own = [p, ...data.own.filter((o) => o.py !== p.py)].slice(0, 50);
    save();
  },
  removeOwn(py) { data.own = data.own.filter((o) => o.py !== py); save(); },

  get draft() { return data.draft; },
  setDraft(d) { data.draft = d; save(); },

  reset() { const own = data.own; data = blank(); data.own = own; save(); },
};
