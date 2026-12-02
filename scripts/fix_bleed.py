"""For sentences whose clip ends with the start of the next sentence (raw/tails.json from
check_tails.py), try earlier pauses as the boundary and keep the first one whose re-transcribed
tail ends on this sentence's own last words. Writes scripts/boundary_overrides.json, which
build_timing.py applies. Needs a running whisper-server (port arg)."""
import json, sys
from pathlib import Path
ROOT = Path(sys.argv[1]); PORT = sys.argv[2] if len(sys.argv) > 2 else '8178'
src = (ROOT / 'scripts/check_tails.py').read_text().split('lessons = json.loads')[0]
sys.argv = [sys.argv[0], str(ROOT), PORT]
exec(src)  # norm(), transcribe(), cache

flags = json.loads((ROOT / 'raw/tails.json').read_text())
lessons = {L['n']: L for L in json.loads((ROOT / 'data/lessons.json').read_text())}
ov_p = ROOT / 'scripts/boundary_overrides.json'
ov = json.loads(ov_p.read_text()) if ov_p.exists() else {}
fixed = failed = 0
for f in flags:
    L = lessons[f['n']]; acc = f['acc']; i = f['i']
    S = L['sentences']; t = S[i]['t'][acc]
    mp3 = ROOT / L['audio'][acc]
    sil = json.loads((ROOT / 'raw/silence' / f'{acc}_NCE4_{f["n"]:02d}.json').read_text())
    mine = norm(S[i]['en'])
    cands = sorted([(a, e) for a, e in sil if e <= t[1] - 0.25 and a >= t[0] + 1.0 and a >= t[1] - 4.0], reverse=True)
    ok = None
    for a, e in cands:
        mid = (a + e) / 2
        end, nstart = min(a + 0.22, mid), max(e - 0.18, mid)
        got = norm(transcribe(mp3, max(t[0], end - 2.5), end))
        if got and got[-1] in mine[-2:]:
            ok = [round(end, 2), round(nstart, 2)]; break
    if ok:
        ov[f'{f["n"]}|{acc}|{i}'] = ok; fixed += 1
        print('fixed', f['n'], acc, i, t[1], '->', ok)
    else:
        failed += 1; print('FAIL ', f['n'], acc, i, f['got'], '|', f['next'])
cache_p.write_text(json.dumps(cache))
ov_p.write_text(json.dumps(ov, indent=1))
print('fixed', fixed, 'failed', failed)
