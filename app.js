import { LIBRARY, RECORDINGS, SECTIONS, SMOOTH } from './library.js';
import { loadScore, playOrder } from './score.js';
import { Sync, Clock, shapeFromTimings, shapeFromTempo } from './sync.js';
import { Engraver, PageView, StripView } from './views.js';
import { createStage } from './stage.js';

const $ = id => document.getElementById(id), clock = new Clock();
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('sp:' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sp:' + k, JSON.stringify(v)); } catch { /* private window */ } },
};
const roman = n => ['', 'I', 'II', 'III', 'IV', 'V', 'VI'][n] || n;
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

let eng, view, yt, ytReady, item, score, perf, sync, rec, tapping = false, loop = null, sections = [], lastTap = -1, flags = [], nudged = 0;
const ui = { view: 'scroll', size: 1, speed: 1, stage: true, cam: 'auto', ...store.get('ui', {}) };

// ---------- the player ----------
const ytApi = new Promise(ok => {
  window.onYouTubeIframeAPIReady = ok;
  document.head.append(el('script', { src: 'https://www.youtube.com/iframe_api' }));
});
const ERR = { 2: 'That link does not point to a video.', 100: 'This video was removed or is private.', 101: 'The owner of this video only allows it on youtube.com.', 150: 'The owner of this video only allows it on youtube.com.', 153: 'YouTube needs this page to be on a web address.' };
async function cueVideo(v, at) {
  $('noplay').hidden = true;
  if (!ytReady) {
    ytReady = ytApi.then(() => new Promise(ok => {
      yt = new YT.Player('yt', {
        videoId: v, width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, start: Math.floor(at), origin: location.origin },
        events: {
          onReady: () => { yt.setPlaybackRate(ui.speed); ok(); },
          onStateChange: onState,
          onError: e => { $('noplay').textContent = (ERR[e.data] || 'This video could not be played.') + ' Choose another recording.'; $('noplay').hidden = false; },
        },
      });
    }));
    return ytReady;
  }
  await ytReady; yt.cueVideoById({ videoId: v, startSeconds: at });
}
const playing = () => !!rec && yt?.getPlayerState?.() === 1;
function onState() {
  $('play').textContent = playing() ? 'Pause' : 'Play'; $('play').setAttribute('aria-label', $('play').textContent);
  const d = yt.getDuration?.();
  if (d && rec && !rec.end && sync && sync.hint.end == null) { const L = sync.shapeAt(perf.len); if (d > L * .7 && d < L * 1.5) { sync.hint.end = d - 4; sync.build(); drawBar(); } }
}
function toggle() { if (!rec) { drawRecs(); return $('recs').showModal(); } if (!yt?.playVideo) return; playing() ? yt.pauseVideo() : (clock.now() < startAt() - 1 && jump(startAt()), yt.playVideo()); }
const startAt = () => Math.max(0, sync.time(0) - 3);
function jump(t) { yt?.seekTo?.(Math.max(0, t), true); clock.set(Math.max(0, t)); lastTap = -1; tick(true); }

// ---------- playing order ----------
// Position p counts quarters as played; q counts quarters as printed.
function buildOrder(take) {
  const order = playOrder(score.info, take); let p = 0;
  const bars = order.filter(m => eng.bars[m]).map(m => { const b = { m, q: eng.bars[m].q, len: eng.bars[m].len, p, tempo: score.info[m].tempo }; p += b.len; return b; });
  return { bars, len: p, take };
}
const barIndex = p => { let a = 0, b = perf.bars.length; while (b - a > 1) { const c = (a + b) >> 1; if (perf.bars[c].p <= p + 1e-6) a = c; else b = c; } return a; };
const toScore = p => { const b = perf.bars[barIndex(p)]; return b.q + Math.min(b.len, Math.max(0, p - b.p)); };
const nearestPlay = (m, p) => perf.bars.map((b, i) => [b, i]).filter(([b]) => b.m === m).sort((x, y) => Math.abs(x[0].p - p) - Math.abs(y[0].p - p))[0]?.[1];

