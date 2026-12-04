"""Merge raw/lessons_text.json + whisper word timestamps → data/lessons.json.

For each sentence and accent: t = [start, end] seconds, and chunks = [[start, end, text], ...]
(clause-sized pieces for long sentences, used by the dictation "分段" buttons).
"""
import json, re, subprocess, sys
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(sys.argv[1])
lessons = json.loads((ROOT / 'raw/lessons_text.json').read_text())
TITLE_ZH = {21: '威廉·S·哈特和早期西部电影', 25: '噪音的非听觉效应'}


def norm_tokens(text):
    t = re.sub(r'(\d),(?=\d{3})', r'\1', text)
    t = re.sub(r"[’‘`]", "'", t)
    t = re.sub(r'--|—|–|-', ' ', t)
    out = []
    for raw in t.split():
        n = re.sub(r"[^a-z0-9']", '', raw.lower()).strip("'")
        if n:
            out.append((raw, n))
    return out


def whisper_words(path):
    d = json.loads(path.read_text())
    words = []
    for seg in d['transcription']:
        txt = seg['text'].strip()
        if not txt or txt.startswith('['):
            continue
        s, e = seg['offsets']['from'] / 1000, seg['offsets']['to'] / 1000
        for _, n in norm_tokens(txt):
            words.append((n, s, e))
    return words


def silences(mp3):
    """Pauses in the recording, used to snap sentence/chunk edges onto real gaps."""
    cache = ROOT / 'raw/silence' / (mp3.parent.name + '_' + mp3.stem + '.json')
    if cache.exists():
        return json.loads(cache.read_text())
    err = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(mp3), '-af', 'silencedetect=noise=-38dB:d=0.12', '-f', 'null', '-'],
                         capture_output=True, text=True, errors='replace').stderr
    st = [float(x) for x in re.findall(r'silence_start: ([0-9.]+)', err)]
    en = [float(x) for x in re.findall(r'silence_end: ([0-9.]+)', err)]
    out = list(zip(st, en))
    cache.parent.mkdir(exist_ok=True)
    cache.write_text(json.dumps(out))
    return out


def snap(b, sil, window):
    """Return (end_of_previous, start_of_next) around estimated boundary b."""
    cands = [(a, e) for a, e in sil if e >= b - window and a <= b + window]
    if not cands:
        return b - 0.05, b - 0.12
    a, e = max(cands, key=lambda x: (x[1] - x[0]) - 0.5 * abs((x[0] + x[1]) / 2 - b))
    return min(a + 0.22, (a + e) / 2), max(e - 0.18, (a + e) / 2)


OVERRIDES_P = ROOT / 'scripts/boundary_overrides.json'
OVERRIDES = json.loads(OVERRIDES_P.read_text()) if OVERRIDES_P.exists() else {}


def time_lesson(lesson, wpath, sil, acc=None):
    ww = whisper_words(wpath)
    # flat list of text words: (sentence index, raw, norm)
    tw = []
    for s in lesson['sentences']:
        for raw, n in norm_tokens(s['en']):
            tw.append((s['i'], raw, n))
    sm = SequenceMatcher(None, [w[2] for w in tw], [w[0] for w in ww], autojunk=False)
    start = [None] * len(tw)
    end = [None] * len(tw)
    for a, b, size in sm.get_matching_blocks():
        for k in range(size):
            start[a + k], end[a + k] = ww[b + k][1], ww[b + k][2]
    matched = sum(x is not None for x in start)
    matched_set = {k for k, x in enumerate(start) if x is not None}
    # interpolate unmatched words linearly between known neighbours
    known = [k for k, x in enumerate(start) if x is not None]
    for k in range(len(tw)):
        if start[k] is not None:
            continue
        prev = max((j for j in known if j < k), default=None)
        nxt = min((j for j in known if j > k), default=None)
        if prev is None and nxt is None:
            start[k] = end[k] = 0
        elif prev is None:
            start[k] = end[k] = start[nxt]
        elif nxt is None:
            start[k] = end[k] = end[prev]
        else:
            f = (k - prev) / (nxt - prev)
            start[k] = end[prev] + f * (start[nxt] - end[prev])
            end[k] = start[k]
    # per-sentence word index ranges
    by_sent = {}
    for k, (si, raw, n) in enumerate(tw):
        by_sent.setdefault(si, []).append(k)
    sents = lesson['sentences']
    first = [start[by_sent[s['i']][0]] for s in sents]
    s_start, s_end = [0.0] * len(sents), [0.0] * len(sents)
    s_start[0] = snap(first[0], sil, 1.0)[1]
    for idx in range(1, len(sents)):
        s_end[idx - 1], s_start[idx] = snap(first[idx], sil, 1.0)
    last = end[by_sent[sents[-1]['i']][-1]]
    after = [a for a, e in sil if a >= last - 0.5]
    s_end[-1] = (after[0] + 0.25) if after else last + 0.7
    # hand-verified boundary fixes (scripts/fix_bleed.py): sentence end ran into the next sentence
    for idx in range(len(sents) - 1):
        o = OVERRIDES.get(f'{lesson["n"]}|{acc}|{idx}')
        if o:
            s_end[idx], s_start[idx + 1] = o
    timing, chunks = [], []
    for idx, s in enumerate(sents):
        ks = by_sent[s['i']]
        hit = sum(1 for k in ks if k in matched_set) / len(ks)
        if hit < 0.4 or s_end[idx] - s_start[idx] < 0.4:
            # This recording doesn't contain the sentence (text edition differs) or whisper lost it.
            timing.append(None); chunks.append(None); continue
        timing.append([round(s_start[idx], 2), round(s_end[idx], 2)])
        segs = re.split(r'\s*(?:--|—)\s*', s['en'])
        dash, acc_n = set(), 0
        for seg in segs[:-1]:
            acc_n += len(norm_tokens(seg)); dash.add(acc_n - 1)
        chunks.append(make_chunks([tw[k][1] for k in ks], [start[k] for k in ks], s_start[idx], s_end[idx], sil, dash))
    return timing, chunks, matched / max(1, len(tw))


