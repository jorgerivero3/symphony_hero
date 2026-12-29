// Draws the viola part with Verovio and follows a position in it.
const NS = { breaks: 'auto', header: 'none', footer: 'none', expandNever: true, svgViewBox: false, svgRemoveXlink: true, font: 'Bravura', adjustPageHeight: true, pageMarginLeft: 0, pageMarginRight: 0 };

export class Engraver {
  constructor(tk) { this.tk = tk; }
  load(score) {
    this.score = score;
    // One small picture for each clef and key used, shown at the left of the scrolling view.
    this.heads = new Map();
    this.tk.setOptions({ ...NS, scale: 100, pageWidth: 2000, breaks: 'none', adjustPageWidth: true });
    for (const h of score.heads) {
      const k = h.clef + '/' + h.key; if (this.heads.has(k)) continue;
      this.tk.loadData(`<score-partwise version="4.0"><part-list><score-part id="P1"><part-name/></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>${h.key}</fifths></key><clef><sign>${h.clef[0]}</sign><line>${h.clef[1] || 3}</line></clef></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>`);
      this.heads.set(k, this.tk.renderToSVG(1));
    }
    this.tk.setOptions({ ...NS, adjustPageWidth: false });
    if (!this.tk.loadData(score.xml)) throw new Error('This score could not be engraved');
    let map = this.tk.renderToTimemap({ includeMeasures: true, includeRests: true });
    if (typeof map === 'string') map = JSON.parse(map);
    this.mei = this.tk.getMEI();
    this.bars = map.filter(e => e.measureOn).map(e => ({ id: e.measureOn, q: e.qstamp }));
    this.end = map.at(-1).qstamp;
    this.bars.forEach((b, i) => b.len = (this.bars[i + 1]?.q ?? this.end) - b.q);
    this.events = map.filter(e => e.on?.length || e.restsOn?.length).map(e => ({ q: e.qstamp, on: e.on || [], rest: e.restsOn || [] }));
    this.count = this.events.reduce((n, e) => n + (e.on.length ? 1 : 0), 0);
  }
}

const barAt = (bars, q) => { let a = 0, b = bars.length; while (b - a > 1) { const c = (a + b) >> 1; if (bars[c].q <= q + 1e-6) a = c; else b = c; } return a; };

class View {
  constructor(host, eng, opts) { this.host = host; this.eng = eng; this.o = opts; this.idx = -1; this.lit = []; }
  svg(options) {
    const tk = this.eng.tk; tk.setOptions({ ...NS, adjustPageWidth: false, spacingLinear: .25, spacingNonLinear: .6, ...options }); tk.loadData(this.eng.mei);
    let out = ''; for (let i = 1; i <= tk.getPageCount(); i++) out += tk.renderToSVG(i);
    return out;
  }
  index() {
    // Where each note and bar landed, relative to the sheet.
    const o = this.sheet.getBoundingClientRect(), box = el => { const r = el.getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; };
    this.bars = this.eng.bars.map(b => {
      const el = document.getElementById(b.id), staff = el.querySelector('.staff'), lines = [...staff.children].filter(c => c.tagName === 'path').map(box);
      const s = lines.length ? { l: lines[0].l, r: lines[0].r, t: lines[0].t, b: lines.at(-1).b } : box(staff);
      el.dataset.bar = 1; return { ...b, el, ...s, sys: el.closest('.system') };
    });
    this.systems = []; const seen = new Map();
    this.bars.forEach(b => { if (!seen.has(b.sys)) { seen.set(b.sys, this.systems.length); this.systems.push({ el: b.sys, t: b.t, b: b.b, l: b.l, r: b.r, ...outer(box(b.sys)) }); } b.si = seen.get(b.sys); const s = this.systems[b.si]; s.r = Math.max(s.r, b.r); });
    this.ev = this.eng.events.map(e => {
      const els = e.on.map(id => document.getElementById(id)).filter(Boolean), bar = this.bars[barAt(this.bars, e.q)];
      let x = bar.l + 14;
      if (!els.length && e.q === bar.q) for (const c of bar.el.querySelectorAll('.clef, .keySig, .meterSig')) x = Math.max(x, box(c).r + 10);
      if (els.length) x = box(els[0].querySelector('.notehead') || els[0]).l + this.o.half;
      else { const r = document.getElementById(e.rest[0]); if (r && !/mRest/.test(r.getAttribute('class'))) x = box(r).l + 4; }
      return { q: e.q, els: els.flatMap(n => [n, n.closest('.chord')]).filter(Boolean), x, bar, rest: !els.length };
    });
  }
  // Horizontal position at score time q, moving evenly from note to note.
  x(q) {
    const i = Math.max(0, barAt(this.ev, q)), a = this.ev[i], b = this.ev[i + 1], bar = this.bars[barAt(this.bars, q)];
    if (!b) return a.x + (q - a.q) / Math.max(.01, this.eng.end - a.q) * (bar.r - a.x);
    const to = b.bar.si === a.bar.si ? b.x : a.bar.r, f = Math.min(1, Math.max(0, (q - a.q) / (b.q - a.q)));
    return a.x + (to - a.x) * f;
  }
  light(q) {
    const i = q < this.ev[0].q ? -1 : barAt(this.ev, q);
    if (i === this.idx) return; this.idx = i;
    this.lit.forEach(e => e.classList.remove('on')); this.lit = i < 0 ? [] : this.ev[i].els; this.lit.forEach(e => e.classList.add('on'));
  }
  rects(q0, q1) {
    // One rectangle per line of music for a stretch of score.
    return this.systems.map((s, si) => {
      const bs = this.bars.filter(b => b.si === si && b.q < q1 - 1e-6 && b.q + b.len > q0 + 1e-6); if (!bs.length) return null;
      const a = bs[0], z = bs.at(-1);
      return { l: q0 > a.q + 1e-6 ? this.x(q0) - 8 : a.l, r: q1 < z.q + z.len - 1e-6 ? this.x(q1 - .01) : z.r, t: a.t, b: a.b };
    }).filter(Boolean);
  }
  marks(cls, spans) {
    this.sheet.querySelectorAll('.' + cls).forEach(e => e.remove());
    for (const [a, b] of spans) for (const r of this.rects(a, Math.min(b, this.eng.end))) {
      const d = document.createElement('i'); d.className = cls;
      d.style.cssText = `left:${r.l}px;width:${r.r - r.l}px;top:${r.t}px;height:${r.b - r.t}px`; this.sheet.append(d);
    }
  }
  flags(list) {
    this.sheet.querySelectorAll('.flag').forEach(e => e.remove());
    for (const f of list) { const b = this.bars[f.m], d = document.createElement('i'); d.className = 'flag' + (f.done ? ' done' : ''); d.textContent = f.done ? '' : 'Tap'; d.style.cssText = `left:${b.l - 1}px;top:${b.t}px;height:${b.b - b.t}px`; this.sheet.append(d); }
  }
  hit(e) { const el = e.target.closest?.('[data-bar]'); let i = el ? this.bars.findIndex(b => b.el === el) : -1;
    if (i < 0) { const o = this.sheet.getBoundingClientRect(), x = e.clientX - o.left, y = e.clientY - o.top; i = this.bars.findIndex(b => x >= b.l && x <= b.r && y > b.t - 40 && y < b.b + 40); }
    return i; }
}
const outer = b => ({ top: b.t, bottom: b.b });

