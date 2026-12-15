// Parse a chord sheet ("chords over lyrics" plain text) and align it with time-synced lyrics.
const ChordTheory = require('../chords/theory.js');

const ROOTS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const CHORD_RE = /^\(?([A-G])(#|b)?((?:maj|min|dim|aug|sus|add|m|M|º|°|\+|-|\d|\(|\)|#|b|\/[0-9]|7M)*?)(?:\/([A-G])(#|b)?)?\)?$/;
const NOISE_RE = /^(\||\(?\d+x\)?|x\d+|\(\d+x\)|-+|\.+|%|\/|\(|\))$/i;
const LABEL_RE = /^\s*(\[[^\]]*\]|(intro|introducción|introdução|refrão|refrao|estribillo|coro|chorus|verse|verso|ponte|puente|bridge|solo|final|outro|pre-?coro|pré-?refrão|riff)\s*:?)/i;

function isChord(tok) {
  const m = CHORD_RE.exec(tok);
  return !!m;
}

// Tokens with their starting column.
function tokens(line) {
  const out = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(line))) out.push({ t: m[0], col: m.index });
  return out;
}

function chordLine(line) {
  let body = line;
  let label = null;
  const lm = LABEL_RE.exec(body);
  if (lm) { label = lm[0].trim().replace(/[[\]:]/g, ''); body = ' '.repeat(lm[0].length) + body.slice(lm[0].length); }
  const toks = tokens(body);
  if (!toks.length) return null;
  const chords = [];
  let other = 0;
  for (const k of toks) {
    if (isChord(k.t)) chords.push({ name: k.t.startsWith('(') ? k.t.slice(1).replace(/\)$/, '') : k.t, col: k.col });
    else if (!NOISE_RE.test(k.t)) other++;
  }
  if (!chords.length || other > 0) return null;
  return { label, chords };
}

const clean = (t) => t.replace(/\s*\(?\b\d+\s*x\)?\s*$/i, '').replace(/\s*x\s*\d+\s*$/i, '').replace(/\s+$/, '');
const isTab = (line) => /^\s*[eEBGDAa]\s*[|:-]/.test(line) && /-{3,}/.test(line);

function parseCifra(text) {
  // Cifra Club prefixes lines with invisible zero-width spaces; they take no column on screen.
  const raw = String(text || '').replace(/\r/g, '').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/\u00A0/g, ' ').split('\n');
  const lines = [];
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i].replace(/\t/g, '    ');
    if (!line.trim() || isTab(line)) continue;
    const cl = chordLine(line);
    if (cl) {
      const next = raw[i + 1] != null ? raw[i + 1].replace(/\t/g, '    ') : '';
      if (next.trim() && !isTab(next) && !chordLine(next) && !LABEL_RE.test(next.trim().replace(/^(\[[^\]]*\])$/, '$1'))) {
        lines.push({ type: 'lyric', text: clean(next), chords: cl.chords });
        i++;
      } else {
        lines.push({ type: 'chords', label: cl.label, chords: cl.chords });
      }
    } else if (!/^\s*\[[^\]]*\]\s*$/.test(line) && !LABEL_RE.test(line.trim()) ) {
      lines.push({ type: 'lyric', text: clean(line), chords: [] });
    }
  }
  return { lines, chordCount: lines.reduce((a, l) => a + l.chords.length, 0) };
}

// Chord symbol -> what the diagram engine supports (root + one of 5 qualities).
function toTheory(name) {
  const m = CHORD_RE.exec(String(name || '').trim());
  if (!m) return null;
  let root = ROOTS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  root = (root + 12) % 12;
  const q = m[3] || '';
  let quality = 'maj';
  const minor = /^(m(?!aj)|min|-)/.test(q);
  if (/^(maj7|7M|M7)/.test(q) || /maj7|7M/.test(q)) quality = 'maj7';
  else if (minor && /7/.test(q)) quality = 'm7';
  else if (minor) quality = 'min';
  else if (/^(\d*7|9|11|13)/.test(q) && !/^(6|add)/.test(q)) quality = '7';
  const exact = ChordTheory.name(root, quality) === name.replace(/\s/g, '');
  return { root, quality, exact };
}

// Convert a chord symbol to Latin notation (Do Re Mi) keeping its suffix.
function toLatin(name) {
  const L = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  return String(name).replace(/(^|\/)([A-G])/g, (_, s, r) => s + L[r]);
}

// ---- alignment with synced lyrics ----
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
function bigrams(s) { const b = new Map(); const x = s.replace(/ /g, ''); for (let i = 0; i < x.length - 1; i++) { const k = x.slice(i, i + 2); b.set(k, (b.get(k) || 0) + 1); } return b; }
function dice(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a), B = bigrams(b);
  let inter = 0, na = 0, nb = 0;
  for (const v of A.values()) na += v;
  for (const v of B.values()) nb += v;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) || 0);
  return na + nb ? (2 * inter) / (na + nb) : 0;
}

// lrc: [{ t, text }]; returns array (same length) of { segs:[{chord,text}], chords:[names], cols, len } | null,
// plus gap blocks: chord-only lines that sit before a matched lyric line.
function align(lrc, parsed) {
  const lyr = parsed.lines.map((l, i) => ({ ...l, i, n: l.type === 'lyric' ? norm(l.text) : '' }));
  const lyricIdx = lyr.filter((l) => l.type === 'lyric' && l.n);
  const out = new Array(lrc.length).fill(null);
  let prev = -1;
  for (let k = 0; k < lrc.length; k++) {
    const q = norm(lrc[k].text);
    if (!q) continue;
    let best = null;
    for (const l of lyricIdx) {
      let s = dice(q, l.n);
      if (l.i > prev && l.i <= prev + 8) s += 0.08; // prefer moving forward through the sheet
      if (!best || s > best.s) best = { s, l };
    }
    if (best && best.s >= 0.5) {
      const l = best.l;
      // chord-only lines directly above this lyric line (intro / instrumental) become the "lead-in"
      const lead = [];
      for (let j = l.i - 1; j >= 0 && lyr[j].type === 'chords'; j--) lead.unshift(...lyr[j].chords.map((c) => c.name));
      out[k] = { text: l.text, chords: l.chords.map((c) => ({ name: c.name, col: Math.min(c.col, Math.max(0, l.text.length)) })), len: Math.max(l.text.length, 1), lead };
      prev = l.i;
    }
  }
  return out;
}

// Which chord is sounding at fraction f (0..1) of a matched line.
function chordAt(m, f) {
  if (!m || !m.chords.length) return null;
  let cur = null;
  for (const c of m.chords) if (c.col / m.len <= f + 0.02) cur = c.name;
  return cur;
}

module.exports = { parseCifra, align, chordAt, toTheory, toLatin, isChord, _norm: norm, _dice: dice };