def make_chunks(raws, starts, s0, s1, sil, dash=()):
    n = len(raws)
    if n < 12:
        return [[round(s0, 2), round(s1, 2), ' '.join(raws)]]
    pieces, cur = [], []
    for k, r in enumerate(raws):
        cur.append(k)
        brk = k in dash or re.search(r'[,;:]$|[,;:][\'"’”)]$', r)
        if brk and len(cur) >= 5 and n - k - 1 >= 4:
            pieces.append(cur); cur = []
    if cur:
        if pieces and len(cur) < 4:
            pieces[-1] += cur
        else:
            pieces.append(cur)
    edges = [snap(starts[p[0]], sil, 0.6) for p in pieces[1:]]
    out = []
    for j, p in enumerate(pieces):
        a = s0 if j == 0 else edges[j - 1][1]
        b = s1 if j == len(pieces) - 1 else edges[j][0]
        out.append([round(a, 2), round(max(b, a + 0.3), 2), ' '.join(raws[x] for x in p)])
    return out


# 直译（按英文语序的中文），每课一个列表，和 sentences 一一对应：data/zl/*.json
import glob
ZL = {}
for f in sorted(glob.glob(str(ROOT / 'data/zl/*.json'))):
    ZL.update(json.loads(Path(f).read_text()))

out, report = [], []
for L in lessons:
    audio, t_by, c_by, q = {}, {}, {}, {}
    for acc in ('BrE', 'AmE'):
        mp3 = ROOT / f'audio/{acc}/NCE4_{L["n"]:02d}.mp3'
        wj = ROOT / f'raw/whisper/{acc}/NCE4_{L["n"]:02d}.json'
        if not mp3.exists() or not wj.exists():
            continue
        t, c, quality = time_lesson(L, wj, silences(mp3), acc)
        audio[acc] = f'audio/{acc}/NCE4_{L["n"]:02d}.mp3'
        t_by[acc], c_by[acc], q[acc] = t, c, quality
    if not audio:
        report.append(f'{L["n"]:>2} no audio/timing yet'); continue
    paragraphs = sorted({s['p'] for s in L['sentences']})
    out.append({
        'n': L['n'], 'titleEn': L['titleEn'], 'titleZh': L['titleZh'] or TITLE_ZH.get(L['n'], ''),
        'question': L['question'], 'source': L['source'], 'audio': audio,
        'sentences': [{
            'en': s['en'], 'p': paragraphs.index(s['p']),
            'zl': (ZL.get(str(L['n'])) or [None] * len(L['sentences']))[k],
            't': {acc: t_by[acc][k] for acc in audio},
            'chunks': {acc: c_by[acc][k] for acc in audio},
        } for k, s in enumerate(L['sentences'])],
        'groups': L['groups'], 'vocab': L['vocab'], 'notes': L['notes'], 'zhFull': L['zhFull'],
    })
    missing = {a: [k for k, x in enumerate(t_by[a]) if x is None] for a in t_by}
    report.append(f'{L["n"]:>2} ' + ' '.join(f'{a}:{q[a]:.0%}' + (f' missing{missing[a]}' if missing[a] else '') for a in q))

(ROOT / 'data').mkdir(exist_ok=True)
(ROOT / 'data/lessons.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
print('\n'.join(report))
