#!/usr/bin/env bash
# Fetches the two things that are too large for git into the folder given (default: this folder):
#   models/encoder.onnx  the base acoustic model's encoder (Apache-2.0, k2-fsa/sherpa-onnx "kws-models" release)
#   ort/                 onnxruntime-web's WebAssembly runtime (MIT, from npm)
# Run before serving scoring-model/web. The deploy workflow runs it on the assembled site.
set -euo pipefail
dest="${1:-$(cd "$(dirname "$0")" && pwd)}"
ORT_VERSION=1.31.1
MODEL=sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01
ENCODER_SHA256=859cd6decc23f35e6ddb3a6ddb7172a57f6de7b54288728c2433ab94b7635c59
mkdir -p "$dest/models" "$dest/ort"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
if [ ! -f "$dest/models/encoder.onnx" ]; then
  curl -fsSL -o "$tmp/m.tar.bz2" "https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/$MODEL.tar.bz2"
  tar -xjf "$tmp/m.tar.bz2" -C "$tmp" "$MODEL/encoder-epoch-12-avg-2-chunk-16-left-64.onnx"
  cp "$tmp/$MODEL/encoder-epoch-12-avg-2-chunk-16-left-64.onnx" "$dest/models/encoder.onnx"
fi
echo "$ENCODER_SHA256  $dest/models/encoder.onnx" | sha256sum -c -
if [ ! -f "$dest/ort/ort-wasm-simd-threaded.wasm" ]; then
  (cd "$tmp" && npm pack --silent "onnxruntime-web@$ORT_VERSION" >/dev/null && tar -xzf onnxruntime-web-*.tgz)
  cp "$tmp/package/dist/ort.wasm.min.mjs" "$tmp/package/dist/ort-wasm-simd-threaded.mjs" "$tmp/package/dist/ort-wasm-simd-threaded.wasm" "$dest/ort/"
fi
echo "scorer assets ready in $dest"
