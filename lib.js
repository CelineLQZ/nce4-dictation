// Non-UI helpers: persistence, word diff, audio engine.
(function () {
  /* ── Store ───────────────────────────────────────────
     nce4.v1 → {
       settings: { accent: 'BrE'|'AmE', dictRate: 1, autoplay: true, textMode: 'en' },
       last: { n, mode } | null,
       lessons: { [n]: { listened: 0, dict: { [i]: bestScore 0..1 }, trans: { [g]: 'ok'|'again' } } },
       review: { [key]: { kind: 'dict'|'trans', n, idx, at } }
     }                                                    */
  const KEY = 'nce4.v1';
  const DEFAULT = {
    settings: { accent: 'BrE', dictRate: 1, autoplay: true, textMode: 'en' },
    last: null, lessons: {}, review: {},
  };
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!raw) return structuredClone(DEFAULT);
      return { ...structuredClone(DEFAULT), ...raw, settings: { ...DEFAULT.settings, ...(raw.settings || {}) } };
    } catch (e) { return structuredClone(DEFAULT); }
  }
  function save(state) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  /* ── Words & diff ───────────────────────────────────── */
  function tokens(text) {
    // norm drops punctuation, so "5,000" and "5000" both match; raw keeps the original look.
    const cleaned = String(text)
      .replace(/[’‘`]/g, "'")
      .replace(/--|—|–|-/g, ' ');               // treat hyphens/dashes as spaces
    return cleaned.split(/\s+/).filter(Boolean).map(raw => ({
      raw,
      norm: raw.toLowerCase().replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, ''),
    })).filter(t => t.norm);
  }

  // Display tokens keep original punctuation & hyphenation of the reference.
  function diffWords(reference, answer) {
    const R = tokens(reference), H = tokens(answer);
    const n = R.length, m = H.length;
    const L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        L[i][j] = R[i].norm === H[j].norm ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const ops = [];
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && R[i].norm === H[j].norm) { ops.push({ t: 'eq', r: R[i], h: H[j] }); i++; j++; }
      else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { ops.push({ t: 'ins', h: H[j] }); j++; }
      else { ops.push({ t: 'del', r: R[i] }); i++; }
    }
    // Pair deletions with insertions between equal anchors → substitutions.
    const out = [];
    let dels = [], inss = [];
    const flush = () => {
      const k = Math.min(dels.length, inss.length);
      for (let x = 0; x < dels.length; x++) {
        if (x < k) out.push({ type: 'bad', word: dels[x].raw, got: inss[x].raw });
        else out.push({ type: 'miss', word: dels[x].raw });
      }
      for (let x = k; x < inss.length; x++) out.push({ type: 'extra', got: inss[x].raw });
      dels = []; inss = [];
    };
    for (const op of ops) {
      if (op.t === 'eq') { flush(); out.push({ type: 'ok', word: op.r.raw }); }
      else if (op.t === 'del') dels.push(op.r);
      else inss.push(op.h);
    }
    flush();
    const ok = out.filter(o => o.type === 'ok').length;
    const extra = out.filter(o => o.type === 'extra').length;
    const score = n ? Math.max(0, (ok - extra * 0.5) / n) : 0;
    return { parts: out, score, ok, total: n };
  }

  /* ── Audio engine ───────────────────────────────────
     One <audio> element. playRange(start, end) stops precisely via rAF. */
  class AudioEngine {
    constructor() {
      this.a = new Audio();
      this.a.preload = 'auto';
      this.stopAt = null; this.onRangeEnd = null; this.raf = 0;
      this.listeners = new Set();
      ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'ratechange'].forEach(ev =>
        this.a.addEventListener(ev, () => this.emit(ev)));
      this.a.addEventListener('ended', () => { this.stopAt = null; });
      // rAF pauses in background tabs / locked screens; timeupdate still fires (~4×/s).
      this.a.addEventListener('timeupdate', () => this.checkStop());
    }
    emit(ev) { this.listeners.forEach(fn => fn(ev, this.a)); }
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    load(src) {
      if (this.src === src) return;
      this.src = src; this.a.src = src; this.a.load();
    }
    // Returns true when the range end was reached and playback stopped.
    checkStop() {
      if (this.stopAt != null && this.a.currentTime >= this.stopAt) {
        this.a.pause(); this.stopAt = null; cancelAnimationFrame(this.raf);
        const cb = this.onRangeEnd; this.onRangeEnd = null; cb && cb();
        this.emit('rangeend');
        return true;
      }
      return false;
    }
    tick = () => {
      if (this.checkStop()) return;
      if (!this.a.paused) { this.emit('frame'); this.raf = requestAnimationFrame(this.tick); }
    };
    async playRange(start, end, rate = 1, onEnd) {
      cancelAnimationFrame(this.raf);
      this.a.playbackRate = rate;
      this.a.currentTime = Math.max(0, start);
      this.stopAt = end; this.onRangeEnd = onEnd || null;
      try { await this.a.play(); } catch (e) { return; }
      this.raf = requestAnimationFrame(this.tick);
    }
    async playFrom(t, rate) {
      cancelAnimationFrame(this.raf);
      this.stopAt = null; this.onRangeEnd = null;
      if (rate) this.a.playbackRate = rate;
      if (t != null) this.a.currentTime = t;
      try { await this.a.play(); } catch (e) { return; }
      this.raf = requestAnimationFrame(this.tick);
    }
    // hold/resume keep the current range, so playback continues where it stopped.
    hold() { this.a.pause(); cancelAnimationFrame(this.raf); }
    async resume() {
      try { await this.a.play(); } catch (e) { return; }
      this.raf = requestAnimationFrame(this.tick);
    }
    get inRange() { return this.stopAt != null; }
    pause() { this.stopAt = null; this.onRangeEnd = null; this.a.pause(); cancelAnimationFrame(this.raf); }
    get playing() { return !this.a.paused; }
  }

  window.NCE = { load, save, tokens, diffWords, audio: new AudioEngine() };
})();
