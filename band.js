// Reads every part of the full score as movements a player would make.

const KINDS = [
  [/contra-?bassoon|sarrus|bassoon|fagott/i, 'bassoon'], [/trombone/i, 'trombone'], [/tuba/i, 'tuba'], [/trumpet|tromba|cornet/i, 'trumpet'],
  [/english horn|oboe/i, 'oboe'], [/horn|corno/i, 'horn'], [/clarinet/i, 'clarinet'], [/flute|traverso|piccolo|recorder/i, 'flute'],
  [/viola/i, 'viola'], [/violoncell|cello|continuo/i, 'cello'], [/violin/i, 'violin'], [/contrabass|violone|double bass/i, 'bass'],
  [/timpani|pauken/i, 'timpani'], [/drum|cymbal|triangle|tambourin|glockenspiel|percussion/i, 'percussion'], [/harpsichord|celesta|piano|organ/i, 'keys'], [/harp/i, 'harp'], [/soprano|alto|tenor|bass|choir/i, 'voice'],
];
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function readBand(doc) {
  const names = new Map([...doc.querySelectorAll('part-list > score-part')].map(p => [p.getAttribute('id'), p.querySelector('part-name')?.textContent.trim() || '']));
  return [...doc.documentElement.children].filter(e => e.tagName === 'part').map((part, order) => {
    const name = names.get(part.getAttribute('id')) || '', kind = KINDS.find(k => k[0].test(name))?.[1] || 'violin', notes = [];
    let div = 1, move = 0, pizz = false, slurs = 0, m = -1;
    for (const bar of part.children) {
      if (bar.tagName !== 'measure') continue; m++; let at = 0, start = 0;
      for (const e of bar.children) {
        const tag = e.tagName;
        if (tag === 'attributes') { for (const a of e.children) { if (a.tagName === 'divisions') div = +a.textContent; if (a.tagName === 'transpose') move = (+a.querySelector('chromatic')?.textContent || 0) + 12 * (+a.querySelector('octave-change')?.textContent || 0); } continue; }
        if (tag === 'direction') { const w = [...e.getElementsByTagName('words')].map(x => x.textContent).join(' '); if (/pizz/i.test(w)) pizz = true; if (/arco|col arco/i.test(w)) pizz = false; continue; }
        if (tag === 'backup' || tag === 'forward') { const d = +e.querySelector('duration')?.textContent || 0; at += tag === 'backup' ? -d : d; continue; }
        if (tag !== 'note') continue;
        let d = 0, pitch = null, chord = false, grace = false, stop = false, marks = null, cue = false;
        for (const c of e.children) switch (c.tagName) {
          case 'duration': d = +c.textContent; break; case 'chord': chord = true; break; case 'grace': grace = true; break; case 'cue': cue = true; break;
          case 'pitch': { let s = 0, o = 4, a = 0; for (const p of c.children) p.tagName === 'step' ? s = STEP[p.textContent] : p.tagName === 'octave' ? o = +p.textContent : a = +p.textContent; pitch = 12 * (o + 1) + s + a + move; break; }
          case 'unpitched': pitch = 60; break;
          case 'tie': if (c.getAttribute('type') === 'stop') stop = true; break;
          case 'notations': marks = c; break;
        }
        if (grace) continue;
        if (!chord) { start = at; at += d; }
        if (pitch == null || cue) continue;
        const last = notes.at(-1), a = start / div, len = d / div;
        let trem = 0, short = false, joined = slurs > 0;
        if (marks) for (const n of marks.getElementsByTagName('*')) {
          if (n.tagName === 'slur') { if (n.getAttribute('type') === 'start') slurs++; else if (n.getAttribute('type') === 'stop') slurs = Math.max(0, slurs - 1); }
          else if (n.tagName === 'tremolo') trem = +n.textContent || 3; else if (n.tagName === 'staccato' || n.tagName === 'staccatissimo') short = true;
          else if (n.tagName === 'trill-mark') trem = kind === 'timpani' ? 3 : trem;
        }
        if (stop && last && !chord) { last.d += len; continue; }
        if (last && last.m === m && Math.abs(last.a - a) < 1e-6) { last.d = Math.max(last.d, len); continue; }
        notes.push({ m, a, d: len, pitch, trem, short, joined, pizz });
      }
    }
    return { order, name, kind, notes };
  }).filter(p => p.notes.length);
}

// Puts notes on the score's timeline and joins slurred notes into single bow strokes.
export function onTimeline(band, bars) {
  return band.map(p => {
    const notes = p.notes.filter(n => bars[n.m]).map(n => ({ ...n, q: bars[n.m].q + n.a })).sort((x, y) => x.q - y.q), strokes = []; let dir = 1;
    for (const n of notes) {
      const s = strokes.at(-1);
      if (n.joined && s && n.q - s.end < .3 && !n.trem) { s.end = n.q + n.d; continue; }
      if (s && n.q - s.end > 1.9) dir = -1;                       // after a rest, start on a down bow
      dir = -dir; strokes.push({ q: n.q, end: n.q + n.d, dir, note: n });
    }
    const pit = notes.map(n => n.pitch).sort((a, b) => a - b);
    return { ...p, notes, strokes, low: pit[pit.length * .05 | 0], high: pit[pit.length * .95 | 0] };
  });
}
