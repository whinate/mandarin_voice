# Mandarin pronunciation practice (web app)

Static web app, no build step. Open `index.html` from any static host over https.

To try it locally: `npx http-server app -c-1` and open the printed address (the microphone needs https or localhost).

Publishing: `.github/workflows/deploy-app.yml` deploys this folder to GitHub Pages on every push to `main`,
once Pages is switched on (Settings > Pages > Source: GitHub Actions). On the phone, open the site in Chrome
and choose "Add to Home screen". The app checks the network first, so a new version shows on the next open.

- `js/curriculum.js` drill content (Taiwan readings, traditional characters)
- `js/coaching.js` how-to and fix advice, plus advice per scorer error code
- `js/pinyin.js` pinyin parsing, tone sandhi, weak-point tags
- `js/audio.js` microphone and file capture to 16 kHz mono, pitch tracking (YIN)
- `js/scorer.js` adapter for the scoring interface (v0.2). Looks for `scoring-model/scorer.js`
  next to `index.html`; when it is missing or cannot grade a take, the learner rates the take themselves.
- `js/app.js` screens. Bump `APP_VERSION` on each release; it shows at the bottom of the Drills page.
- `sw.js`, `manifest.webmanifest` make it installable from Chrome on Android, network first so updates arrive on next open.
- `vendor/pinyin-pro.js` pinyin-pro 3.29.5, used only to fill pinyin from typed characters.
