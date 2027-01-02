#!/usr/bin/env bash
# Downloads the base model and the free speech data used for training and evaluation into /tmp/dl
# (about 6 GB). The training and evaluation scripts read from /tmp/dl and write scratch files to /tmp/work.
set -euo pipefail
D=/tmp/dl; mkdir -p $D/kws $D/fleurs $D/audiocmn $D/pinyinmp3 /tmp/work
# Base acoustic model (Apache-2.0)
curl -fsSL -o $D/kws/kws.tar.bz2 https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01.tar.bz2
tar -xjf $D/kws/kws.tar.bz2 -C $D/kws
# FLEURS Mandarin, read sentences, many speakers (CC BY 4.0)
curl -fsSL -o $D/fleurs/cmn.tar.gz https://storage.googleapis.com/xtreme_translations/FLEURS102/cmn_hans_cn.tar.gz
tar -xzf $D/fleurs/cmn.tar.gz -C $D/fleurs
# audio-cmn: 1,700 single syllables (speaker A) and 8,500 HSK words (speaker C) (CC BY-SA 4.0)
curl -fsSL -o $D/audiocmn/m.zip https://github.com/hugolpz/audio-cmn/archive/refs/heads/master.zip
(cd $D/audiocmn && unzip -q m.zip)
# mp3-chinese-pinyin-sound: 1,600 single syllables (speaker B) (public domain)
curl -fsSL -o $D/pinyinmp3/m.zip https://github.com/davinfifield/mp3-chinese-pinyin-sound/archive/refs/heads/master.zip
(cd $D/pinyinmp3 && unzip -q m.zip)
# Common Voice zh-TW, Taiwanese speakers (CC0); Hugging Face may rate-limit anonymous downloads
mkdir -p $D/cvtw
for f in test-00000-of-00001 validated_without_test-00000-of-00003; do
  curl -fsSL -o $D/cvtw/$f.parquet "https://huggingface.co/datasets/JacobLinCool/common_voice_19_0_zh-TW/resolve/main/data/$f.parquet"
done
echo "data ready in $D"
