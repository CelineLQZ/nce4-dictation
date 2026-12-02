"""List whisper outputs whose word timestamps collapse (≥6 consecutive words at the same time)."""
import json, sys
from pathlib import Path
for f in sorted(Path(sys.argv[1]).glob('raw/whisper/*/*.json')):
    t = [x['offsets']['from'] for x in json.loads(f.read_text())['transcription'] if x['text'].strip()]
    run = best = 1
    for a, b in zip(t, t[1:]):
        run = run + 1 if a == b else 1; best = max(best, run)
    if best >= 6:
        print(f.relative_to(sys.argv[1]), best)
