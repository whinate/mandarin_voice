# Pronunciation scoring model

Given a recording of Mandarin speech and the syllables the person meant to say, this says for every
syllable whether the **initial**, the **final** and the **tone** were right, what was heard instead, how sure
it is, and an error code the app turns into fix advice. It also works without a target (free speech) and then
reports what it heard. It runs in the browser; there is no server.

The input and output are described in `scoring-interface.md` (shared project folder; the app builds against it).

## How it works

1. **Base acoustic model** (not ours): `sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01` from the
   k2-fsa/sherpa-onnx "kws-models" release. A 13 MB streaming Zipformer transducer trained on WenetSpeech
   (10,000 hours, mainland Mandarin) whose output units are pinyin initials and tone-marked finals.
   Licence: Apache-2.0. We run its encoder, decoder and joiner directly to get probabilities.
2. **Alignment and candidate scoring** (`py/scorer.py`, `web/scorer.js`): the target syllables are
   force-aligned to the audio; then, for each syllable, every possible Mandarin syllable (about 1,700 with
   tones) is scored in that syllable's time window, which gives a probability for each initial, final and tone.
3. **Our own add-on model** ("head", `train/train_head.py`): a 0.6 M-parameter network that looks at the base
   model's encoder features plus a pitch track (`py/f0.py`) around each syllable and predicts initial, final
   and tone separately. It exists because the base model alone is poor on single syllables and careful
   speech, which is what drills are. Trained here on CPU in about 15 minutes.
4. **Verdicts** (`py/scorer.py`, `py/codes.py`): the two sets of probabilities are averaged (in the log
   domain); a part is flagged when the expected sound is not the most likely one and its probability is
   under a threshold (initial 0.05, final 0.10, tone 0.30). Tone sandhi is accepted. With accent `tw`,
   common Taiwanese variants are accepted (zh/ch/sh as z/c/s, en/eng and in/ing merged, a full tone for a
   written neutral tone). These accent rules are hand-written, not learned.

## Measured accuracy (2027-01-02)

All test speakers are native. Because no recordings of learners with marked errors were reachable, errors
are **simulated**: the target is changed to a confusable sound (for example the speaker says *zh* and the
target says *z*), so a correct scorer must flag it and name what was really said. Real learner errors are
often in between two sounds and will be harder than this.

"False alarm" = a correct sound wrongly flagged. "Caught" = a simulated error flagged. "Named" = of those
caught, how often the sound it reports is the one really said.

| Test set | Part | False alarm | Caught | Named |
|---|---|---|---|---|
| FLEURS read sentences, 200 utterances, speakers not in training | initial | 1.4% | 96.8% | 97.6% |
| | final | 2.1% | 96.5% | 96.3% |
| | tone | 5.2% | 94.2% | 87.7% |
| **Taiwanese speakers**: Common Voice zh-TW sentences, 300 clips from a pool of 1,188 speakers not in training, accent `tw` | initial | 2.5% | 87.4% | 95.6% |
| | final | 4.3% | 88.6% | 93.6% |
| | tone | 5.8% | 95.5% | 88.2% |
| Single syllables, unseen speaker B (1,530 recordings) | initial | 3.0% | 97.3% | 88.8% |
| | final | 5.8% | 91.0% | 95.1% |
| | tone | 0.9% | 92.4% | 98.1% |
| Single syllables, unseen speaker A (1,566 recordings) | initial | 6.5% | 88.2% | 94.2% |
| | final | 4.8% | 88.7% | 87.9% |
| | tone | 3.3% | 94.9% | 96.9% |

Notes on reading this table:

- For each single-syllable row the add-on model was trained without that speaker. The thresholds were chosen
  on speaker B and the FLEURS set, so speaker A is the cleanest estimate.
- The base model alone, on speaker B's single syllables, had false alarms of 9% (initial), 25% (final) and
  22% (tone) and caught 82% of wrong tones. The add-on model is what makes drills usable.
- FLEURS tone false alarms include real reading slips and dictionary pinyin that differs from what the
  speaker said, so the true rate is lower than 5.2%.
