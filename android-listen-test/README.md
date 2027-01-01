# Listen Test

A tiny Android app that answers one question: on this phone, can an app hear
your own voice while another app (WhatsApp, LINE, ChatGPT voice, the phone
app) is using the microphone for a call?

Ordinary apps get silence in that situation. Android's audio policy makes an
exception for an app that has an enabled accessibility service, is running a
foreground service, and records with the `VOICE_RECOGNITION` source. This app
does exactly that and nothing else. Background and sources are in the project
write-up `live-listening.md`.

## What it does

- **Start listening / Stop listening** records the microphone to a 16 kHz mono
  WAV file. A notification with a Stop button stays up while it records.
- A live meter says whether it is hearing you or receiving silence.
- Each recording gets a verdict (real audio, partly blocked, or silence) plus
  the numbers behind it: share of pure digital silence, how often Android
  reported the app as silenced, peak level, the phone's audio mode, and which
  microphone was used.
- **Play**, **Share** and **Delete** for each recording.

## Privacy

- No `INTERNET` permission. The app cannot send anything anywhere.
- Recordings live in the app's private storage and leave the phone only when
  you tap Share. Uninstalling the app deletes them.
- The accessibility service is empty: it requests no events and cannot read
  window content.
- Never commit recordings to this repository. `*.wav` is git-ignored here.

## Build

Needs JDK 17+ and the Android SDK (platform 35, build-tools 35).

    gradle assembleDebug

The APK lands in `app/build/outputs/apk/debug/app-debug.apk`. Debug builds are
signed with the local debug key, so a build from another machine will not
install over an existing one without uninstalling first.

## Status

Built but not yet run on a device. Minimum Android 10, target Android 15.
