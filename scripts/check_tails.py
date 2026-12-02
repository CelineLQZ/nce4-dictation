"""Re-transcribe the last ~2.5s of each sentence clip (via a running whisper-server)
and flag clips whose tail contains the start of the next sentence ("bleed").
Usage: python3 scripts/check_tails.py ROOT [port]  → raw/tails.json
"""
import json, re, subprocess, sys, urllib.request, uuid
from pathlib import Path

ROOT = Path(sys.argv[1]); PORT = sys.argv[2] if len(sys.argv) > 2 else '8178'
cache_p = ROOT / 'raw/tail_cache.json'
cache = json.loads(cache_p.read_text()) if cache_p.exists() else {}

def norm(t):
    t = re.sub(r'(\d),(?=\d{3})', r'\1', t); t = re.sub(r"[’‘`]", "'", t); t = re.sub(r'--|—|–|-', ' ', t)
    return [w for w in (re.sub(r"[^a-z0-9']", '', x.lower()).strip("'") for x in t.split()) if w]

def transcribe(mp3, a, b):
    key = f'{mp3}|{a:.2f}|{b:.2f}'
    if key in cache: return cache[key]
    wav = subprocess.run(['ffmpeg', '-v', 'quiet', '-ss', f'{a:.3f}', '-to', f'{b:.3f}', '-i', str(mp3),
                          '-ar', '16000', '-ac', '1', '-f', 'wav', '-'], capture_output=True).stdout
    bnd = uuid.uuid4().hex
    body = (f'--{bnd}\r\nContent-Disposition: form-data; name="file"; filename="c.wav"\r\nContent-Type: audio/wav\r\n\r\n').encode() + wav + \
           (f'\r\n--{bnd}\r\nContent-Disposition: form-data; name="response_format"\r\n\r\njson\r\n--{bnd}--\r\n').encode()
    req = urllib.request.Request(f'http://127.0.0.1:{PORT}/inference', body, {'Content-Type': f'multipart/form-data; boundary={bnd}'})
    txt = json.loads(urllib.request.urlopen(req, timeout=120).read())['text'].strip()
    cache[key] = txt
    return txt

lessons = json.loads((ROOT / 'data/lessons.json').read_text())
only = set(map(int, sys.argv[3].split(','))) if len(sys.argv) > 3 else None
flags = []
for L in lessons:
    if only and L['n'] not in only: continue
    for acc, path in L['audio'].items():
        mp3 = ROOT / path
        S = L['sentences']
        for i in range(len(S) - 1):
            t = S[i]['t'][acc]
            if not t: continue
            a = max(t[0], t[1] - 2.5)
            got = norm(transcribe(mp3, a, t[1]))
            mine, nxt = norm(S[i]['en']), norm(S[i + 1]['en'])
            if not got: continue
            # bleed: transcript ends with words that begin the next sentence
            bleed = False
            for j in range(len(got)):
                tail = got[j:]
                if tail[0] == nxt[0] and tail[0] not in mine[-1:] and sum(w in nxt[:len(tail) + 3] for w in tail) >= 0.6 * len(tail) \
                        and (j == 0 or got[j - 1] in mine[-3:]):
                    bleed = True; break
            if bleed:
                flags.append({'n': L['n'], 'acc': acc, 'i': i, 'end': t[1], 'got': ' '.join(got), 'next': ' '.join(nxt[:5])})
        cache_p.write_text(json.dumps(cache))
    print(L['n'], len(flags), flush=True)
(ROOT / 'raw/tails.json').write_text(json.dumps(flags, ensure_ascii=False, indent=1))
print('flagged', len(flags))
