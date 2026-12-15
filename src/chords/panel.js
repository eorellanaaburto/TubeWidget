/* Floating chord panel: current chord, guitar diagram, recent chords and estimated key. */
(() => {
  const P = window.chordPanel;
  const T = window.ChordTheory;
  const card = document.getElementById('card');
  let cfg = { notation: 'american', accent: '#ffffff', onAccent: '#111', scale: 1 };
  let R = { source: 'cifra', chord: null, next: [], status: 'Buscando la cifra…' };
  let status = { state: 'cifra' };
  let lastName = '';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Guitar chord diagram (strings 6..1 left to right).
  function diagram(root, quality) {
    const { frets, barre } = T.voicing(root, quality);
    const pos = frets.filter((f) => f > 0);
    const maxF = pos.length ? Math.max(...pos) : 0;
    const minF = pos.length ? Math.min(...pos) : 1;
    const start = maxF <= 4 ? 1 : minF;
    const W = 150, H = 176, x0 = 22, x1 = 132, y0 = 40, y1 = 166, rows = 5;
    const sx = (i) => x0 + ((x1 - x0) / 5) * i;
    const fy = (f) => y0 + ((y1 - y0) / rows) * (f - start + 0.5);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagrama de guitarra">`;
    for (let r = 0; r <= rows; r++) {
      const y = y0 + ((y1 - y0) / rows) * r;
      s += `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="rgba(255,255,255,.35)" stroke-width="${r === 0 && start === 1 ? 5 : 1.2}"/>`;
    }
    for (let i = 0; i < 6; i++) s += `<line x1="${sx(i)}" y1="${y0}" x2="${sx(i)}" y2="${y1}" stroke="rgba(255,255,255,.55)" stroke-width="${1 + (5 - i) * 0.25}"/>`;
    if (start > 1) s += `<text x="${x1 + 6}" y="${fy(start) + 4}" fill="rgba(255,255,255,.7)" font-size="11" font-weight="700">${start}</text>`;
    frets.forEach((f, i) => {
      const x = sx(i);
      if (f < 0) s += `<text x="${x}" y="${y0 - 12}" fill="rgba(255,255,255,.65)" font-size="13" font-weight="700" text-anchor="middle">×</text>`;
      else if (f === 0) s += `<circle cx="${x}" cy="${y0 - 16}" r="5" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="1.6"/>`;
    });
    if (barre) s += `<rect x="${sx(barre.from) - 8}" y="${fy(barre.fret) - 8}" width="${sx(barre.to) - sx(barre.from) + 16}" height="16" rx="8" fill="var(--accent)"/>`;
    frets.forEach((f, i) => {
      if (f > 0 && !(barre && f === barre.fret && i >= barre.from)) s += `<circle cx="${sx(i)}" cy="${fy(f)}" r="8" fill="var(--accent)"/>`;
    });
    return s + '</svg>';
  }

  const ICON_SS = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3h7v7M10 14 21 3M21 14v7H3V3h7"/></svg>';
  const ICON_X = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  function render() {
    document.body.style.setProperty('--accent', cfg.accent);
    document.body.style.setProperty('--k', String(cfg.scale || 1));
    const listening = status.state === 'listening';
    document.body.classList.toggle('listening', !!R.chord);
    const c = R.chord;
    const fromSheet = R.source === 'cifra';
    const nm = fromSheet ? (R.label || '—') : c ? T.name(c.root, c.quality, cfg.notation) : '—';
    let ql = c ? `${(cfg.notation === 'latin' ? T.LATIN : T.SHARP)[c.root]} ${T.QUALITIES[c.quality].label}` : '';
    if (fromSheet && c && !R.exact) ql = `Diagrama aproximado: ${T.name(c.root, c.quality, cfg.notation)}`;
    let st = '';
    if (fromSheet) { if (R.status) st = `<div class="status">${esc(R.status)}</div>`; }
    else if (status.state === 'error') st = `<div class="status err">${esc(status.message)}</div>`;
    else if (status.state === 'starting') st = `<div class="status">Conectando con el audio del PC…</div>`;
    else if (fromSheet) st = '';
    else if (!c) st = '';
    else if (!c) st = `<div class="status">Escuchando…</div>`;
    card.innerHTML = `
      <div class="top"><span class="lbl"><i class="live"></i>ACORDES · GUITARRA</span>
        <button class="ib" data-act="close" aria-label="Ocultar panel de acordes">${ICON_X}</button></div>
      <div class="name ${nm !== lastName ? 'bump' : ''}">${esc(nm)}</div>
      <div class="qual">${esc(ql)}</div>
      ${c ? `<div class="diag">${diagram(c.root, c.quality)}</div>` : ''}
      ${st}
      ${fromSheet
        ? `${(R.next || []).length ? `<div class="key">Siguen:</div><div class="hist next">${R.next.map((n) => `<span>${esc(n)}</span>`).join('')}</div>` : ''}<div class="src">Acordes de Cifra Club · sincronizados con la letra</div>`
        : `<div class="hist">${(R.history || []).slice().reverse().slice(0, 5).map((h) => `<span>${esc(T.name(h.root, h.quality, cfg.notation))}</span>`).join('')}</div>
      ${R.key ? `<div class="key">Tonalidad estimada: <b>${esc(T.keyName(R.key, cfg.notation))}</b></div>` : ''}<div class="src">Detectados del audio del PC</div>`}
      <div class="links"><button class="ss cc" data-act="cifra">${ICON_SS} Ver en Cifra Club</button></div>
      <div class="credit">Diseñado por Meinmundy</div>`;
    if (nm !== lastName) { lastName = nm; setTimeout(() => { const n = card.querySelector('.name'); if (n) n.classList.remove('bump'); }, 180); }
    const r = document.getElementById('root');
    P.resize(r.offsetWidth, r.offsetHeight);
  }

  card.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'close') P.close();
    if (b.dataset.act === 'cifra') P.cifra();
  });

  // drag anywhere that is not a button
  let press = null;
  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    press = { x: e.screenX, y: e.screenY, moved: false, id: e.pointerId };
    document.documentElement.setPointerCapture(e.pointerId);
  });
  window.addEventListener('pointermove', (e) => {
    if (!press || press.moved) return;
    if (Math.abs(e.screenX - press.x) + Math.abs(e.screenY - press.y) > 4) { press.moved = true; P.dragStart(); }
  });
  const end = () => { if (press && press.moved) P.dragEnd(); press = null; };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('lostpointercapture', end);
  window.addEventListener('contextmenu', (e) => { e.preventDefault(); P.menu(); });

  P.onCfg((c) => { cfg = { ...cfg, ...c }; render(); });
  P.onResult((r) => { R = r; render(); });
  P.onStatus((s) => { status = s; render(); });
  render();
})();