function makeSync() {
  const spans = score.align && +score.align.rows.at(-1)[score.align.head.indexOf('qstamp')];
  const fits = o => spans && o.len >= spans - .01 && o.len - spans <= 12;
  const a = buildOrder(true), b = buildOrder(false), take = store.get('reps:' + item.id, fits(a) || !fits(b));
  $('reps').checked = take; perf = take ? a : b;
  const shape = fits(perf) ? shapeFromTimings(score.align, rec?.ref, SMOOTH[item.id], new Set(score.graces.map(g => (eng.bars[g.m].q + g.at).toFixed(3)))) : shapeFromTempo(perf.bars);
  sync = new Sync(shape, perf.len); sync.hint = { start: rec?.at ?? 0, end: rec?.end ?? null, pace: rec?.pace };
  if (rec) { if (rec.pace) sync.nudge = store.get(key(), 0); else sync.taps = store.get(key(), []); } sync.build();
  return a.len !== b.len;
}
const key = () => `${rec.pace ? 'nudge' : 'sync'}:${item.id}:${rec.v}:${perf.take ? 1 : 0}`;
const saveSync = () => store.set(key(), rec.pace ? sync.nudge : sync.taps);

// ---------- opening a piece ----------
async function open(next, partIndex = 0) {
  item = next; busy('Loading ' + title(item)); closeTap(); loop = null; yt?.pauseVideo?.(); rec = null; clock.on = false; clock.set(0);
  try {
    score = await loadScore(item, partIndex); await ready; eng.load(score);
  } catch (e) { console.error(e); return busy(e.message + '. Check the connection and pick the piece again.'); }
  store.set('last', item.id); history.replaceState(null, '', '#' + item.id);
  $('work').textContent = item.composer + ', ' + item.work.replace(/, ?(Op|BWV|D|WAB)\..*$|, BWV.*$/, '').replace('No.', 'No. ').replace(/ {2,}/g, ' ');
  $('mvt').textContent = [/^\d+$/.test(item.mvt) ? roman(+item.mvt) : item.mvt, item.title].filter(Boolean).join('. ');
  document.title = title(item) + ', viola';
  $('part').replaceChildren(...score.parts.map((p, i) => el('option', { value: i, textContent: p.name, selected: p === score.part }))); $('partrow').hidden = score.parts.length < 2;
  const list = recordings(); rec = list.find(r => r.v === store.get('rec:' + item.id)) || list[0] || null;
  $('reprow').hidden = !makeSync();
  makeSections(); draw(); busy(null); seatBand();
  if (rec) { await cueVideo(rec.v, startAt()); clock.set(startAt()); if (!sync.ready) openTap(); } else { showEmpty(); $('recs').showModal(); drawRecs(); }
  tick(true);
}
const title = i => `${i.composer} ${i.work.split(',')[0].replace('No.', 'No. ')}${i.mvt ? ', ' + (roman(+i.mvt) || i.mvt) : ''}`;
function busy(t) { $('load').hidden = !t; if (t) $('load').firstElementChild.textContent = t; }
function showEmpty() { $('noplay').textContent = 'Add a YouTube recording of this movement to play along.'; $('noplay').hidden = false; }
const recordings = () => [...(RECORDINGS[item.id] || []), ...store.get('added:' + item.id, [])];

function makeSections() {
  const fixed = SECTIONS[item.id];
  sections = fixed ? fixed.map(([n, name]) => ({ m: n - 1, name })) : score.info.flatMap((d, m) => {
    const why = d.words[0] || (d.key && m ? d.key : null) || (m && score.info[m - 1].double ? 'Bar ' + d.num : null) || (!m ? 'Beginning' : null);
    return why ? [{ m, name: why }] : [];
  });
  $('list').replaceChildren(...sections.map(s => el('li', {}, el('button', { onclick: () => toBar(nearestPlay(s.m, 0)) }, el('span', { textContent: score.info[s.m].num }), s.name))));
}