- The Taiwanese row uses crowd-sourced phone and laptop microphones, and its target pinyin comes from a
  mainland-reading dictionary, so some "false alarms" are Taiwanese readings (for example 期 qí) or label
  errors. Adding 400 Taiwanese training speakers lowered tone false alarms there from 7.5% to 5.8% and left
  the other rows within a few tenths of a point (the table's other rows are from the model before that).
- The model shipped in `web/models/head.onnx` is trained on all three speakers' data, so it has no clean
  held-out single-syllable test of its own; expect it to be no worse than the rows above.

What is **not** measured yet: real learners, Taiwanese speakers on single syllables, noisy rooms.

## Data and licences

| Data | Use | Licence |
|---|---|---|
| FLEURS `cmn_hans_cn` (Google) | training (train, dev), testing (test) | CC BY 4.0 |
| hugolpz/audio-cmn: 1,700 syllables (speaker A), 8,500 HSK words (speaker C) | training, testing | CC BY-SA 4.0 |
| davinfifield/mp3-chinese-pinyin-sound: 1,600 syllables (speaker B) | training, testing | public domain (Unlicense) |
| Common Voice 19 zh-TW (Mozilla; copy at huggingface.co/datasets/JacobLinCool/common_voice_19_0_zh-TW) | training (407 speakers), testing (other speakers) | CC0 |
| Base model weights | inference | Apache-2.0 |
| onnxruntime-web | inference | MIT |

`web/models/head.onnx` was trained on the recordings above, including the CC BY-SA 4.0 set. Whether
share-alike reaches a model trained on such data is not settled; to be safe, treat `head.onnx` as
CC BY-SA 4.0 and keep the attribution above. No dataset audio is in this repository, except three short
public-domain syllables (speaker B) in `web/cases/` used as a regression test.

## Layout

- `py/` reference scorer in Python (`Scorer.score_json` implements the interface).
- `web/` the browser module. `scorer.js` is a line-for-line port of `py/`; `models/` holds `meta.json` and the
  small ONNX files; `fetch-assets.sh` fetches the 12 MB encoder and onnxruntime-web (not kept in git).
- `train/` feature extraction, training and export of the add-on model.
- `eval/` the measurements above.
- `get_data.sh` downloads the base model and all data to `/tmp/dl` (about 6 GB).

## Running it

```bash
# browser module
bash web/fetch-assets.sh                 # once: encoder + onnxruntime-web into web/
cd web && npm install && npm test        # Node check against reference results from the Python scorer
npx http-server . -p 8765 & node browser_test.mjs http://127.0.0.1:8765/test.html   # same check in headless Chrome

# training and evaluation (Python 3.11+, CPU is enough)
pip install numpy scipy onnx onnxruntime kaldi-native-fbank pypinyin soundfile torch pyarrow
bash get_data.sh
cd train
for s in test dev train; do python fleurs_prep.py $s; done
python cvtw_prep.py                      # after downloading the zh-TW parquet files into /tmp/dl/cvtw
for s in iso_a iso_b words_c fleurs_dev fleurs_test fleurs_train cvtw_train; do python extract.py $s; done
python train_head.py iso_a,iso_b,words_c,fleurs_train,fleurs_dev,cvtw_train fleurs_test /tmp/work/head_final.pt 10
python export_head.py /tmp/work/head_final.pt /tmp/work/head_final.onnx
python export_meta.py /tmp/work/head_final.onnx ../web/models
cd ../eval
python eval2.py fleurs /tmp/work/r.pkl 200 '{"head_path":"/tmp/work/head_final.onnx"}'
```

The scripts keep scratch files in `/tmp/work` and read data from `/tmp/dl`; these paths are written into
them. ffmpeg is needed to read the mp3 sets.

## Speed

Headless Chrome, desktop CPU, one thread: load about 1 s; a single syllable about 0.25 s; a 24-syllable
sentence about 1.5 s; a 48-syllable sentence about 3.5 s. Most of the time goes to scoring candidates per syllable, which has clear room to be made faster.
Not yet measured on a phone.

## Next steps, in order of expected gain

1. **More speakers, and Taiwan readings.** Only a third of Common Voice zh-TW is used so far; AISHELL-3
   (Apache-2.0, 218 speakers with hand-checked pinyin) is not used yet. More speakers should cut the false
   alarms on initials (today mostly aspiration pairs such as p/b and k/g). Targets should come from a
   Taiwan-reading dictionary so that Taiwanese readings stop counting as tone errors, and the Taiwanese
   variants (now hand-written rules) can then be checked against data.
2. **Real learner recordings**, starting with the person using the app: a few hundred of their own drill
   attempts with a native check would give the first honest error-detection numbers.
3. **Speed**: fewer candidates per syllable, and a streaming mode for live feedback (the base model already
   streams).
4. **Finer advice**: sounds that are between two categories (English-like r, half-rounded ü, a third tone that
   does not go low enough) need acoustic measures beyond a category decision.
