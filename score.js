// Turns a full orchestral score into a viola part and works out playing order.
import { BASE } from './library.js';
import { readBand } from './band.js';

const enc = s => s.split('/').map(encodeURIComponent).join('/');
const get = async (url, kind) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Could not load the score (' + r.status + ')');
  return kind === 'text' ? r.text() : new Uint8Array(await r.arrayBuffer());
};

export async function loadScore(item, partIndex = 0) {
  const root = item.path ? BASE + enc(item.path) + '/' + encodeURIComponent(item.file) : 'scores/' + item.file;
  const [zip, align, notes] = await Promise.all([
    get(root + '.mxl'),
    item.timed ? get(root + '_alignment.csv', 'text').catch(() => null) : null,
    get(root + '_annotations.csv', 'text').catch(() => null),
  ]);
  const files = fflate.unzipSync(zip);
  const name = Object.keys(files).find(f => /\.(xml|musicxml)$/i.test(f) && !/META-INF/.test(f));
  const doc = new DOMParser().parseFromString(fflate.strFromU8(files[name]), 'application/xml');
  const parts = [...doc.querySelectorAll('part-list > score-part')]
    .map((p, order) => ({ id: p.getAttribute('id'), name: p.querySelector('part-name')?.textContent.trim() || '', order }))
    .filter(p => /viola/i.test(p.name));
  parts.forEach((p, i) => { if (parts.filter(q => q.name === p.name).length > 1) p.name = 'Viola ' + (i + 1); });
  const part = parts[partIndex] || parts[0], band = readBand(doc);
  return { ...extract(doc, part.id), parts, part, align: align && parseCsv(align), band, lead: notes ? leads(parseCsv(notes), part.order) : [], tune: notes ? tunes(parseCsv(notes)) : [] };
}

function parseCsv(text) {
  const [head, ...rows] = text.trim().split(/\r?\n/).map(l => l.split(','));
  return { head, rows };
}

// Stretches where the violas carry the main melody, in score quarters. A "violas" column marks them directly,
// for tunes the violas share with whoever is in the spotlight.
function leads({ head, rows }, order) {
  const q = head.indexOf('qstamp'), p = head.indexOf('part_num'), v = head.indexOf('violas'), out = [];
  rows.forEach((r, i) => {
    if (v >= 0 ? r[v] !== '1' : +r[p] !== order) return;
    const a = +r[q], b = rows[i + 1] ? +rows[i + 1][q] : Infinity, last = out.at(-1);
    if (last && last[1] === a) last[1] = b; else out.push([a, b]);
  });
  return out;
}

// Which part leads at each moment, for the lights and cameras.
function tunes({ head, rows }) {
  const q = head.indexOf('qstamp'), p = head.indexOf('part_num');
  return rows.map(r => ({ q: +r[q], part: +r[p] })).filter(r => !isNaN(r.q) && !isNaN(r.part));
}

const kids = (el, tag) => [...el.children].filter(c => c.tagName === tag);
const text = (el, sel) => el.querySelector(sel)?.textContent.trim();
const KEYS = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
const MINOR = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'];

