/* Chord theory shared by the analyzer and the chord panel: names, templates, guitar voicings, key profiles. */
(function (root) {
  const SHARP = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const LATIN = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];

  // quality: intervals with weights (root, third, fifth, seventh)
  const QUALITIES = {
    maj: { iv: [0, 4, 7], w: [1, 0.85, 0.75], sym: '', label: 'mayor' },
    min: { iv: [0, 3, 7], w: [1, 0.85, 0.75], sym: 'm', label: 'menor' },
    '7': { iv: [0, 4, 7, 10], w: [1, 0.8, 0.65, 0.7], sym: '7', label: 'séptima' },
    m7: { iv: [0, 3, 7, 10], w: [1, 0.8, 0.65, 0.7], sym: 'm7', label: 'menor séptima' },
    maj7: { iv: [0, 4, 7, 11], w: [1, 0.8, 0.65, 0.7], sym: 'maj7', label: 'séptima mayor' }
  };

  function name(root, quality, notation) {
    const n = (notation === 'latin' ? LATIN : SHARP)[((root % 12) + 12) % 12];
    return n + QUALITIES[quality].sym;
  }

  // Templates as normalised 12-d vectors.
  const TEMPLATES = [];
  for (let r = 0; r < 12; r++) {
    for (const q of Object.keys(QUALITIES)) {
      const v = new Array(12).fill(0);
      QUALITIES[q].iv.forEach((iv, i) => { v[(r + iv) % 12] = QUALITIES[q].w[i]; });
      const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0));
      TEMPLATES.push({ root: r, quality: q, v: v.map((x) => x / norm), seventh: QUALITIES[q].iv.length === 4 });
    }
  }

  // ---- guitar voicings: frets for strings 6 (low E) .. 1 (high e); -1 = muted ----
  const OPEN = {
    '0:maj': [-1, 3, 2, 0, 1, 0], '0:7': [-1, 3, 2, 3, 1, 0], '0:maj7': [-1, 3, 2, 0, 0, 0],
    '2:maj': [-1, -1, 0, 2, 3, 2], '2:min': [-1, -1, 0, 2, 3, 1], '2:7': [-1, -1, 0, 2, 1, 2], '2:m7': [-1, -1, 0, 2, 1, 1], '2:maj7': [-1, -1, 0, 2, 2, 2],
    '7:maj': [3, 2, 0, 0, 0, 3], '7:7': [3, 2, 0, 0, 0, 1], '7:maj7': [3, 2, 0, 0, 0, 2],
    '4:maj': [0, 2, 2, 1, 0, 0], '4:min': [0, 2, 2, 0, 0, 0], '4:7': [0, 2, 0, 1, 0, 0], '4:m7': [0, 2, 0, 0, 0, 0], '4:maj7': [0, 2, 1, 1, 0, 0],
    '9:maj': [-1, 0, 2, 2, 2, 0], '9:min': [-1, 0, 2, 2, 1, 0], '9:7': [-1, 0, 2, 0, 2, 0], '9:m7': [-1, 0, 2, 0, 1, 0], '9:maj7': [-1, 0, 2, 1, 2, 0]
  };
  const E_SHAPE = { maj: [0, 2, 2, 1, 0, 0], min: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, -1, 1, 1, 0, -1] };
  const A_SHAPE = { maj: [-1, 0, 2, 2, 2, 0], min: [-1, 0, 2, 2, 1, 0], '7': [-1, 0, 2, 0, 2, 0], m7: [-1, 0, 2, 0, 1, 0], maj7: [-1, 0, 2, 1, 2, 0] };

  function voicing(root, quality) {
    root = ((root % 12) + 12) % 12;
    const open = OPEN[`${root}:${quality}`];
    if (open) return { frets: open, barre: null };
    const fe = (root - 4 + 12) % 12; // E string root fret
    const fa = (root - 9 + 12) % 12; // A string root fret
    const useE = fe <= fa;
    const f = useE ? fe : fa;
    const shape = (useE ? E_SHAPE : A_SHAPE)[quality];
    const frets = shape.map((x) => (x < 0 ? -1 : x + f));
    const from = useE ? 0 : 1;
    const full = frets.slice(from).every((x) => x >= 0);
    return { frets, barre: f > 0 && full ? { fret: f, from, to: 5 } : null };
  }

  // Krumhansl-Kessler key profiles
  const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  function corr(a, b) {
    const ma = a.reduce((x, y) => x + y, 0) / 12, mb = b.reduce((x, y) => x + y, 0) / 12;
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return da && db ? n / Math.sqrt(da * db) : 0;
  }
  function key(chroma) {
    let best = { score: -2 };
    for (let r = 0; r < 12; r++) {
      const rot = (p) => p.map((_, i) => p[(i - r + 12) % 12]);
      const sM = corr(chroma, rot(MAJOR)), sm = corr(chroma, rot(MINOR));
      if (sM > best.score) best = { root: r, mode: 'major', score: sM };
      if (sm > best.score) best = { root: r, mode: 'minor', score: sm };
    }
    return best;
  }
  function keyName(k, notation) {
    if (!k || k.root == null) return '';
    return (notation === 'latin' ? LATIN : SHARP)[k.root] + (k.mode === 'major' ? ' mayor' : ' menor');
  }

  const api = { SHARP, LATIN, QUALITIES, TEMPLATES, name, voicing, key, keyName };
  root.ChordTheory = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
