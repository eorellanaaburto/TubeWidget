/* Lyrics overlay: shows the current synced line (and optionally the next one). */
(() => {
  const O = window.overlay;
  const body = document.body;
  const cur = document.getElementById('cur');
  const nxt = document.getElementById('nxt');

  let cfg = { fontSize: 40, style: 'shadow', lines: 2, offsetMs: 0, adjusting: false };
  let L = { trackId: null, status: 'none', lines: [] };
  let S = { trackId: null, progressMs: 0, at: Date.now(), isPlaying: false };
  let shownIdx = -2, shownKey = '';
  const chip = document.getElementById('chip');
  let chordName = null;
  let C = null; // chords from the chord sheet, aligned to the lyric lines
  const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LAT = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  const showName = (n) => (cfg.notation === 'latin' ? n.replace(/(^|\/)([A-G])/g, (_, s, r) => s + LAT[r]) : n);

  // "chords over lyrics": each chord sits on top of the text segment that starts at its column
  function cifraHtml(m) {
    let text = m.text;
    const lead = (text.match(/^ */) || [''])[0].length;
    text = text.slice(lead);
    const chords = m.chords.map((c) => ({ name: c.name, col: Math.max(0, c.col - lead) })).sort((a, b) => a.col - b.col);
    let html = '';
    if (!chords.length || chords[0].col > 0) html += `<span class="sg"><span class="ch"></span><span class="tx">${escH(text.slice(0, chords.length ? chords[0].col : text.length))}</span></span>`;
    chords.forEach((c, k) => {
      const endCol = k + 1 < chords.length ? chords[k + 1].col : text.length;
      let seg = text.slice(Math.min(c.col, text.length), Math.max(endCol, c.col));
      if (!seg) seg = ' ';
      html += `<span class="sg"><span class="ch">${escH(showName(c.name))}</span><span class="tx">${escH(seg)}</span></span>`;
    });
    return `<span class="cfline">${html}</span>`;
  }

  function applyCfg() {
    body.style.setProperty('--fs', cfg.fontSize + 'px');
    body.className = [`s-${cfg.style}`, cfg.lines === 1 ? 'one' : '', cfg.adjusting ? 'adjust' : '', cfg.showChord ? 'chords' : ''].join(' ');
    if (cfg.accent) body.style.setProperty('--accent', cfg.accent);
    shownKey = '';
    tick();
  }

  function idxAt(ms) {
    const a = L.lines;
    let lo = 0, hi = a.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (a[mid].t <= ms) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans;
  }

  function setText(a, b, html) {
    const key = a + '\u0000' + b + '\u0000' + (html || '');
    if (key === shownKey) return;
    shownKey = key;
    body.classList.add('swap');
    setTimeout(() => {
      if (html) cur.innerHTML = html; else cur.textContent = a;
      nxt.textContent = b;
      body.classList.remove('swap');
    }, 140);
  }

  function tick() {
    const sameTrack = L.trackId && L.trackId === S.trackId;
    const pos = (S.progressMs || 0) + (S.isPlaying ? Date.now() - (S.at || Date.now()) : 0) + (cfg.offsetMs || 0);
    body.classList.toggle('paused', !S.isPlaying && !cfg.adjusting);

    if (!sameTrack || L.status !== 'synced') {
      const sample = cfg.adjusting ? (L.status === 'instrumental' ? '♪ Instrumental ♪' : 'Así se verán tus letras') : (sameTrack && L.status === 'instrumental' ? '♪' : '');
      body.classList.toggle('empty', !sample);
      setText(sample, cfg.adjusting ? 'y esta es la línea siguiente' : '');
      return;
    }
    const i = idxAt(pos);
    let a = i >= 0 ? L.lines[i].text : '';
    let b = '';
    for (let j = i + 1; j < L.lines.length; j++) { if (L.lines[j].text) { b = L.lines[j].text; break; } }
    if (i < 0 && cfg.adjusting) a = '♪';
    if (i >= 0 && !a) a = '♪'; // instrumental gap inside the song
    if (i < 0 && L.lines.length && L.lines[0].t - pos < 4000 && !cfg.adjusting) { a = '♪'; b = L.lines[0].text; }
    body.classList.toggle('empty', !a);
    shownIdx = i;
    const cifraOn = cfg.showChord && cfg.chordSource === 'cifra' && C && C.trackId === L.trackId;
    body.classList.toggle('cifra', !!cifraOn);
    const m = cifraOn && i >= 0 ? C.lines[i] : null;
    setText(a, b, m && m.chords.length ? cifraHtml(m) : null);
  }

  O.onCfg((c) => { cfg = { ...cfg, ...c }; applyCfg(); });
  O.onLyrics((l) => { L = l; shownKey = ''; tick(); });
  O.onState((s) => { S = s; tick(); });
  O.onCifra((c) => { C = c; shownKey = ''; tick(); });
  O.onChord((n) => {
    if (n === chordName) return;
    chordName = n;
    chip.textContent = n || '';
    chip.classList.toggle('has', !!n);
    chip.classList.add('bump');
    setTimeout(() => chip.classList.remove('bump'), 160);
  });
  setInterval(tick, 100);

  // Moving the subtitles (only while adjusting).
  let press = null;
  window.addEventListener('pointerdown', (e) => {
    if (!cfg.adjusting || e.button !== 0) return;
    press = { x: e.screenX, y: e.screenY, moved: false, id: e.pointerId };
    document.documentElement.setPointerCapture(e.pointerId);
  });
  window.addEventListener('pointermove', (e) => {
    if (!press || press.moved) return;
    if (Math.abs(e.screenX - press.x) + Math.abs(e.screenY - press.y) > 3) { press.moved = true; O.dragStart(); }
  });
  const end = () => { if (press && press.moved) O.dragEnd(); press = null; };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('lostpointercapture', end);
  window.addEventListener('dblclick', () => { if (cfg.adjusting) O.doneAdjust(); });
  window.addEventListener('keydown', (e) => { if (cfg.adjusting && (e.key === 'Enter' || e.key === 'Escape')) O.doneAdjust(); });

  applyCfg();
})();