function extract(doc, id) {
  const top = kids(doc.documentElement, 'part')[0];
  const mine = kids(doc.documentElement, 'part').find(p => p.getAttribute('id') === id);
  const topM = kids(top, 'measure'), myM = kids(mine, 'measure');

  // Tempo and rehearsal marks are printed only above the top staff: bring them down.
  if (top !== mine) topM.forEach((m, i) => {
    const target = myM[i]; if (!target) return;
    walk(m, (el, at) => {
      if (el.tagName !== 'direction') return;
      if (!el.querySelector('metronome, rehearsal') && !(el.querySelector('words') && el.querySelector('sound[tempo]'))) return;
      const copy = el.cloneNode(true); let before = null;
      walk(target, (n, t) => { if (!before && n.tagName === 'note' && t >= at - 1e-6) before = n; });
      target.insertBefore(copy, before || target.lastElementChild?.tagName === 'barline' && target.lastElementChild || null);
    });
  });

  for (const w of mine.querySelectorAll('words')) if (/^[\s[\]()]*$/.test(w.textContent = w.textContent.replace(/<[^>]*>|\s*[[\]]/g, ''))) w.closest('direction-type')?.remove();

  // Structure and tempo, read from the top staff.
  const info = []; let volta = null, tempo = null, div = 1, beats = 4, unit = 4;
  topM.forEach((m, i) => {
    const d = { fwd: false, back: 0, volta: null, words: [], num: m.getAttribute('number') };
    for (const b of kids(m, 'barline')) {
      const rep = b.querySelector('repeat'), end = b.querySelector('ending');
      if (end?.getAttribute('type') === 'start') volta = end.getAttribute('number').split(/[ ,]+/).filter(Boolean).map(Number);
      if (rep?.getAttribute('direction') === 'forward') d.fwd = true;
      if (rep?.getAttribute('direction') === 'backward') d.back = +rep.getAttribute('times') || 2;
      if (end && end.getAttribute('type') !== 'start') d.closes = true;
      if (/light-light/.test(text(b, 'bar-style') || '') && b.getAttribute('location') !== 'left') d.double = true;
    }
    d.volta = volta; if (d.closes) volta = null;
    for (const s of m.querySelectorAll('sound')) for (const k of ['dacapo', 'dalsegno', 'segno', 'tocoda', 'coda', 'fine']) if (s.hasAttribute(k)) d[k] = s.getAttribute(k);
    const bpm = m.querySelector('sound[tempo]')?.getAttribute('tempo'); if (bpm) tempo = +bpm;
    const tm = m.querySelector('attributes > time'); if (tm) { beats = parseInt(tm.querySelector('beats')?.textContent) || beats; unit = +tm.querySelector('beat-type')?.textContent || unit; }
    d.beats = unit === 8 && beats % 3 === 0 ? beats / 3 : beats; d.tempo = tempo || 90;
    for (const x of kids(m, 'direction')) if (x.querySelector('metronome, rehearsal') || x.querySelector('sound[tempo]')) {
      const w = [...x.querySelectorAll('rehearsal, words')].map(e => e.textContent).join(' ').replace(/<[^>]*>/g, '').replace(/[[\]()=]/g, '').replace(/\s+/g, ' ').trim();
      if (w) d.words.push(w);
    }
    info.push(d);
  });

  // Clef and key at each point, for the fixed panel in the scrolling view.
  const heads = []; let clef = 'C3', key = 0;
  myM.forEach((m, i) => {
    walk(m, (el, at) => {
      if (el.tagName !== 'attributes') return;
      const dv = text(el, 'divisions'); if (dv) div = +dv;
      const k = text(el, 'key > fifths'), c = el.querySelector('clef');
      if (k != null) { if (+k !== key || !i) info[i].key = KEYS[+k + 7] + ' major / ' + MINOR[+k + 7] + ' minor'; key = +k; }
      if (c) clef = text(c, 'sign') + text(c, 'line');
      if (k != null || c) heads.push({ m: i, at: at / div, clef, key });
    });
  });

  // Where any instrument starts a note with grace notes. Source timings can be late there.
  const graces = [];
  for (const p of kids(doc.documentElement, 'part')) { let dv = 1; kids(p, 'measure').forEach((m, i) => walk(m, (el, at) => { dv = +(el.tagName === 'attributes' && text(el, 'divisions')) || dv; if (el.tagName === 'note' && el.querySelector(':scope > grace')) graces.push({ m: i, at: at / dv }); })); }

  // Strip everything the player does not need.
  for (const p of kids(doc.documentElement, 'part')) if (p !== mine) p.remove();
  for (const p of [...doc.querySelectorAll('part-list > *')]) if (p.getAttribute('id') !== id) p.remove();
  for (const el of [...doc.querySelectorAll('lyric, print, credit, defaults, work, movement-title, identification, part-name, part-abbreviation, part-name-display, part-abbreviation-display')]) {
    if (/^part-name$/.test(el.tagName)) el.textContent = ''; else el.remove();
  }
  return { xml: new XMLSerializer().serializeToString(doc), info, heads, graces };
}

// Calls fn(element, position) for each child of a measure, in score order.
function walk(m, fn) {
  let at = 0, start = 0;
  for (const el of [...m.children]) {
    const d = +text(el, ':scope > duration') || 0;
    if (el.tagName === 'note') { if (el.querySelector(':scope > chord')) { fn(el, start); continue; } start = at; }
    fn(el, at);
    if (el.tagName === 'backup') at -= d; else if (el.tagName === 'note' || el.tagName === 'forward') at += d;
  }
}

// Order in which the bars are actually played.
export function playOrder(info, takeRepeats) {
  const out = [], n = info.length, isLast = i => {
    let j = i; while (j < n && info[j].volta === info[i].volta) j++;
    return !(j < n && info[j].volta);
  };
  let i = 0, start = 0, pass = 1, jumped = false, prev = -1;
  const seek = k => info.findIndex(d => d[k]);
  while (i < n && out.length < 6000) {
    const d = info[i];
    if (d.fwd && i !== start) { start = i; pass = 1; }
    if (d.volta) {
      const single = !takeRepeats || jumped;
      if (single ? !isLast(i) : !d.volta.includes(pass)) { i++; continue; }
    } else if (i && prev === i - 1 && info[prev].volta && pass > 1) { pass = 1; start = i; }
    out.push(i); prev = i;
    if (jumped && d.fine) break;
    if (jumped && d.tocoda && seek('coda') > i) { i = seek('coda'); continue; }
    if (d.back && takeRepeats && !jumped && pass < d.back) { pass++; i = start; continue; }
    if (d.back && !(info[i + 1]?.volta)) { start = i + 1; pass = 1; }
    if (!jumped && d.dacapo) { jumped = true; i = start = 0; pass = 1; continue; }
    if (!jumped && d.dalsegno && seek('segno') >= 0) { jumped = true; i = start = seek('segno'); pass = 1; continue; }
    i++;
  }
  return out;
}