// ---------- the orchestra ----------
let stage = null, stageLoad = null, stageFail = false;
function seatBand() { if (stage && score && eng?.bars && $('load').hidden) { stage.setBand(score.band, eng.bars, score.tune, score.part.order); $('stagemsg').hidden = true; } }
function showStage() {
  const show = ui.stage && !stageFail; document.body.toggleAttribute('data-stage', show); $('stagebox').hidden = !show; $('orch').setAttribute('aria-pressed', show);
  document.querySelectorAll('#cams button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === ui.cam));
  if (!show) return; stage?.setView(ui.cam);
  stageLoad ??= createStage($('stage')).then(s => { stage = s; s.setView(ui.cam); seatBand(); }).catch(e => { // no 3D graphics here: go back to the full-size video
    console.error(e); stageFail = true; $('orch').disabled = true; $('orch').textContent = 'No 3D here'; $('orch').title = 'The orchestra needs 3D graphics, which this browser has turned off'; showStage(); if (view) draw();
  });
}
function nextCam() { if (!ui.stage || stageFail) return; const m = ['auto', 'hall', 'seat']; ui.cam = m[(m.indexOf(ui.cam) + 1) % 3]; store.set('ui', ui); showStage(); }
function playStage(w) {
  if (!stage || !ui.stage || stageFail || !sync || !eng?.bars || !$('load').hidden) return;
  const raw = sync.pos(clock.now()), p = Math.min(perf.len - .001, Math.max(0, raw)), b = perf.bars[barIndex(p)], on = playing();
  stage.setInset(ui.view === 'scroll' && innerWidth > 900 && innerHeight > 520 ? $('frame').offsetWidth + 16 : 0);
  stage.frame({ q: raw < 0 ? raw : raw > perf.len ? eng.end + raw - perf.len : toScore(p), bar: raw < 0 ? 0 : (p - b.p) / b.len, beats: score.info[b.m].beats, spq: Math.max(.08, (sync.time(p + 1) - sync.time(p)) / clock.rate), playing: on && raw > -2.5 && raw < perf.len + .5 }, w);
}

// ---------- drawing ----------
function draw() {
  document.body.dataset.view = ui.view;
  document.querySelectorAll('#view button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === ui.view));
  const tall = innerHeight, base = Math.min(72, Math.max(38, tall / 17));
  const px = Math.round((ui.view === 'scroll' ? base * (innerWidth < 700 ? 1.15 : 1.5) : base * .8) * ui.size);
  document.body.style.setProperty('--strip', Math.round(Math.min(tall * .46, px * 3.6 + 40)) + 'px');
  view = new (ui.view === 'scroll' ? StripView : PageView)($('music'), eng, { pad: innerWidth < 700 ? 12 : 28 });
  view.draw(px); view.marks('lead', score.lead); if (tapping) showFlags(); markLoop(); drawBar(); tick(true);
}
function drawBar() {
  const T = p => (sync.time(p) - sync.time(0)) / (sync.time(perf.len) - sync.time(0)) * 100, tr = $('track'); tr.replaceChildren();
  let run = null; const put = () => { if (run) tr.append(el('i', { className: 'l', style: `left:${T(run[0])}%;width:${T(run[1]) - T(run[0])}%` })); run = null; };
  perf.bars.forEach(b => { if (score.lead.some(([x, y]) => b.q + .01 < y && b.q + b.len > x + .01)) run ? run[1] = b.p + b.len : run = [b.p, b.p + b.len]; else put(); }); put();
  sections.forEach(s => perf.bars.filter(b => b.m === s.m).forEach(b => tr.append(el('i', { className: 't', style: `left:${T(b.p)}%`, title: s.name }))));
  $('loopspan').hidden = !loop; if (loop) $('loopspan').style.cssText = `left:${T(loop[0])}%;width:${T(loop[1]) - T(loop[0])}%`;
}
function markLoop() { view.marks('looped', loop ? [[toScore(loop[0]), toScore(loop[1] - .01) + .01]] : []); $('loop').setAttribute('aria-pressed', !!loop); $('loop').textContent = loop ? 'Looping' : 'Loop'; }

let shownBar = -1, shownCue = '';
function tick(jumped) {
  if (!sync || !view?.bars || !$('load').hidden) return;
  const t = clock.now(), raw = sync.pos(t), p = Math.min(perf.len - .001, Math.max(0, raw)), i = barIndex(p), b = perf.bars[i], q = toScore(p);
  view.follow(q, jumped);
  if (loop && playing() && raw >= loop[1]) return jump(sync.time(loop[0]) - 1.2);
  $('fill').style.width = Math.min(100, Math.max(0, (t - sync.time(0)) / (sync.time(perf.len) - sync.time(0)) * 100)) + '%';
  if (i !== shownBar || jumped) {
    shownBar = i; let c = 0; sections.forEach((s, k) => { if (s.m <= b.m) c = k; });
    [...$('list').children].forEach((li, k) => li.firstChild.setAttribute('aria-current', k === c));
    $('bar').setAttribute('aria-valuetext', 'Bar ' + score.info[b.m].num);
  }
  $('where').textContent = `Bar ${score.info[b.m].num} · ${mmss(Math.max(0, t - sync.time(0)))}`;
  cue(raw, p, q);
}
// Counts bars through rests, and says when the violas have the melody.
function cue(raw, p, q) {
  let big = '', small = '', tune = false; const e = view.ev.find(e => e.q > q + 1e-6 && !e.rest), cur = view.ev[Math.max(0, view.idx)];
  if (tapping && !sync.ready) { /* nothing to count yet */ }
  else if (raw < 0) { const s = Math.ceil(sync.time(0) - clock.now()); if (sync.ready && s <= 5) { big = s; small = 'seconds to the first note'; } }
  else if (raw > perf.len) { big = 'Bravi'; small = `${eng.count} notes`; }
  else if (cur?.rest && e) {
    const bars = perf.bars, i = barIndex(p); let from = cur.q; for (let k = view.idx; k > 0 && view.ev[k - 1].rest; k--) from = view.ev[k - 1].q;
    if (e.q - from >= bars[i].len * 1.5) { const left = e.q - q, n = Math.ceil(left / bars[i].len - 1e-6); if (n > 1) { big = n; small = 'bars of rest'; } else { big = Math.ceil(left); small = left > 1 ? 'beats to your entrance' : 'beat to your entrance'; } }
  } else if (score.lead.some(([a, z]) => q >= a && q < z)) { big = 'You have the melody'; tune = true; }
  const s = big + small; if (s === shownCue) return; shownCue = s;
  $('cue').hidden = !big; $('cue').className = tune || big === 'Bravi' ? 'tune' : ''; $('cue').children[0].textContent = big; $('cue').children[1].textContent = small;
}
function toBar(i) { if (i == null || i < 0) return; jump(sync.time(perf.bars[i].p)); }

// ---------- syncing ----------
function openTap() {
  if (!rec) return; tapping = true; lastTap = -1; nudged = 0; $('tapbar').hidden = false; flagBars(); showFlags(); document.body.dataset.tap = 1; $('syncb').setAttribute('aria-pressed', true); say();
}
function closeTap() { tapping = false; if (view?.sheet?.isConnected) showFlags(); delete document.body.dataset.tap; $('syncb').setAttribute('aria-pressed', false); $('tapbar').hidden = true; }
function say(extra) {
  const n = sync.taps.length, set = !!rec.pace; $('late').hidden = $('early').hidden = !sync.ready; $('tap').hidden = set; $('undo').hidden = set || !n; $('over').textContent = set ? 'Reset' : 'Start over'; $('over').hidden = set ? !sync.nudge : !n;
  $('taph').textContent = extra || (set ? 'Do the notes match the music?' : n ? `Synced at ${n} ${n === 1 ? 'spot' : 'spots'}` : 'Tap the spacebar on the first note');
  $('tapt').textContent = nudged ? `Notes moved ${Math.abs(nudged).toFixed(2)} seconds ${nudged < 0 ? 'earlier' : 'later'}.`
    : set ? 'Late means you hear a note before it lights up. Early means it lights up before you hear it.'
    : n ? 'Tap on the downbeat at each blue flag. Skip any you are unsure of.' : 'Then tap at each blue flag as you listen. You only do this once per recording.';
}
// Taps belong to flagged bars, one every phrase or so, so a tap is never matched to the wrong bar.
function flagBars() {
  if (rec.pace) { flags = []; return; }
  const n = perf.bars.length, sec = (sync.shapeAt(perf.len) - sync.shapeAt(0)) / n; let step = 1; while (step * sec < 5) step *= 2;
  const starts = sections.map(s => perf.bars.findIndex(b => b.m === s.m)), votes = Array(step).fill(0); starts.forEach(i => i > 0 && votes[i % step]++);
  const off = votes.indexOf(Math.max(...votes)); flags = [0]; for (let i = off || step; i < n; i += step) flags.push(i);
  if (!SECTIONS[item.id]) return;
  // Hand-named sections start on real phrases: count each one from its own start, at its own tempo.
  const at = i => sync.shapeAt(i < n ? perf.bars[i].p : perf.len), cuts = [...new Set([0, ...starts.filter(i => i > 0)])].sort((a, b) => a - b); flags = [];
  cuts.forEach((a, j) => { const b = cuts[j + 1] ?? n; let s = 1; while (s * (at(b) - at(a)) / (b - a) < 5) s *= 2; for (let i = a; i < b; i += s) if (i === a || at(b) - at(i) > 3) flags.push(i); });
}
function showFlags() {
  if (!tapping) return view.flags([]);
  const done = new Set(sync.taps.map(t => t.p)); view.flags(flags.map(i => ({ m: perf.bars[i].m, done: done.has(perf.bars[i].p) })));
}
function doTap() {
  if (!playing()) return toggle();
  const t = clock.now(), when = i => sync.time(perf.bars[i].p), first = !sync.taps.length; let k = 0;
  if (first && rec.end && Math.abs(t - when(0)) > 15) { jump(startAt()); return say('Start with the first note'); }
  if (!first) {
    flags.forEach((i, j) => { if (Math.abs(when(i) - t) < Math.abs(when(flags[k]) - t)) k = j; });
    if (k === lastTap && flags[k + 1] && t - when(flags[k]) > (when(flags[k + 1]) - when(flags[k])) * .4) k++;
  }
  const i = flags[k]; sync.tap(perf.bars[i].p, t); lastTap = k; saveSync(); drawBar(); showFlags();
  say(flags[k + 1] ? `Next tap: bar ${score.info[perf.bars[flags[k + 1]].m].num}` : 'All synced');
}
const nudge = d => { sync.shift(d); nudged = Math.round((nudged + d) * 20) / 20; saveSync(); say(); drawBar(); tick(true); };

// ---------- choosing ----------
function drawHits() {
  const words = $('q').value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[\s,.]+/).filter(Boolean);
  const nth = { first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9', '1st': '1', '2nd': '2', '3rd': '3', '4th': '4', '5th': '5', '6th': '6', '7th': '7', '8th': '8', '9th': '9', funeral: 'funebre' };
  const skip = new Set(['movement', 'mvt', 'mov', 'symphony', 'no', 'op', 'the', 'of', 'in', 'by', 'and']);
  const rank = i => {
    const nick = i.composer === 'Beethoven' ? { 'No.3': 'eroica', 'No.6': 'pastoral pastorale', 'No.9': 'choral ode to joy' }[i.work.match(/No\.\d/)?.[0]] || '' : '', hay = `${i.composer} ${i.work} ${i.title} ${nick}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), num = i.work.match(/No\.\s?(\d+)/)?.[1], mv = String(parseInt(i.mvt) || i.mvt).toLowerCase(); let s = 0, usedNum = false, usedMv = false;
    for (const w0 of words) {
      if (skip.has(w0)) { if (w0 === 'symphony' && !/symphony/.test(hay)) return -1; continue; }
      const w = nth[w0] || w0, r = ['i', 'ii', 'iii', 'iv', 'v'].indexOf(w) + 1;
      if (/^\d+$/.test(w)) { if (!usedNum && w === num) { usedNum = true; s += usedMv ? 2 : 4; } else if (!usedMv && w === mv) { usedMv = true; s += 2; } else if (hay.includes(w) && w.length > 1) s += 1; else return -1; }
      else if (hay.includes(w)) s += 2; else if (r && String(r) === mv) s += 2; else return -1;
    }
    return s;
  };
  const hits = LIBRARY.map(i => [rank(i), i]).filter(h => h[0] >= 0).sort((a, b) => b[0] - a[0] || a[1].id - b[1].id);
  $('hits').replaceChildren(...(hits.length ? hits.map(([, i]) => el('li', {}, el('button', { type: 'button', ariaCurrent: String(i === item), onclick: () => { $('find').close(); open(i); } },
    `${i.composer}, ${i.work.split(', Op')[0].replace('No.', 'No. ')}`, el('span', { textContent: [i.mvt && (/^\d+$/.test(i.mvt) ? roman(+i.mvt) : i.mvt), i.title].filter(Boolean).join('. ') + (RECORDINGS[i.id] ? ' · recording included' : '') })))) : [el('li', { className: 'fine', textContent: 'Nothing matches. The library has Bach, Beach, Beethoven, Boulanger, Brahms, Bruckner, Haydn and Schubert so far.' })]));
}
function drawRecs() {
  $('reclist').replaceChildren(...recordings().map(r => el('li', {}, el('button', { type: 'button', ariaCurrent: String(r.v === rec?.v), onclick: () => { $('recs').close(); useRec(r); } }, r.by, el('span', { textContent: r.note || 'Added by you' })))));
  $('hunt').href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${item.composer} ${item.work.split(',')[0]} ${item.title}`); $('linkmsg').textContent = '';
}
async function useRec(r) {
  rec = r; store.set('rec:' + item.id, r.v); loop = null; closeTap(); makeSync(); draw(); await cueVideo(r.v, startAt()); clock.set(startAt()); if (!sync.ready) openTap(); tick(true);
}
function parseLink(s) {
  const id = s.match(/(?:v=|youtu\.be\/|embed\/|live\/|shorts\/)([\w-]{11})/)?.[1] || (/^[\w-]{11}$/.test(s) && s), t = s.match(/[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?/);
  return id && { v: id, at: t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0 };
}

// ---------- controls ----------
$('play').onclick = toggle; $('piece').onclick = () => { $('q').value = ''; drawHits(); $('find').showModal(); };
$('q').oninput = drawHits; $('find').querySelector('form').onsubmit = e => { if (e.submitter?.ariaLabel === 'Close' && document.activeElement !== $('q')) return; e.preventDefault(); const b = $('hits').querySelector('button'); if (document.activeElement === $('q') && b) b.click(); else $('find').close(); };
$('rec').onclick = () => { drawRecs(); $('recs').showModal(); };
$('add').onsubmit = e => {
  e.preventDefault(); const r = parseLink($('link').value.trim()); if (!r) return $('linkmsg').textContent = 'That does not look like a YouTube link.';
  r.by = 'YouTube video ' + r.v; const list = store.get('added:' + item.id, []).filter(x => x.v !== r.v); store.set('added:' + item.id, [...list, r]); $('link').value = ''; $('recs').close(); useRec(r);
};
$('part').onchange = e => { $('recs').close(); open(item, +e.target.value); };
$('reps').onchange = () => { store.set('reps:' + item.id, $('reps').checked); loop = null; makeSync(); draw(); if (rec && !sync.ready) openTap(); };
$('orch').onclick = () => { ui.stage = !ui.stage; store.set('ui', ui); showStage(); draw(); };
$('stage').onclick = nextCam;
$('cams').onclick = e => { const c = e.target.dataset.c; if (c) { ui.cam = c; store.set('ui', ui); showStage(); } };
$('view').onclick = e => { const v = e.target.dataset.v; if (v) { ui.view = v; store.set('ui', ui); draw(); } };
$('speed').onclick = e => { const r = +e.target.dataset.r; if (r) setSpeed(r); };
function setSpeed(r) { ui.speed = r; store.set('ui', ui); yt?.setPlaybackRate?.(r); document.querySelectorAll('#speed button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.r === r)); }
const size = d => { ui.size = Math.min(1.8, Math.max(.6, ui.size + d)); store.set('ui', ui); draw(); };
$('minus').onclick = () => size(-.1); $('plus').onclick = () => size(.1);
$('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
$('syncb').onclick = () => tapping ? closeTap() : openTap();
$('tap').onpointerdown = e => { e.preventDefault(); doTap(); }; $('done').onclick = closeTap; $('late').onclick = () => nudge(-.05); $('early').onclick = () => nudge(.05);
$('undo').onclick = () => { const p = lastTap >= 0 ? perf.bars[flags[lastTap]].p : sync.taps.at(-1)?.p; sync.taps = sync.taps.filter(a => a.p !== p); lastTap = -1; sync.build(); saveSync(); say(); drawBar(); showFlags(); };
$('over').onclick = () => { nudged = 0; if (rec.pace) { sync.nudge = 0; sync.build(); saveSync(); say(); drawBar(); return tick(true); } sync.taps = []; sync.build(); saveSync(); say(); drawBar(); showFlags(); jump(startAt()); };
$('loop').onclick = () => {
  if (loop) loop = null; else { const i = barIndex(Math.max(0, sync.pos(clock.now()))), m = perf.bars[i].m; let a = 0, z = Infinity; sections.forEach(s => { if (s.m <= m) a = s.m; else z = Math.min(z, s.m); }); let j = i, k = i; while (j > 0 && perf.bars[j - 1].m === perf.bars[j].m - 1 && perf.bars[j - 1].m >= a) j--; while (perf.bars[k + 1] && perf.bars[k + 1].m === perf.bars[k].m + 1 && perf.bars[k + 1].m < z) k++; loop = [perf.bars[j].p, perf.bars[k].p + perf.bars[k].len]; }
  markLoop(); drawBar();
};
let anchor = null;
$('music').onclick = e => {
  const m = view.hit(e); if (m < 0) return; const i = nearestPlay(m, sync.pos(clock.now())); if (i == null) return;
  if (e.shiftKey && anchor != null) { const [a, z] = [anchor, i].sort((x, y) => x - y); loop = [perf.bars[a].p, perf.bars[z].p + perf.bars[z].len]; markLoop(); drawBar(); return toBar(a); }
  anchor = i; toBar(i);
};
$('bar').onpointerdown = e => { const r = $('bar').getBoundingClientRect(), f = (e.clientX - r.left) / r.width, a = sync.time(0); jump(a + f * (sync.time(perf.len) - a)); };
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || /INPUT|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey || !sync) return;
  const here = Math.max(0, sync.pos(clock.now()));
  const k = { ' ': () => e.repeat || (tapping && !rec.pace ? doTap() : toggle()), ArrowLeft: () => toBar(barIndex(Math.max(0, here - .3))), ArrowRight: () => toBar(Math.min(perf.bars.length - 1, barIndex(here) + 1)), Backspace: () => tapping && !rec.pace && $('undo').click(), '[': () => rec && sync.ready && nudge(-.05), ']': () => rec && sync.ready && nudge(.05), Escape: () => tapping && closeTap(), l: () => $('loop').click(), v: () => $('view').querySelector(`[data-v=${ui.view === 'page' ? 'scroll' : 'page'}]`).click(), f: () => $('full').click(), o: () => $('orch').click(), c: nextCam, '/': () => $('piece').click() }[e.key];
  if (k) { e.preventDefault(); k(); }
});
addEventListener('keyup', e => { if (e.key === ' ' && !/INPUT|SELECT/.test(e.target.tagName)) e.preventDefault(); });
// Clicking the video would swallow the spacebar, so hand focus straight back.
addEventListener('blur', () => setTimeout(() => { if (document.activeElement?.tagName === 'IFRAME') { document.activeElement.blur(); window.focus(); } }, 50));
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => score && eng.bars && draw(), 200); });

(function frame(w) {
  if (rec && yt?.getCurrentTime && yt.getPlayerState) { const s = yt.getPlayerState(); if (s === 1 || s === 2) clock.feed(yt.getCurrentTime(), s === 1, yt.getPlaybackRate?.() || 1); else if (clock.on) clock.feed(clock.now(), false, clock.rate); }
  tick(false); playStage(w ?? performance.now()); requestAnimationFrame(frame);
})();

const ready = new Promise((ok, no) => {
  document.head.append(el('script', { src: 'https://cdn.jsdelivr.net/npm/verovio@6.4.1/dist/verovio-toolkit-wasm.js', onerror: no, onload: () => { const go = () => { eng = new Engraver(new verovio.toolkit()); ok(); }; if (verovio.module.calledRun) go(); else verovio.module.onRuntimeInitialized = go; } }));
});
ready.catch(() => busy('The music engraver did not load. Check the connection and reload.'));
setSpeed(ui.speed); showStage();
const wanted = +location.hash.slice(1) || store.get('last', 61);
open(LIBRARY.find(i => i.id === wanted) || LIBRARY.find(i => i.id === 61));
window.standPartner = { get state() { return { stage, flags, item, score, perf, sync, view, eng, clock }; } };
