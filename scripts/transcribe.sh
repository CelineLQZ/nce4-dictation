#!/bin/bash
# Word-level timestamps for every lesson audio via whisper.cpp
cd "$(dirname "$0")/.."
for acc in BrE AmE; do
  mkdir -p raw/wav/$acc raw/whisper/$acc
  for f in raw/audio/$acc/*.mp3; do
    b=$(basename "$f" .mp3)
    [ -s raw/whisper/$acc/$b.json ] && continue
    ffmpeg -loglevel error -y -i "$f" -ar 16000 -ac 1 raw/wav/$acc/$b.wav
    whisper-cli -m ~/whisper-models/ggml-large-v3-turbo.bin -l en -ml 1 -sow -oj -of raw/whisper/$acc/$b -f raw/wav/$acc/$b.wav >/dev/null 2>&1
    echo "$acc $b done"
  done
done
