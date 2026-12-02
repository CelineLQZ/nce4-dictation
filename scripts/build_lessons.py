"""Turn raw/lessons_raw.json into raw/lessons_text.json.

Each lesson gets: question, English paragraphs split into sentences,
Chinese translation aligned to groups of English sentences, vocab, notes.
"""
import json, math, re, sys
from pathlib import Path

ROOT = Path(sys.argv[1])
raw = json.loads((ROOT / 'raw/lessons_raw.json').read_text())

ABBR = ['Ph. D.', 'Ph.D.', 'Mr.', 'Mrs.', 'Dr.', 'St.', 'Mt.', 'Jr.', 'Sr.', 'e.g.', 'i.e.', 'etc.', 'U.S.', 'U.K.', 'vs.', 'No.', 'p.m.', 'a.m.', 'Co.', 'Inc.', 'Ltd.']


def split_en(par):
    s = par
    for a in ABBR:
        s = s.replace(a, a.replace('.', '\u2024'))
    s = re.sub(r'\b([A-Z])\.(?=\s?[A-Z])', '\\1\u2024', s)  # initials like S. Hart
    parts = re.split(r'(?<=[.!?])([\'"’”)]?)\s+(?=[A-Z0-9\'"‘“(])', s)
    out, buf = [], ''
    for i, p in enumerate(parts):
        if i % 2 == 0:
            buf += p
        else:
            buf += p
            out.append(buf); buf = ''
    if buf.strip():
        out.append(buf)
    return [x.replace('\u2024', '.').strip() for x in out if x.strip()]


def split_zh(par):
    parts = re.findall(r'[^。！？!?]+[。！？!?]+[”’」』"）)]*|[^。！？!?]+$', par)
    return [p.strip() for p in parts if p.strip()]


def en_len(s):
    return max(1, len(re.findall(r'[A-Za-z0-9]', s)))


def zh_len(s):
    return max(1, len(re.findall(r'[\u4e00-\u9fff0-9A-Za-z]', s)))


BEADS = {(1, 1): 0.0, (1, 2): 1.2, (2, 1): 1.2, (2, 2): 2.0, (1, 3): 2.6, (3, 1): 2.6, (3, 2): 3.2, (2, 3): 3.2}


def align(en, zh, par_of=None, r=None):
    """Gale-Church style DP on length ratios. Returns list of (en_idx_list, zh_text)."""
    if r is None:
        r = sum(map(en_len, en)) / sum(map(zh_len, zh))
    par_of = par_of or [0] * len(en)
    n, m = len(en), len(zh)
    INF = float('inf')
    D = [[INF] * (m + 1) for _ in range(n + 1)]
    B = [[None] * (m + 1) for _ in range(n + 1)]
    D[0][0] = 0
    for i in range(n + 1):
        for j in range(m + 1):
            if D[i][j] == INF:
                continue
            for (a, b), pen in BEADS.items():
                if i + a > n or j + b > m:
                    continue
                le = sum(en_len(x) for x in en[i:i + a])
                lz = sum(zh_len(x) for x in zh[j:j + b]) * r
                c = D[i][j] + pen + 6 * math.log(le / lz) ** 2
                if par_of[i] != par_of[i + a - 1]:
                    c += 5  # group crosses an English paragraph break
                if c < D[i + a][j + b]:
                    D[i + a][j + b] = c; B[i + a][j + b] = (a, b)
    if D[n][m] == INF:
        return None
    out, i, j = [], n, m
    while i or j:
        a, b = B[i][j]
        out.append((list(range(i - a, i)), ''.join(zh[j - b:j])))
        i, j = i - a, j - b
    return out[::-1]


def sections(text):
    paras = [p.strip() for p in text.split('\n\n') if p.strip()]
    def idx(pred, start=0):
        for k in range(start, len(paras)):
            if pred(paras[k]):
                return k
        return None
    i_bre = idx(lambda p: p.startswith('英式发音'))
    i_new = idx(lambda p: p.startswith('New words'))
    i_notes = idx(lambda p: p.startswith('Notes on the text'))
    i_zh = idx(lambda p: p.startswith('参考译文'))
    q = paras[0].split('\n')
    question_en = q[-1].strip()
    body = paras[i_bre + 1:i_new]
    # Drop trailing source line ("ROBIN PLACE Finding fossil man") and picture caption.
    def is_source(p):
        p = p.strip()
        if len(p) > 200:
            return False
        if re.match(r'^(From:?|from)\s', p):
            return True
        toks = p.split()
        for head in (toks[0], ' '.join(toks[:2])):
            if len(re.findall(r'[A-Z]', head)) >= 3 and not re.search(r'[a-z]', head):
                return True
        return False
    cut = len(body)
    for k in range(len(body) - 1, max(-1, len(body) - 4), -1):
        if is_source(body[k]):
            cut = k; break
    source = body[cut].strip() if cut < len(body) else ''
    body = body[:cut]
    while body and (not re.search(r'[.!?\'"’”]$', body[-1]) or body[-1].lstrip().startswith('*')):
        body.pop()
    vocab = [l.strip() for p in paras[i_new + 1:(i_notes or i_zh)] for l in p.split('\n') if l.strip()]
    notes = '\n'.join(paras[i_notes + 1:i_zh]) if i_notes else ''
    zh = [l.strip() for p in paras[i_zh + 1:] for l in p.split('\n') if l.strip()]
    return question_en, body, source, vocab, notes, zh


lessons, report = [], []
for L in raw:
    question, body, source, vocab, notes, zh_pars = sections(L['text'])
    en_pars = [split_en(p) for p in body]
    sents, par_of = [], []
    for pi, ps in enumerate(en_pars):
        for s in ps:
            sents.append(s); par_of.append(pi)
    zh_sents = [s for p in zh_pars for s in split_zh(p)]
    if len(zh_pars) == len(en_pars):
        r = sum(map(en_len, sents)) / sum(map(zh_len, zh_sents))
        groups, off = [], 0
        for ps, zp in zip(en_pars, zh_pars):
            g = align(ps, split_zh(zp), r=r)
            groups += [([off + k for k in ids], z) for ids, z in g]
            off += len(ps)
    else:
        groups = align(sents, zh_sents, par_of)
    title = re.sub(r'^新概念英语第四册第\d+课:\s*', '', L['title'])
    k = re.search(r'[\u4e00-\u9fff＂“]', title)
    title_en, title_zh = (title[:k.start()].strip(), title[k.start():].strip()) if k else (title.strip(), '')
    lessons.append({
        'n': L['n'], 'titleEn': title_en, 'titleZh': title_zh,
        'question': question, 'source': source,
        'sentences': [{'i': i, 'p': par_of[i], 'en': s} for i, s in enumerate(sents)],
        'groups': [{'en': g[0], 'zh': g[1]} for g in groups],
        'vocab': vocab, 'notes': notes, 'zhFull': zh_pars,
        'audio': {a.split('/')[-2]: a for a in L['audio']},
    })
    nonone = sum(1 for g in groups if len(g[0]) != 1)
    report.append(f"{L['n']:>2} en={len(sents):>2} zh={len(zh_sents):>2} groups={len(groups):>2} merged={nonone} | {title_en}")

(ROOT / 'raw/lessons_text.json').write_text(json.dumps(lessons, ensure_ascii=False, indent=1))
print('\n'.join(report))
