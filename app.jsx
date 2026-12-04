// NCE4 听写 — screens + routing
const { useState, useEffect, useRef, useMemo, useCallback } = React;
const audio = NCE.audio;

/* ── Icons ─────────────────────────────────────────── */
const Svg = ({ children, size = 20, fill = 'none', sw = 2.4 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
const IPlay = ({ size = 22 }) => <Svg size={size} fill="currentColor" sw={1.5}><polygon points="6 4 20 12 6 20 6 4" /></Svg>;
const IPause = ({ size = 22 }) => <Svg size={size} fill="currentColor" sw={1}><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></Svg>;
const IBack = () => <Svg><path d="M15 18l-6-6 6-6" /></Svg>;
const IClose = () => <Svg><path d="M18 6L6 18M6 6l12 12" /></Svg>;
const IGear = () => <Svg size={18} sw={2}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z" /></Svg>;
const IPrev = () => <Svg size={20}><path d="M19 20L9 12l10-8v16z" fill="currentColor" /><path d="M5 19V5" /></Svg>;
const INext = () => <Svg size={20}><path d="M5 4l10 8-10 8V4z" fill="currentColor" /><path d="M19 5v14" /></Svg>;
const IReplay = () => <Svg size={18}><path d="M1 4v6h6" /><path d="M3.5 15a9 9 0 102.1-9.4L1 10" /></Svg>;

/* ── Helpers ───────────────────────────────────────── */
// Local files when running on this Mac; the original site's audio once published.
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const REMOTE_AUDIO = 'https://nce.mymdm.top/content/media/2024/nce/nce4/';
const audioSrc = (lesson, acc) => (LOCAL ? lesson.audio[acc] : REMOTE_AUDIO + lesson.audio[acc].replace(/^audio\//, ''));
const accentFor = (lesson, accent) => (lesson.audio[accent] ? accent : Object.keys(lesson.audio)[0]);
// A few sentences are missing from one of the two recordings (different text edition);
// those fall back to the other accent.
const sentAcc = (lesson, i, accent) => {
  const a = accentFor(lesson, accent), t = lesson.sentences[i].t;
  return t[a] ? a : Object.keys(lesson.audio).find(x => t[x]) || null;
};
const groupPlay = (lesson, g, accent) => {
  const ids = lesson.groups[g].en;
  const order = [accentFor(lesson, accent), ...Object.keys(lesson.audio)];
  const a = order.find(x => ids.every(i => lesson.sentences[i].t[x]))
    || order.find(x => lesson.sentences[ids[0]].t[x]);
  if (!a) return null;
  const ts = ids.map(i => lesson.sentences[i].t[a]).filter(Boolean);
  return { acc: a, range: [ts[0][0], ts[ts.length - 1][1]] };
};
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const scoreClass = s => (s >= 0.95 ? 'good' : s >= 0.7 ? 'mid' : 'low');

function lessonProgress(st, lesson) {
  const p = st.lessons[lesson.n] || {};
  const dict = Object.values(p.dict || {}).length;
  const dictPerfect = Object.values(p.dict || {}).filter(s => s >= 0.95).length;
  const trans = Object.values(p.trans || {}).filter(v => transScore(v) >= 0.95).length;
  const transSeen = Object.keys(p.trans || {}).length;
  return { listened: p.listened || 0, dict, dictPerfect, dictTotal: lesson.sentences.length, trans, transSeen, transTotal: lesson.groups.length };
}

function useAudioState() {
  const [, force] = useState(0);
  useEffect(() => audio.on(() => force(x => x + 1)), []);
  return audio.a;
}

/* ── Home ──────────────────────────────────────────── */
function Home({ lessons, st, go }) {
  const reviewCount = Object.keys(st.review).length;
  const last = st.last && lessons.find(l => l.n === st.last.n);
  const next = last || lessons[0];
  const lp = lessonProgress(st, next);
  const modeLabel = { listen: '整篇播放', dict: '听写', trans: '中译英' }[st.last?.mode] || '从整篇播放开始';
  const totals = lessons.reduce((acc, l) => {
    const p = lessonProgress(st, l);
    acc.dict += p.dict; acc.trans += p.trans; acc.listened += p.listened ? 1 : 0; return acc;
  }, { dict: 0, trans: 0, listened: 0 });
  const listRef = useRef(null);
  // 课文列表是一个自带滚动的小窗口，打开时把当前课停在窗口中间
  useEffect(() => {
    const box = listRef.current, row = box?.querySelector('.lesson-row.current');
    if (!box || !row) return;
    const b = box.getBoundingClientRect(), r = row.getBoundingClientRect();
    box.scrollTop += (r.top - b.top) - (b.height / 2 - r.height / 2);
  }, []);

  return (
    <div className="app-screen">
      <div className="topbar">
        <div className="brand-mark"><span className="tag">NCE 4</span>Fluency in English</div>
        <button className="iconbtn" onClick={() => go({ name: 'settings' })} title="设置"><IGear /></button>
      </div>
      <div className="pane">
        <div className="hero" onClick={() => go({ name: 'lesson', n: next.n })}>
          <div className="copy">
            <div className="label">{last ? '继续 · ' + modeLabel : '今天就从这里开始'}</div>
            <div className="title">Lesson {next.n} · {next.titleEn}</div>
            {next.titleZh && <div className="sub">{next.titleZh}</div>}
            <div className="meta">
              <span className="chip">听写 {lp.dict}/{lp.dictTotal}</span>
              <span className="chip">中译英 {lp.trans}/{lp.transTotal}</span>
            </div>
          </div>
          <div className="play"><IPlay /></div>
        </div>

        <div className="stats-row">
          <div className="stat"><div className="num">{totals.listened}</div><div className="lbl">课已听过</div></div>
          <div className="stat"><div className="num">{totals.dict}</div><div className="lbl">句已听写</div></div>
          <div className="stat"><div className="num">{totals.trans}</div><div className="lbl">句会中译英</div></div>
        </div>

        <div className="row-card" onClick={() => go({ name: 'review' })}>
          <div className="row-icon forgot">✎</div>
          <div className="row-body">
            <div className="row-title">错句本</div>
            <div className="row-meta">{reviewCount ? `${reviewCount} 句待复习` : '听写和中译英没全对的句子会自动收进来'}</div>
          </div>
          <div className="chev">›</div>
        </div>

        <div className="section-h"><h3>全部课文</h3><span className="aside">{lessons.length} 课</span></div>
        <div className="lesson-list scroll" ref={listRef}>
          {lessons.map(l => {
            const p = lessonProgress(st, l);
            const complete = p.dict >= p.dictTotal && p.trans >= p.transTotal;
            return (
              <div key={l.n} className={'lesson-row' + (next.n === l.n ? ' current' : '')} onClick={() => go({ name: 'lesson', n: l.n })}>
                <div className={'lesson-idx' + (complete ? ' done' : '')}>{l.n}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="lesson-title">{l.titleEn}</div>
                  <div className="lesson-zh">{l.titleZh || ' '}</div>
                </div>
                <div className="lesson-badges">
                  <span className={'badge' + (p.listened ? ' on' : '')} title="整篇播放">听</span>
                  <span className={'badge' + (p.dict >= p.dictTotal ? ' on' : p.dict ? ' part' : '')} title="听写">写 {p.dict ? pct(p.dict, p.dictTotal) + '%' : ''}</span>
                  <span className={'badge' + (p.trans >= p.transTotal ? ' on' : p.trans ? ' part' : '')} title="中译英">译 {p.trans ? pct(p.trans, p.transTotal) + '%' : ''}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ── Lesson hub ────────────────────────────────────── */
function Lesson({ lesson, st, go, back }) {
  const p = lessonProgress(st, lesson);
  return (
    <div className="app-screen">
      <div className="topbar">
        <button className="iconbtn" onClick={back}><IBack /></button>
        <div className="pill">Lesson {lesson.n} / 48</div>
        <div style={{ width: 38 }} />
      </div>
      <div className="pane">
        <div className="lesson-head">
          <div className="kicker">Lesson {lesson.n}</div>
          <h1>{lesson.titleEn}</h1>
          {lesson.titleZh && <div className="zh">{lesson.titleZh}</div>}
        </div>
        <div className="question"><span className="q-label">听前问题</span>{lesson.question}</div>

        <div className="step-card primary" onClick={() => go({ name: 'listen', n: lesson.n })}>
          <div style={{ flex: 1 }}>
            <div className="step-num">第一步</div>
            <div className="step-title">整篇播放</div>
            <div className="step-desc">先完整听一遍，可以只听，也可以看着原文听。{p.listened ? ` 已听 ${p.listened} 遍` : ''}</div>
          </div>
          <div className="step-go"><IPlay /></div>
        </div>

        <div className="section-h"><h3>第二步 · 选一个练习</h3></div>
        <div className="step-pair">
          <div className="step-card" onClick={() => go({ name: 'dict', n: lesson.n })}>
            <div className="step-icon" style={{ background: 'var(--brand-faint)', color: 'var(--brand)' }}>✍︎</div>
            <div>
              <div className="step-title" style={{ fontSize: 20 }}>听写</div>
              <div className="step-desc">一句一句听，打出来，再对答案</div>
            </div>
            <div className="mini-bar"><span style={{ width: pct(p.dict, p.dictTotal) + '%' }} /></div>
            <div className="step-desc" style={{ marginTop: 0 }}>{p.dict}/{p.dictTotal} 句 · 全对 {p.dictPerfect}</div>
          </div>
          <div className="step-card" onClick={() => go({ name: 'trans', n: lesson.n })}>
            <div className="step-icon" style={{ background: 'color-mix(in srgb, var(--accent) 22%, white)', color: '#8a6512' }}>中</div>
            <div>
              <div className="step-title" style={{ fontSize: 20 }}>中译英</div>
              <div className="step-desc">看中文写英文，批改后反复重写</div>
            </div>
            <div className="mini-bar"><span style={{ width: pct(p.trans, p.transTotal) + '%', background: 'var(--accent)' }} /></div>
            <div className="step-desc" style={{ marginTop: 0 }}>{p.trans}/{p.transTotal} 组全对 · 写过 {p.transSeen}</div>
          </div>
        </div>

        <details className="fold">
          <summary>生词和短语 · {lesson.vocab.length}</summary>
          <div className="fold-body">{lesson.vocab.map((v, i) => <div key={i} className="vocab-line">{v}</div>)}</div>
        </details>
        {lesson.notes && (
          <details className="fold">
            <summary>课文注释</summary>
            <div className="fold-body">{lesson.notes}</div>
          </details>
        )}
        <details className="fold">
          <summary>参考译文</summary>
          <div className="fold-body">{lesson.zhFull.join('\n\n')}</div>
        </details>
      </div>
    </div>
  );
}

/* ── Listen (whole lesson) ─────────────────────────── */
const RATES = [0.75, 0.9, 1, 1.15];
function Listen({ lesson, st, setSt, go, back }) {
  const acc = accentFor(lesson, st.settings.accent);
  const a = useAudioState();
  const [mode, setMode] = useState(st.settings.textMode || 'en');
  const [rate, setRate] = useState(1);
  const [finished, setFinished] = useState(false);
  const readerRef = useRef(null);

  useEffect(() => {
    audio.load(audioSrc(lesson, acc));
    audio.a.currentTime = 0;
    const off = audio.on(ev => {
      if (ev === 'ended') {
        setFinished(true);
        setSt(s => {
          const lp = s.lessons[lesson.n] || {};
          return { ...s, last: { n: lesson.n, mode: 'listen' }, lessons: { ...s.lessons, [lesson.n]: { ...lp, listened: (lp.listened || 0) + 1 } } };
        });
      }
    });
    return () => { off(); audio.pause(); };
  }, [lesson.n, acc]);

  const t = a.currentTime;
  const active = useMemo(() => {
    let idx = -1;
    lesson.sentences.forEach((s, i) => { if (s.t[acc] && t >= s.t[acc][0] - 0.05) idx = i; });
    return idx;
  }, [t, acc]);

  useEffect(() => {
    if (active < 0 || !audio.playing) return;
    const el = readerRef.current?.querySelector(`[data-i="${active}"]`);
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [active]);

  const setText = m => { setMode(m); setSt(s => ({ ...s, settings: { ...s.settings, textMode: m } })); };
  const seekSentence = (i, dir = 1) => {
    const S = lesson.sentences;
    i = Math.max(0, Math.min(i, S.length - 1));
    while (S[i] && !S[i].t[acc]) i += dir;          // skip sentences this recording doesn't have
    if (S[i]) audio.playFrom(S[i].t[acc][0], rate);
  };
  const toggle = () => (audio.playing ? audio.pause() : audio.playFrom(null, rate));
  const cycleRate = () => { const r = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; setRate(r); audio.a.playbackRate = r; };

  useEffect(() => {
    const onKey = e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { e.preventDefault(); toggle(); }
      if (e.key === 'ArrowLeft') seekSentence(active - (t - (lesson.sentences[Math.max(active, 0)].t[acc] || [0])[0] > 1.5 ? 0 : 1), -1);
      if (e.key === 'ArrowRight') seekSentence(active + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // group lookup: zh after the last sentence of each group
  const zhAfter = useMemo(() => {
    const m = {}; lesson.groups.forEach(g => { m[g.en[g.en.length - 1]] = g.zh; }); return m;
  }, [lesson.n]);
  const paras = useMemo(() => {
    const out = []; lesson.sentences.forEach((s, i) => { (out[s.p] = out[s.p] || []).push(i); }); return out;
  }, [lesson.n]);

  return (
    <div className="app-screen">
      <div className="topbar">
        <button className="iconbtn" onClick={back}><IBack /></button>
        <div className="pill listen"><span className="dot" />整篇播放 · L{lesson.n}</div>
        <div className="pill" style={{ padding: '8px 10px' }}>{acc === 'BrE' ? '英音' : '美音'}</div>
      </div>
      <div className="listen-tools">
        <div className="seg">
          {[['en', '英文'], ['enzh', '中英对照'], ['hide', '盲听']].map(([k, l]) => (
            <button key={k} className={'opt' + (mode === k ? ' active' : '')} onClick={() => setText(k)}>{l}</button>
          ))}
        </div>
      </div>
      <div className="pane" style={{ padding: 0 }}>
        <div className={'reader' + (mode === 'hide' ? ' hide-en' : '')} ref={readerRef}>
          <div className="question" style={{ marginTop: 0, marginBottom: 18 }}><span className="q-label">听前问题</span>{lesson.question}</div>
          {paras.map((ids, pi) => (
            <div className="para" key={pi}>
              {mode === 'enzh'
                ? ids.map(i => (
                    <React.Fragment key={i}>
                      <span data-i={i} className={'sent' + (i === active ? ' active' : '') + (lesson.sentences[i].t[acc] ? '' : ' noaudio')}
                        title={lesson.sentences[i].t[acc] ? undefined : '这段录音里没有这一句'} onClick={() => seekSentence(i)}>{lesson.sentences[i].en}</span>{' '}
                      {zhAfter[i] && <div className="zh-line">{zhAfter[i]}</div>}
                    </React.Fragment>
                  ))
                : ids.map(i => (
                    <React.Fragment key={i}>
                      <span data-i={i} className={'sent' + (i === active ? ' active' : '') + (lesson.sentences[i].t[acc] ? '' : ' noaudio')}
                        title={lesson.sentences[i].t[acc] ? undefined : '这段录音里没有这一句'} onClick={() => seekSentence(i)}>{lesson.sentences[i].en}</span>{' '}
                    </React.Fragment>
                  ))}
            </div>
          ))}
          {mode === 'hide' && <div className="hint">盲听模式：文字被遮住了，高亮块显示当前读到哪里。点任意一块可以从那里开始播放。</div>}
        </div>
      </div>
      <div className="player">
        <div className="scrub">
          <span>{fmt(t)}</span>
          <input type="range" min={0} max={a.duration || 0} step={0.1} value={t}
            onChange={e => { audio.a.currentTime = Number(e.target.value); }} />
          <span>{fmt(a.duration)}</span>
        </div>
        <div className="controls">
          <button className="ctrl text" onClick={cycleRate}>{rate}×</button>
          <button className="ctrl" onClick={() => seekSentence(active - 1, -1)} title="上一句"><IPrev /></button>
          <button className="ctrl big" onClick={toggle}>{a.paused ? <IPlay size={26} /> : <IPause size={26} />}</button>
          <button className="ctrl" onClick={() => seekSentence(active + 1)} title="下一句"><INext /></button>
          <button className="ctrl text" onClick={() => { audio.pause(); setFinished(true); }}>听完</button>
        </div>
      </div>
      {finished && (
        <div className="sheet-backdrop" onClick={() => setFinished(false)}>
          <div className="sheet" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h2>听完了，接下来练什么？</h2>
            <p>{lesson.question}</p>
            <div className="btn-row" style={{ marginTop: 18 }}>
              <button className="btn" onClick={() => go({ name: 'dict', n: lesson.n }, true)}>开始听写</button>
              <button className="btn accent" onClick={() => go({ name: 'trans', n: lesson.n }, true)}>开始中译英</button>
            </div>
            <button className="link-btn" onClick={() => { setFinished(false); audio.playFrom(0, rate); }}>再听一遍</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Dictation ─────────────────────────────────────── */
// items: [{ n, i }]  (lesson number + sentence index)
// Playback: the big button pauses / continues mid-sentence. In 逐段 mode each press plays
// the next clause and stops, so long sentences can be written piece by piece.
function Dictation({ lessons, items, st, setSt, title, onDone, back }) {
  const startAt = useMemo(() => {
    if (items.review) return 0;
    const k = items.findIndex(it => (st.lessons[it.n]?.dict || {})[it.i] == null);
    return k < 0 ? 0 : k;
  }, []);
  const [cur, setCur] = useState(startAt);
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [slow, setSlow] = useState(st.settings.dictRate < 1);
  const [stepMode, setStepMode] = useState(st.settings.dictStep !== false);
  const [step, setStep] = useState(0);          // next clause to play in 逐段 mode
  const [playingChunk, setPlayingChunk] = useState(null);
  const [results, setResults] = useState([]);
  const taRef = useRef(null);
  const rangeRef = useRef(null);                // last range played: [start, end, chunkIdx]
  const a = useAudioState();

  const it = items[cur];
  const lesson = lessons.find(l => l.n === it.n);
  const prefAcc = accentFor(lesson, st.settings.accent);
  const acc = sentAcc(lesson, it.i, st.settings.accent) || prefAcc;
  const sent = lesson.sentences[it.i];
  const chunks = sent.chunks?.[acc] || [];
  const stepping = stepMode && chunks.length > 1;
  const rate = slow ? 0.75 : 1;

  const playRange = (s, e, chunkIdx = null, onEnd) => {
    audio.load(audioSrc(lesson, acc));
    rangeRef.current = [s, e, chunkIdx];
    setPlayingChunk(chunkIdx);
    audio.playRange(s, e, rate, () => { setPlayingChunk(null); onEnd && onEnd(); });
  };
  const playChunk = k => playRange(chunks[k][0], chunks[k][1], k, () => setStep((k + 1) % chunks.length));
  const playWhole = () => { const [s, e] = sent.t[acc]; playRange(s, e, null); };

  // Main button: pause ↔ continue; when nothing is mid-way, play the next clause (or the whole sentence).
  const toggle = () => {
    if (!a.paused) { audio.hold(); return; }
    if (audio.inRange) { audio.a.playbackRate = rate; audio.resume(); return; }
    stepping ? playChunk(step) : playWhole();
  };
  const restart = () => { if (stepping) { setStep(0); playChunk(0); } else playWhole(); };
  const rewind = (sec = 2) => {
    const r = rangeRef.current;
    if (!r) return restart();
    if (audio.inRange) {
      audio.a.currentTime = Math.max(sent.t[acc][0], audio.a.currentTime - sec);
      if (a.paused) { audio.a.playbackRate = rate; audio.resume(); }
    } else {
      const end = r[1];
      audio.load(audioSrc(lesson, acc));
      setPlayingChunk(r[2]);
      audio.playRange(Math.max(sent.t[acc][0], end - sec - 0.3), end, rate, () => setPlayingChunk(null));
    }
  };

  useEffect(() => {
    setText(''); setResult(null); setStep(0); rangeRef.current = null;
    audio.pause();
    taRef.current?.focus();
    if (st.settings.autoplay) {
      const id = setTimeout(() => (stepping ? playChunk(0) : playWhole()), 250);
      return () => clearTimeout(id);
    }
  }, [cur]);
  useEffect(() => () => audio.pause(), []);

  const setMode = on => {
    setStepMode(on); setStep(0); audio.pause(); setPlayingChunk(null);
    setSt(s => ({ ...s, settings: { ...s.settings, dictStep: on } }));
  };

  const check = () => {
    if (result) return;
    const r = NCE.diffWords(sent.en, text);
    setResult(r);
    setResults(rs => [...rs.filter(x => x.n !== it.n || x.i !== it.i), { ...it, score: r.score }]);
    setSt(s => {
      const lp = s.lessons[it.n] || {};
      const best = Math.max(r.score, (lp.dict || {})[it.i] ?? 0);
      const review = { ...s.review };
      const key = `d:${it.n}:${it.i}`;
      if (r.score >= 0.999) delete review[key];
      else review[key] = { kind: 'dict', n: it.n, idx: it.i, at: Date.now() };
      return { ...s, last: items.review ? s.last : { n: it.n, mode: 'dict' }, review,
        lessons: { ...s.lessons, [it.n]: { ...lp, dict: { ...(lp.dict || {}), [it.i]: best } } } };
    });
  };
  // 看完答案再听写一遍同一句：清空、重新判分（错句本按这次结果更新）
  const redo = () => {
    audio.pause(); setText(''); setResult(null); setStep(0); setPlayingChunk(null); rangeRef.current = null;
    setTimeout(() => taRef.current?.focus(), 0);
    if (st.settings.autoplay) setTimeout(() => (stepping ? playChunk(0) : playWhole()), 250);
  };
  const next = () => {
    audio.pause();
    if (cur + 1 >= items.length) onDone(results);
    else setCur(cur + 1);
  };

  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Tab') { e.preventDefault(); e.shiftKey ? rewind() : toggle(); }
      else if (result && (e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey) { e.preventDefault(); redo(); }
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); result ? next() : (text.trim() ? check() : toggle()); }
      else if (e.altKey && /^Digit[1-9]$/.test(e.code)) {
        const k = Number(e.code.slice(5)) - 1; if (chunks[k]) { e.preventDefault(); setStep(k); playChunk(k); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const isPlaying = !a.paused;
  const held = a.paused && audio.inRange;
  const mainLabel = isPlaying ? '暂停' : held ? '继续' : stepping ? `播放第 ${step + 1} 段` : '播放整句';
  return (
    <div className="app-screen">
      <div className="topbar">
        <button className="iconbtn" onClick={back}><IClose /></button>
        <div className="pill"><span className="dot" />{title}</div>
        <div className="pill">{cur + 1} / {items.length}</div>
      </div>
      <div className="progress-line"><span style={{ width: pct(cur + (result ? 1 : 0), items.length) + '%' }} /></div>
      <div className="pane" style={{ padding: 0 }}>
        <div className="practice">
          <div className="card">
            <div className="card-top">
              <div className="card-kicker">L{it.n} · 第 {it.i + 1} 句 · {NCE.tokens(sent.en).length} 词{acc !== prefAcc ? ` · ${prefAcc === 'BrE' ? '英音' : '美音'}录音缺这句，改用${acc === 'BrE' ? '英音' : '美音'}` : ''}</div>
              {result && <span className={'score-tag ' + scoreClass(result.score)}>{Math.round(result.score * 100)}%</span>}
            </div>

            {chunks.length > 1 && (
              <div className="seg" style={{ marginBottom: 14 }}>
                <button className={'opt' + (stepMode ? ' active' : '')} onClick={() => setMode(true)}>逐段播放 · {chunks.length} 段</button>
                <button className={'opt' + (!stepMode ? ' active' : '')} onClick={() => setMode(false)}>整句播放</button>
              </div>
            )}

            <div className="audio-row">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <button className={'play-big' + (isPlaying ? ' playing' : '')} onClick={toggle}>
                  {isPlaying ? <IPause size={28} /> : <IPlay size={28} />}
                </button>
                <span className="play-label">{mainLabel}</span>
              </div>
              <div className="audio-side">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="soft-btn" onClick={() => rewind(2)}>↺ 退 2 秒</button>
                  <button className="soft-btn" onClick={restart}><span style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}><IReplay /> 从头</span></button>
                  <button className={'soft-btn' + (slow ? ' on' : '')} onClick={() => { setSlow(!slow); setSt(s => ({ ...s, settings: { ...s.settings, dictRate: slow ? 1 : 0.75 } })); }}>
                    {slow ? '慢速 0.75×' : '1×'}
                  </button>
                </div>
                {chunks.length > 1 && (
                  <div className="chunks">
                    {chunks.map((c, k) => (
                      <button key={k}
                        className={'chunk-btn' + (playingChunk === k ? (isPlaying ? ' playing' : ' held') : '') + (stepping && playingChunk == null && step === k ? ' next' : '')}
                        onClick={() => { setStep(k); playChunk(k); }}>{k + 1}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {!result ? (
              <textarea ref={taRef} className="answer" value={text} onChange={e => setText(e.target.value)}
                placeholder={stepping ? '听一段，写一段。写完按 Tab 播下一段…' : '听到什么就打什么，按 Tab 随时暂停 / 继续…'}
                autoCapitalize="sentences" autoCorrect="off" spellCheck={false} />
            ) : (
              <div style={{ marginTop: 18 }}>
                <DiffView result={result} />
                {lesson.groups.find(g => g.en.includes(it.i)) && (
                  <div className="hint" style={{ fontSize: 14, color: 'var(--ink-soft)' }}>{lesson.groups.find(g => g.en.includes(it.i)).zh}</div>
                )}
              </div>
            )}

            <div className="btn-row">
              {!result ? (
                <button className="btn" onClick={check} disabled={!text.trim()}>对答案</button>
              ) : (
                <>
                  <button className="btn ghost" onClick={playWhole}>再听整句</button>
                  <button className="btn ghost" onClick={redo}>重新听写</button>
                  <button className="btn" onClick={next}>{cur + 1 >= items.length ? '完成' : '下一句'}</button>
                </>
              )}
            </div>
            {!result && <button className="link-btn" onClick={() => { setText(''); check(); }}>听不出来，直接看答案</button>}
            <div className="hint">
              <kbd>Tab</kbd> 暂停 / 继续{stepping ? ' / 下一段' : ''} · <kbd>Shift</kbd>+<kbd>Tab</kbd> 退 2 秒 · <kbd>Enter</kbd> 对答案 / 下一句{result ? <> · <kbd>R</kbd> 重新听写</> : null}
              {chunks.length > 1 ? <> · <kbd>Alt</kbd>+<kbd>1</kbd>… 第几段</> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function DiffView({ result }) {
  return (
    <>
      <div className="diff">
        {result.parts.map((p, k) => {
          if (p.type === 'ok') return <span key={k} className="w ok">{p.word} </span>;
          if (p.type === 'bad') return <span key={k}><span className="w bad"><s>{p.got}</s>{p.word}</span> </span>;
          if (p.type === 'miss') return <span key={k}><span className="w miss">{p.word}</span> </span>;
          return <span key={k}><span className="w extra">{p.got}</span> </span>;
        })}
      </div>
      <div className="legend">
        <span><i style={{ background: 'var(--keep)' }} />对</span>
        <span><i style={{ background: 'var(--forgot)' }} />写错（划掉的是你写的）</span>
        <span><i style={{ background: 'var(--brand)' }} />漏掉</span>
        <span><i style={{ background: 'var(--ink-faint)' }} />多写</span>
      </div>
    </>
  );
}

/* ── 中译英 ─────────────────────────────────────────── */
// items: [{ n, g }]  (lesson number + group index)
// Each card: Chinese prompt → write English → 批改 shows the original with a word diff
// → 重写 hides it again so the sentence can be rewritten from memory. Swipe / ← → to move.
/* ── Voice: speech recognition (manual start/stop, auto-reconnect) + throwaway recording ── */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const CAN_REC = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
// 手机上麦克风同一时间只能给一个用：录音占着麦克风时语音识别收不到声音。
// 所以手机上「说英文」只做识别，录音另外用「跟读录音」按钮。
// 安卓 Chrome 的连续识别会重复出词，手机上改成一句一段、结束后自动接上。
const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
function useVoice(lang) {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState('');
  const r = useRef({});
  const kill = x => {
    x.want = false;
    try { x.rec && x.rec.abort(); } catch (e) {}
    try { x.mr && x.mr.state === 'recording' && x.mr.stop(); } catch (e) {}
    x.stream && x.stream.getTracks().forEach(t => t.stop());
  };
  useEffect(() => () => kill(r.current), []);
  const listen = x => {
    const rec = x.rec = new SR();
    rec.lang = lang; rec.continuous = !MOBILE; rec.interimResults = true;
    x.cur = '';
    rec.onresult = e => {
      let fin = '', interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += t + ' '; else interim += t;
      }
      x.cur = fin;
      x.onText((x.base + x.done + fin + interim).replace(/\s+/g, ' ').trimStart());
    };
    rec.onerror = e => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      x.noSR = true;
      setNote({ 'not-allowed': '浏览器没允许语音识别，这次只录了音', 'service-not-allowed': '浏览器没允许语音识别，这次只录了音',
        network: '语音识别需要联网，这次只录了音', 'audio-capture': '麦克风被占用，语音识别没启动' }[e.error] || '语音识别出错：' + e.error);
    };
    // Chrome ends a session after a long silence or ~1 min; keep going until the user presses 结束
    rec.onend = () => {
      x.done += x.cur; x.cur = '';
      if (x.want && !x.noSR) { try { listen(x); } catch (e) {} }
    };
    rec.start();
  };
  // mode: 'speak' = 识别（电脑上同时录音）；'record' = 只录音
  const [mode, setMode] = useState(null);
  const start = async (base, onText, onRec, m = 'speak') => {
    kill(r.current);
    const x = r.current = { want: true, base: base.trim() ? base.trim() + ' ' : '', done: '', cur: '', onText, chunks: [] };
    setNote(''); setOn(true); setMode(m);
    const recognize = m === 'speak' && !!SR;
    if (CAN_REC && (m === 'record' || !MOBILE || !SR)) {
      try {
        x.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (!x.want) { x.stream.getTracks().forEach(t => t.stop()); return; }
        const mr = x.mr = new MediaRecorder(x.stream);
        mr.ondataavailable = e => { if (e.data.size) x.chunks.push(e.data); };
        mr.onstop = () => {
          if (x.chunks.length) onRec(URL.createObjectURL(new Blob(x.chunks, { type: mr.mimeType || 'audio/webm' })));
          x.stream.getTracks().forEach(t => t.stop());
        };
        mr.start();
      } catch (e) {
        if (!recognize) { setNote('没有拿到麦克风权限'); setOn(false); x.want = false; return; }
      }
    }
    if (recognize) { try { listen(x); } catch (e) { setNote('语音识别启动失败'); } }
    else if (m === 'speak') setNote('这个浏览器不支持语音识别（可用 Chrome / Edge / Safari），这次只录音');
  };
  const stop = () => {
    const x = r.current; x.want = false;
    try { x.rec && x.rec.stop(); } catch (e) {}
    try { x.mr && x.mr.state === 'recording' && x.mr.stop(); } catch (e) {}
    setOn(false);
  };
  return { on, mode, note, start, stop, supported: !!SR || CAN_REC, canRec: CAN_REC };
}
const IMic = ({ size = 18 }) => <Svg size={size} sw={2.2}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></Svg>;

function Translate({ lessons, items, st, setSt, title, onDone, back }) {
  const bestOf = it => transScore((st.lessons[it.n]?.trans || {})[it.g]);
  const startAt = useMemo(() => {
    if (items.review) return 0;
    const k = items.findIndex(it => bestOf(it) == null);
    return k < 0 ? 0 : k;
  }, []);
  const [cur, setCur] = useState(startAt);
  // per-card session state: { text, result, attempts: [score...] }
  const [cards, setCards] = useState({});
  const [drag, setDrag] = useState(0);
  const [anim, setAnim] = useState('');
  const taRef = useRef(null);
  const dragRef = useRef(null);
  const stripRef = useRef(null);
  const a = useAudioState();

  const it = items[cur];
  const lesson = lessons.find(l => l.n === it.n);
  const group = lesson.groups[it.g];
  const english = group.en.map(i => lesson.sentences[i].en).join(' ');
  // 直译：按英文语序的中文（逐句），意译：原网站的参考译文
  const literal = group.en.map(i => lesson.sentences[i].zl).filter(Boolean).join('');
  const zhMode = st.settings.zhMode === 'free' || !literal ? 'free' : 'literal';
  const setZhMode = m => setSt(s => ({ ...s, settings: { ...s.settings, zhMode: m } }));
  const BLANK = { text: '', result: null, attempts: [], rec: null };
  const card = cards[cur] || BLANK;
  const patchCard = (k, patch) => setCards(c => ({ ...c, [k]: { ...BLANK, ...c[k], ...patch } }));
  const setCard = patch => patchCard(cur, patch);
  const voice = useVoice(st.settings.accent === 'AmE' ? 'en-US' : 'en-GB');
  const mine = useRef(null);
  if (!mine.current) mine.current = new Audio();
  const [minePlaying, setMinePlaying] = useState(false);
  useEffect(() => {
    const m = mine.current, on = () => setMinePlaying(true), off = () => setMinePlaying(false);
    m.addEventListener('play', on); m.addEventListener('pause', off); m.addEventListener('ended', off);
    return () => { m.pause(); m.removeEventListener('play', on); m.removeEventListener('pause', off); m.removeEventListener('ended', off); };
  }, []);
  // 录音只留在内存里：离开页面就释放
  const urls = useRef([]);
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), []);
  const stopMine = () => mine.current.pause();
  const playEn = onEnd => {
    stopMine();
    const p = groupPlay(lesson, it.g, st.settings.accent); if (!p) return;
    audio.load(audioSrc(lesson, p.acc)); audio.playRange(p.range[0], p.range[1], 1, onEnd);
  };
  const playMine = () => {
    if (!card.rec) return;
    audio.pause();
    const m = mine.current;
    if (!m.paused) { m.pause(); return; }
    if (m.src !== card.rec) m.src = card.rec;
    m.currentTime = 0; m.play().catch(() => {});
  };
  const compare = () => { playEn(() => setTimeout(playMine, 350)); };
  const toggleMic = (m = 'speak') => {
    if (voice.on) { voice.stop(); return; }
    audio.pause(); stopMine();
    const k = cur;
    voice.start(m === 'speak' ? card.text : '', m === 'speak' ? (text => patchCard(k, { text })) : (() => {}), url => {
      urls.current.push(url);
      setCards(c => { const old = c[k]?.rec; if (old) { URL.revokeObjectURL(old); } return { ...c, [k]: { ...BLANK, ...c[k], rec: url } }; });
    }, m);
  };

  useEffect(() => {
    audio.pause(); stopMine(); voice.on && voice.stop();
    if (!card.result) setTimeout(() => taRef.current?.focus(), 50);
    stripRef.current?.querySelector('.dot-btn.cur')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [cur]);
  useEffect(() => () => audio.pause(), []);

  const go = (k, dir) => {
    if (k < 0 || k >= items.length || k === cur) return;
    setAnim(dir > 0 ? 'in-right' : 'in-left');
    setCur(k);
    setTimeout(() => setAnim(''), 260);
  };

  const grade = () => {
    if (voice.on) voice.stop();
    if (!card.text.trim() || card.result) return;
    const r = NCE.diffWords(english, card.text);
    setCard({ result: r, attempts: [...card.attempts, r.score] });
    if (st.settings.autoplay) playEn();
    setSt(s => {
      const lp = s.lessons[it.n] || {};
      const prev = transScore((lp.trans || {})[it.g]) ?? 0;
      const best = Math.max(prev, r.score);
      const review = { ...s.review };
      const key = `t:${it.n}:${it.g}`;
      if (r.score >= 0.95) delete review[key];
      else review[key] = { kind: 'trans', n: it.n, idx: it.g, at: Date.now() };
      return { ...s, last: items.review ? s.last : { n: it.n, mode: 'trans' }, review,
        lessons: { ...s.lessons, [it.n]: { ...lp, trans: { ...(lp.trans || {}), [it.g]: best } } } };
    });
  };
  const rewrite = () => { voice.on && voice.stop(); audio.pause(); stopMine(); setCard({ text: '', result: null, rec: null }); setTimeout(() => taRef.current?.focus(), 30); };
  const edit = () => { voice.on && voice.stop(); audio.pause(); stopMine(); setCard({ result: null }); setTimeout(() => taRef.current?.focus(), 30); };
  const finish = () => {
    audio.pause(); stopMine(); voice.on && voice.stop();
    onDone(items.map((x, k) => {
      const s = cards[k]?.attempts?.length ? Math.max(...cards[k].attempts) : null;
      return { ...x, score: s };
    }).filter(r => r.score != null));
  };

  useEffect(() => {
    const onKey = e => {
      const typing = e.target.tagName === 'TEXTAREA';
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!card.result) grade(); else rewrite();
      } else if (e.key === 'Tab') { e.preventDefault(); if (card.result) playEn(); }
      else if (e.altKey && e.code === 'KeyM') { e.preventDefault(); if (!card.result) toggleMic(); }
      else if (!typing || e.altKey) {
        if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1, 1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1, -1); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // swipe: drag horizontally anywhere on the card except text fields / buttons
  const onPointerDown = e => {
    if (e.target.closest('textarea, button, input')) return;
    dragRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId, active: false };
  };
  const onPointerMove = e => {
    const d = dragRef.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.active && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { d.active = true; e.currentTarget.setPointerCapture(d.id); }
    if (d.active) setDrag(dx);
  };
  const onPointerUp = () => {
    const d = dragRef.current; dragRef.current = null;
    if (!d?.active) return;
    if (drag < -70) go(cur + 1, 1); else if (drag > 70) go(cur - 1, -1);
    setDrag(0);
  };

  const done = items.filter((x, k) => (cards[k]?.attempts?.length || 0) > 0).length;
  return (
    <div className="app-screen">
      <div className="topbar">
        <button className="iconbtn" onClick={back}><IClose /></button>
        <div className="pill trans"><span className="dot" />{title}</div>
        <button className="pill" style={{ cursor: 'pointer' }} onClick={finish} disabled={!done}>完成 {done}/{items.length}</button>
      </div>

      <div className="dot-strip" ref={stripRef}>
        {items.map((x, k) => {
          const sess = cards[k]?.attempts;
          const s = sess?.length ? Math.max(...sess) : bestOf(x);
          const cls = s == null ? '' : s >= 0.95 ? ' good' : s >= 0.7 ? ' mid' : ' low';
          return <button key={k} className={'dot-btn' + cls + (k === cur ? ' cur' : '')} onClick={() => go(k, k > cur ? 1 : -1)}>{items.review ? `${x.n}·${x.g + 1}` : k + 1}</button>;
        })}
      </div>

      <div className="pane" style={{ padding: 0 }}>
        <div className="practice">
          <div className={'card swipe ' + anim}
            style={{ transform: drag ? `translateX(${drag}px) rotate(${drag / 40}deg)` : undefined, transition: drag ? 'none' : undefined }}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            <div className="card-top">
              <div className="card-kicker">L{it.n} · 第 {it.g + 1} 组 · {group.en.length} 句英文</div>
              <div style={{ display: 'flex', gap: 4 }}>
                {card.attempts.map((s, k) => <span key={k} className={'score-tag small ' + scoreClass(s)}>{Math.round(s * 100)}</span>)}
              </div>
            </div>
            {literal && (
              <div className="seg zh-toggle">
                <button className={'opt' + (zhMode === 'literal' ? ' active' : '')} onClick={() => setZhMode('literal')}>直译</button>
                <button className={'opt' + (zhMode === 'free' ? ' active' : '')} onClick={() => setZhMode('free')}>意译</button>
              </div>
            )}
            <div className="zh-prompt">{zhMode === 'literal' ? literal : group.zh}</div>

            {!card.result ? (
              <>
                <textarea ref={taRef} autoFocus className={'answer' + (voice.on ? ' listening' : '')} value={card.text} readOnly={voice.on}
                  onChange={e => setCard({ text: e.target.value })}
                  placeholder={voice.on ? '在听…说完按「结束」' : card.attempts.length ? `第 ${card.attempts.length + 1} 次，凭记忆再写一遍或说一遍…` : '写出英文，或按 🎙 说出来…'}
                  autoCapitalize="sentences" autoCorrect="off" spellCheck={false} />
                {voice.supported && (
                  <div className="voice-row">
                    <button className={'mic-btn' + (voice.on ? ' on' : '')} onClick={() => toggleMic('speak')}>
                      {voice.on ? <><span className="rec-dot" /> 结束</> : <><IMic /> {card.text.trim() ? '接着说' : '说英文'}</>}
                    </button>
                    {card.rec && !voice.on && (
                      <button className={'soft-btn' + (minePlaying ? ' on' : '')} onClick={playMine}>{minePlaying ? '■ 停' : '▶ 我的录音'}</button>
                    )}
                    <span className="voice-note">{voice.on ? '停顿多久都不会断，说完按结束' : voice.note || (MOBILE && !card.rec ? '批改后可以跟读录音，和原声对比' : '')}</span>
                  </div>
                )}
                <div className="btn-row">
                  <button className="btn accent" onClick={grade} disabled={!card.text.trim()}>批改</button>
                </div>
                <div className="hint"><kbd>Enter</kbd> 批改 · <kbd>Alt</kbd>+<kbd>M</kbd> 开始 / 结束说 · <kbd>Alt</kbd>+<kbd>←</kbd>/<kbd>→</kbd> 换句（不在输入框时直接按 ←/→，或左右滑动卡片）</div>
              </>
            ) : (
              <div className="reveal">
                <div className="card-kicker" style={{ marginBottom: 8 }}>
                  批改 · <span className={'score-tag small ' + scoreClass(card.result.score)}>{Math.round(card.result.score * 100)}%</span>
                </div>
                <DiffView result={card.result} />
                <div className="card-kicker" style={{ margin: '16px 0 6px' }}>原文</div>
                <div className="en">{english}</div>
                <div className="audio-row" style={{ marginTop: 12, flexWrap: 'wrap', gap: 8 }}>
                  <button className="soft-btn" onClick={() => (a.paused ? playEn() : audio.pause())}>
                    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>{a.paused ? <IPlay size={14} /> : <IPause size={14} />} 原声</span>
                  </button>
                  {voice.canRec && (
                    <button className={'mic-btn small' + (voice.on ? ' on' : '')} onClick={() => toggleMic('record')}>
                      {voice.on ? <><span className="rec-dot" /> 结束录音</> : <><IMic size={15} /> {card.rec ? '重录' : '跟读录音'}</>}
                    </button>
                  )}
                  {card.rec && !voice.on && <>
                    <button className={'soft-btn' + (minePlaying ? ' on' : '')} onClick={playMine}>{minePlaying ? '■ 停' : '▶ 我的录音'}</button>
                    <button className="soft-btn" onClick={compare}>⇄ 原声→我的</button>
                  </>}
                </div>
                <div className="btn-row">
                  <button className="btn ghost" onClick={edit}>在原答案上改</button>
                  <button className="btn accent" onClick={rewrite}>重写一遍</button>
                </div>
                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button className="btn ghost" disabled={cur === 0} onClick={() => go(cur - 1, -1)}>‹ 上一句</button>
                  <button className="btn" onClick={() => (cur + 1 < items.length ? go(cur + 1, 1) : finish())}>{cur + 1 < items.length ? '下一句 ›' : '完成'}</button>
                </div>
                <div className="hint"><kbd>Enter</kbd> 重写 · <kbd>Tab</kbd> 再听原声 · <kbd>←</kbd>/<kbd>→</kbd> 换句</div>
              </div>
            )}
          </div>
          <div className="swipe-nav">
            <button className="iconbtn" disabled={cur === 0} onClick={() => go(cur - 1, -1)}><IBack /></button>
            <span>{cur + 1} / {items.length} · 左右滑动换句</span>
            <button className="iconbtn" disabled={cur + 1 >= items.length} onClick={() => go(cur + 1, 1)} style={{ transform: 'scaleX(-1)' }}><IBack /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

// trans progress used to be 'ok' | 'again'; now it is the best score (0..1).
function transScore(v) {
  if (v == null) return null;
  if (v === 'ok') return 1;
  if (v === 'again') return 0;
  return v;
}

/* ── Done ──────────────────────────────────────────── */
function Done({ kind, results, lessons, lessonN, go, retry, back }) {
  const isDict = kind === 'dict';
  const good = results.filter(r => r.score >= 0.95).length;
  const wrong = results.filter(r => r.score < 0.95);
  const score = pct(good, results.length);
  const R = 64, C = 2 * Math.PI * R;
  const textOf = r => {
    const l = lessons.find(x => x.n === r.n);
    return isDict ? { en: l.sentences[r.i].en } : { zh: l.groups[r.g].zh, en: l.groups[r.g].en.map(i => l.sentences[i].en).join(' ') };
  };
  return (
    <div className="app-screen">
      <div className="topbar">
        <button className="iconbtn" onClick={back}><IClose /></button>
        <div className={'pill' + (isDict ? '' : ' trans')}><span className="dot" />{isDict ? '听写' : '中译英'} · 完成</div>
        <div style={{ width: 38 }} />
      </div>
      <div className="pane">
        <div className="done">
          <div className="ring">
            <svg width="150" height="150">
              <circle cx="75" cy="75" r={R} fill="none" stroke="var(--paper)" strokeWidth="12" />
              <circle cx="75" cy="75" r={R} fill="none" stroke={isDict ? 'var(--brand)' : 'var(--accent)'} strokeWidth="12" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - score / 100)} />
            </svg>
            <div className="val">{score}%</div>
          </div>
          <h2>{score >= 90 ? '太棒了！' : score >= 60 ? '不错，继续保持' : '坚持下来就是进步'}</h2>
          <div className="sub">{results.length} {isDict ? '句' : '组'}里 {good} 个全对，{wrong.length} 个已放进错句本</div>

          <div className="btn-row" style={{ marginTop: 22 }}>
            {wrong.length > 0 && <button className="btn" onClick={() => retry(wrong)}>重练错的 {wrong.length} 个</button>}
            {lessonN != null && (
              <button className={'btn ' + (isDict ? 'accent' : '')} onClick={() => go({ name: isDict ? 'trans' : 'dict', n: lessonN }, true)}>
                换成{isDict ? '中译英' : '听写'}
              </button>
            )}
          </div>
          <button className="link-btn" onClick={back}>{lessonN != null ? '回到课文' : '返回'}</button>

          {wrong.length > 0 && (
            <div className="wrong-list">
              <div className="section-h"><h3>这次没过的</h3></div>
              {wrong.map((r, k) => { const t = textOf(r); return (
                <div className="wrong-item" key={k}>
                  {t.zh && <div className="zh">{t.zh}</div>}
                  {t.en}
                  {<span className={'score-tag ' + scoreClass(r.score)} style={{ marginLeft: 8, fontFamily: 'var(--font-ui)' }}>{Math.round(r.score * 100)}%</span>}
                </div>
              ); })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Review (错句本) ───────────────────────────────── */
function Review({ lessons, st, setSt, start, back }) {
  const all = Object.entries(st.review).sort((a, b) => a[1].n - b[1].n || a[1].idx - b[1].idx);
  const dict = all.filter(([, v]) => v.kind === 'dict');
  const trans = all.filter(([, v]) => v.kind === 'trans');
  const remove = key => setSt(s => { const r = { ...s.review }; delete r[key]; return { ...s, review: r }; });
  const lessonOf = n => lessons.find(l => l.n === n);
  return (
    <div className="app-screen">
      <div className="topbar">
        <button className="iconbtn" onClick={back}><IBack /></button>
        <div className="pill"><span className="dot" style={{ background: 'var(--forgot)' }} />错句本</div>
        <div style={{ width: 38 }} />
      </div>
      <div className="pane">
        {!all.length && <div className="empty">还没有错句。<br />听写或中译英没有全对的句子会自动出现在这里。</div>}
        {all.length > 0 && (
          <div className="btn-row" style={{ marginTop: 4 }}>
            <button className="btn" disabled={!dict.length} onClick={() => start('dict', dict.map(([, v]) => ({ n: v.n, i: v.idx })))}>复习听写 · {dict.length}</button>
            <button className="btn accent" disabled={!trans.length} onClick={() => start('trans', trans.map(([, v]) => ({ n: v.n, g: v.idx })))}>复习中译英 · {trans.length}</button>
          </div>
        )}
        {[['听写', dict], ['中译英', trans]].map(([label, list]) => list.length > 0 && (
          <React.Fragment key={label}>
            <div className="section-h"><h3>{label}</h3><span className="aside">复习全对后自动移出</span></div>
            {list.map(([key, v]) => {
              const l = lessonOf(v.n);
              const en = v.kind === 'dict' ? l.sentences[v.idx].en : l.groups[v.idx].en.map(i => l.sentences[i].en).join(' ');
              return (
                <div className="review-item" key={key}>
                  <div className="txt">
                    <div className="kind">L{v.n} · {Math.round((v.kind === 'dict' ? ((st.lessons[v.n]?.dict || {})[v.idx] || 0) : (transScore((st.lessons[v.n]?.trans || {})[v.idx]) || 0)) * 100)}%</div>
                    {v.kind === 'trans' && <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--ink-soft)' }}>{l.groups[v.idx].zh}</div>}
                    {en}
                  </div>
                  <button className="x-btn" onClick={() => remove(key)} title="移出错句本">×</button>
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

/* ── Settings ──────────────────────────────────────── */
function Settings({ st, setSt, back }) {
  const set = (k, v) => setSt(s => ({ ...s, settings: { ...s.settings, [k]: v } }));
  const S = st.settings;
  const exportData = () => {
    const blob = new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' });
    const u = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = u; a.download = 'nce4-progress.json'; a.click(); URL.revokeObjectURL(u);
  };
  return (
    <div className="app-screen">
      <div className="topbar">
        <button className="iconbtn" onClick={back}><IBack /></button>
        <div className="pill">设置</div>
        <div style={{ width: 38 }} />
      </div>
      <div className="pane">
        <div className="setting">
          <div className="lbl">发音</div>
          <div className="seg">
            <button className={'opt' + (S.accent === 'BrE' ? ' active' : '')} onClick={() => set('accent', 'BrE')}>英音</button>
            <button className={'opt' + (S.accent === 'AmE' ? ' active' : '')} onClick={() => set('accent', 'AmE')}>美音</button>
          </div>
          <div className="desc">第 26 课只有英音。</div>
        </div>
        <div className="setting">
          <div className="lbl">听写默认速度</div>
          <div className="seg">
            <button className={'opt' + (S.dictRate === 1 ? ' active' : '')} onClick={() => set('dictRate', 1)}>正常</button>
            <button className={'opt' + (S.dictRate < 1 ? ' active' : '')} onClick={() => set('dictRate', 0.75)}>慢速 0.75×</button>
          </div>
        </div>
        <div className="setting">
          <div className="lbl">自动播放</div>
          <div className="seg">
            <button className={'opt' + (S.autoplay ? ' active' : '')} onClick={() => set('autoplay', true)}>开</button>
            <button className={'opt' + (!S.autoplay ? ' active' : '')} onClick={() => set('autoplay', false)}>关</button>
          </div>
          <div className="desc">听写换句、中译英看英文时自动播放原声。</div>
        </div>
        <div className="setting">
          <div className="lbl">学习记录</div>
          <div className="desc" style={{ marginTop: 0 }}>记录保存在这个浏览器里。换设备前可以先导出备份。</div>
          <div className="btn-row">
            <button className="btn ghost" onClick={exportData}>导出记录</button>
            <button className="btn ghost" onClick={() => { if (confirm('清空所有学习记录？这个操作不能撤销。')) setSt(s => ({ ...s, last: null, lessons: {}, review: {} })); }}>清空记录</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── App ───────────────────────────────────────────── */
function App() {
  const [lessons, setLessons] = useState(null);
  const [st, setStRaw] = useState(NCE.load);
  const [stack, setStack] = useState([{ name: 'home' }]);
  const setSt = useCallback(fn => setStRaw(s => { const n = typeof fn === 'function' ? fn(s) : fn; NCE.save(n); return n; }), []);

  useEffect(() => { fetch('data/lessons.json').then(r => r.json()).then(setLessons); }, []);

  const route = stack[stack.length - 1];
  // replace=true swaps the current screen (e.g. listen → dict) so "back" returns to the lesson hub.
  const go = (r, replace = false) => setStack(s => (replace ? [...s.slice(0, -1), r] : [...s, r]));
  const back = () => { audio.pause(); setStack(s => (s.length > 1 ? s.slice(0, -1) : s)); };

  if (!lessons) return <div className="app-root"><div className="empty">加载中…</div></div>;
  const lesson = route.n != null ? lessons.find(l => l.n === route.n) : null;

  const lessonItems = (kind, l) => kind === 'dict'
    ? l.sentences.map((_, i) => ({ n: l.n, i }))
    : l.groups.map((_, g) => ({ n: l.n, g }));
  const asReview = arr => Object.assign(arr.slice(), { review: true });
  const finish = (kind, n) => results => go({ name: 'done', kind, results, n }, true);

  let screen;
  switch (route.name) {
    case 'lesson': screen = <Lesson lesson={lesson} st={st} go={go} back={back} />; break;
    case 'listen': screen = <Listen key={'l' + lesson.n} lesson={lesson} st={st} setSt={setSt} go={go} back={back} />; break;
    case 'dict': {
      const items = route.items || lessonItems('dict', lesson);
      screen = <Dictation key={JSON.stringify(route)} lessons={lessons} items={items} st={st} setSt={setSt}
        title={route.items ? '听写复习' : `听写 · L${route.n}`} onDone={finish('dict', route.items ? null : route.n)} back={back} />;
      break;
    }
    case 'trans': {
      const items = route.items || lessonItems('trans', lesson);
      screen = <Translate key={JSON.stringify(route)} lessons={lessons} items={items} st={st} setSt={setSt}
        title={route.items ? '中译英复习' : `中译英 · L${route.n}`} onDone={finish('trans', route.items ? null : route.n)} back={back} />;
      break;
    }
    case 'done':
      screen = <Done kind={route.kind} results={route.results} lessons={lessons} lessonN={route.n} go={go} back={back}
        retry={wrong => go({ name: route.kind, n: route.n, items: asReview(wrong.map(w => route.kind === 'dict' ? { n: w.n, i: w.i } : { n: w.n, g: w.g })) }, true)} />;
      break;
    case 'review':
      screen = <Review lessons={lessons} st={st} setSt={setSt} back={back} start={(kind, items) => go({ name: kind, items: asReview(items) })} />;
      break;
    case 'settings': screen = <Settings st={st} setSt={setSt} back={back} />; break;
    default: screen = <Home lessons={lessons} st={st} go={go} />;
  }
  return <div className="app-root">{screen}</div>;
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
