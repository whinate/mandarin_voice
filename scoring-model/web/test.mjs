// Node regression test: the JavaScript scorer must give the same verdicts as the Python reference scorer
// on the recordings in cases/ (reference results in cases/ref.json, written by eval/cmp_py.py).
// Needs models/encoder.onnx: run `bash fetch-assets.sh` first.
import * as ort from 'onnxruntime-node';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createScorer } from './scorer.js';
const here = fileURLToPath(new URL('.', import.meta.url));
const base = here + 'models';
const sc = await createScorer({ ort, base, meta: JSON.parse(fs.readFileSync(base + '/meta.json')) });
const ref = JSON.parse(fs.readFileSync(here + 'cases/ref.json'));
let n = 0, bad = 0, maxd = 0;
for (const c of ref) {
  const buf = fs.readFileSync(`${here}cases/case_${c.file}.f32`);
  const audio = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  const t = Date.now(); const r = await sc.score({ audio, target: c.target, accent: 'tw' }); const ms = Date.now() - t;
  const a = r.syllables, b = c.result.syllables;
  if (a.length !== b.length) { bad++; console.log(c.name, 'syllable count differs', a.length, b.length); continue; }
  for (let i = 0; i < a.length; i++) for (const p of ['initial', 'final', 'tone']) {
    n++; maxd = Math.max(maxd, Math.abs(a[i][p].confidence - b[i][p].confidence));
    if (a[i][p].ok !== b[i][p].ok || a[i][p].heard !== b[i][p].heard) { bad++; console.log(c.name, i, p, JSON.stringify(a[i][p]), JSON.stringify(b[i][p])); }
  }
  console.log(c.name, `${a.length} syllable(s)`, `${ms} ms`, 'overall', r.overall, JSON.stringify(r.warnings), JSON.stringify(a[0].tone));
}
console.log({ parts: n, mismatches: bad, maxConfidenceDiff: +maxd.toFixed(4) });
process.exit(bad || maxd > 0.02 ? 1 : 0);