export class PageView extends View {
  draw(px) {
    const w = this.host.clientWidth - 2 * this.o.pad;
    this.host.innerHTML = '<div class="sheet"></div>'; this.sheet = this.host.firstChild; this.sheet.style.margin = `0 ${this.o.pad}px`;
    this.sheet.innerHTML = this.svg({ scale: px, pageWidth: Math.round(w * 100 / px), pageHeight: 60000, spacingSystem: 6, spacingLinear: .22, spacingNonLinear: .58, pageMarginTop: 60, pageMarginBottom: 60 });
    this.o.half = px * .12; this.index();
    this.cur = Object.assign(document.createElement('i'), { className: 'cursor' }); this.now = Object.assign(document.createElement('i'), { className: 'nowbar' });
    this.sheet.prepend(this.now); this.sheet.append(this.cur);
    this.sheet.insertAdjacentHTML('beforeend', `<div style="height:${this.host.clientHeight * .5}px"></div>`);
  }
  follow(q, jump) {
    this.light(q);
    const b = this.bars[barAt(this.bars, q)], s = this.systems[b.si];
    this.cur.style.transform = `translate(${this.x(q)}px,${b.t - 14}px)`; this.cur.style.height = b.b - b.t + 28 + 'px';
    if (b !== this.last) { this.last = b; this.now.style.cssText = `left:${b.l}px;width:${b.r - b.l}px;top:${b.t - 14}px;height:${b.b - b.t + 28}px`; }
    if (b.si === this.line && !jump) return; this.line = b.si;
    // Turn when the line being read is the last one fully in view, so the next is always visible.
    const top = this.host.scrollTop, h = this.host.clientHeight, next = this.systems[b.si + 1];
    if (jump || s.top < top || (next && next.bottom > top + h)) this.host.scrollTo({ top: Math.max(0, s.top - 28), behavior: jump === 'now' ? 'auto' : 'smooth' });
  }
}

export class StripView extends View {
  draw(px) {
    this.host.innerHTML = '<div class="sheet strip"></div><div class="head"></div><i class="playhead"></i>';
    this.sheet = this.host.firstChild; this.head = this.host.querySelector('.head');
    this.sheet.innerHTML = this.svg({ scale: px, breaks: 'none', pageWidth: 2000, pageHeight: 3000, adjustPageWidth: true, spacingLinear: .32, spacingNonLinear: .82, pageMarginTop: 40, pageMarginBottom: 40 });
    this.o.half = px * .12; this.index();
    const b = this.bars[0], mid = (b.t + b.b) / 2; this.dy = this.host.clientHeight / 2 - mid; this.staff = [b.t, b.b];
    const ph = this.host.querySelector('.playhead'); ph.style.top = b.t + this.dy - 26 + 'px'; ph.style.height = b.b - b.t + 52 + 'px';
    this.px = px; this.hk = null; this.at = this.host.clientWidth * .3; ph.style.left = this.at + 'px';
  }
  follow(q) {
    this.light(q);
    this.sheet.style.transform = `translate3d(${(this.at - this.x(q)).toFixed(2)}px,${this.dy}px,0)`;
    let h = this.eng.score.heads[0]; for (const k of this.eng.score.heads) if (this.bars[k.m].q + k.at <= q + 1e-6) h = k;
    const key = h.clef + '/' + h.key; if (key === this.hk) return; this.hk = key;
    this.head.innerHTML = this.eng.heads.get(key); const svg = this.head.firstElementChild, z = this.px / 100;
    svg.style.cssText = `transform-origin:0 0;transform:scale(${z})`; this.head.style.width = '400px';
    const o = this.head.getBoundingClientRect(), line = this.head.querySelector('.staff > path').getBoundingClientRect(), part = this.head.querySelector('.keySig')?.getBoundingClientRect(), c = this.head.querySelector('.clef').getBoundingClientRect();
    const right = Math.max(c.right, part?.right || 0) - o.left;
    svg.style.transform = `translate(18px,${this.staff[0] + this.dy - (line.top - o.top)}px) scale(${z})`; this.head.style.width = right + 40 + 'px';
  }
}
