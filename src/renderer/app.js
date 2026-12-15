/* TubeWidget renderer: draws the widget from the state pushed by the main process. Diseñado por Meinmundy. */
(() => {
  const W = window.widget;
  const RING_R = 70;
  const root = document.getElementById('root');

  let S = { status: 'idle' };
  let cfg = { theme: 'glass', size: 'normal', listOpen: false, credit: 'Diseñado por Meinmundy', version: '' };
  let A = { loggedIn: false, busy: false, error: null, checked: false };
  let mode = 'player'; // player | search | addpl | lyrics | chords | about | cookies | account
  let toast = null, toastTimer = null;
  let lastKey = '', lastIndex = -1, gotSettings = false;
  const vid = { on: false, full: false, hasVideo: false, canSwitch: false };

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // keep the URL as is (YouTube thumbnails carry %-escapes); only escape what could break the CSS/HTML
  const bg = (url) => (url && /^(https:|data:image\/)/.test(url) ? `style="background-image:url('${String(url).replace(/['"()\\\s<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))}')"` : '');
  const fmt = (ms) => { ms = Math.max(0, ms || 0); const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; };
  const live = () => {
    if (!S.track) return 0;
    const p = (S.progressMs || 0) + (S.isPlaying ? Date.now() - (S.at || Date.now()) : 0);
    return S.track.durationMs ? Math.min(p, S.track.durationMs) : p;
  };
  const isWide = (t) => t && (t.site === 'yt' || /i\.ytimg\.com/.test(t.thumb || ''));

  const svg = (s, inner, fill) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true">${inner}</svg>`;
  const I = {
    play: (s = 18) => svg(s, '<path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.6-6.8c.6-.4.6-1.3 0-1.7L9.6 4.3C8.9 3.9 8 4.4 8 5.2z"/>', 1),
    pause: (s = 18) => svg(s, '<rect x="6" y="4.5" width="4.2" height="15" rx="1.3"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.3"/>', 1),
    load: (s = 18) => svg(s, '<path d="M12 3a9 9 0 1 0 9 9"/>'),
    prev: (s = 16) => svg(s, '<rect x="4" y="5" width="2.6" height="14" rx="1"/><path d="M19.5 6v12c0 .8-.9 1.3-1.6.8L9.6 12.8c-.6-.4-.6-1.2 0-1.6l8.3-6c.7-.5 1.6 0 1.6.8z"/>', 1),
    next: (s = 16) => svg(s, '<rect x="17.4" y="5" width="2.6" height="14" rx="1"/><path d="M4.5 6v12c0 .8.9 1.3 1.6.8l8.3-6c.6-.4.6-1.2 0-1.6l-8.3-6c-.7-.5-1.6 0-1.6.8z"/>', 1),
    shuffle: (s = 15) => svg(s, '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'),
    repeat: (s = 15) => svg(s, '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'),
    repeat1: (s = 15) => svg(s, '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M11 10h1v4"/>'),
    dot: () => svg(11, '<circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>'),
    chev: (up) => svg(11, `<path d="${up ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}"/>`),
    x: (s = 12) => svg(s, '<path d="M6 6l12 12M18 6 6 18"/>'),
    search: (s = 15) => svg(s, '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    back: () => svg(16, '<path d="M15 18l-6-6 6-6"/>'),
    cc: (s = 12) => svg(s, '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M7 11h4M13 11h4M7 15h7"/>'),
    tv: (s = 12) => svg(s, '<rect x="2" y="4" width="20" height="14" rx="2.5"/><path d="M10 8.5v5l4.5-2.5z" fill="currentColor"/><path d="M8 21h8"/>'),
    heart: (on, s = 12) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.3C1.4 7.8 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.7-1.8 4.7-9.3 9.3-9.3 9.3z"/></svg>`,
    plus: (s = 12) => svg(s, '<path d="M12 5v14M5 12h14"/>'),
    check: (s = 14) => svg(s, '<path d="m5 12 5 5 9-10"/>'),
    full: (s = 13) => svg(s, '<path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/>'),
    unfull: (s = 15) => svg(s, '<path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6"/>'),
    ext: (s = 13) => svg(s, '<path d="M14 3h7v7M10 14 21 3M21 14v7H3V3h7"/>'),
    guitar: (s = 13) => svg(s, '<path d="M20 4l-6.5 6.5"/><path d="M18 2l4 4"/><path d="M11.3 9.7a4 4 0 0 0-5.6 1.5L4 14.5a3.6 3.6 0 0 0 5.5 5.5l3.3-1.7a4 4 0 0 0 1.5-5.6z"/><circle cx="9.5" cy="14.5" r="1.4"/>'),
    user: (s = 14) => svg(s, '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    yt: (s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="4.5" width="21" height="15" rx="4.5" fill="#ff0033"/><path d="M10 9v6l5.2-3z" fill="#fff"/></svg>`
  };
  const eq = () => `<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>`;
  const art = (url, cls = '') => `<div class="art ${url ? '' : 'ph'} ${cls}" ${bg(url)}></div>`;
  const ppBtn = (size) => {
    const waiting = S.status === 'loading' || S.waiting;
    return `<button class="pp ${waiting ? 'wait' : ''}" data-cmd="toggle" aria-label="${S.isPlaying ? 'Pausar' : 'Reproducir'}">${waiting ? I.load(size) : S.isPlaying ? I.pause(size) : I.play(size)}</button>`;
  };
  const prevBtn = (s) => `<button class="ib" data-cmd="prev" aria-label="Anterior">${I.prev(s)}</button>`;
  const nextBtn = (s) => `<button class="ib" data-cmd="next" aria-label="Siguiente">${I.next(s)}</button>`;
  const shufBtn = () => (S.shuffle == null ? '' : `<button class="ib ${S.shuffle ? 'on' : 'dim'}" data-cmd="shuffle" aria-label="Aleatorio" aria-pressed="${!!S.shuffle}">${I.shuffle()}</button>`);
  const repBtn = () => (S.repeat == null ? '' : `<button class="ib ${S.repeat !== 'off' ? 'on' : 'dim'}" data-cmd="repeat" aria-label="Repetir">${S.repeat === 'track' ? I.repeat1() : I.repeat()}</button>`);
  // top bar: video, like, add to playlist, search, lyrics, menu, list
  const tiny = (withList = true) => `<div class="tiny">
    ${S.track ? `<button data-act="video" class="${vid.on ? 'on' : ''}" aria-label="${vid.on ? 'Ocultar video' : 'Ver video'}" title="Video (Ctrl+Alt+V)">${I.tv()}</button>
    <button data-act="like" class="heart ${S.liked ? 'on' : ''}" aria-pressed="${!!S.liked}" aria-label="${S.liked ? 'Quitar Me gusta' : 'Me gusta'}" title="${S.liked ? 'Te gusta · clic para quitar' : 'Me gusta'}">${I.heart(!!S.liked)}</button>
    <button data-act="addpl" aria-label="Agregar a una playlist" title="Agregar a playlist">${I.plus()}</button>` : ''}
    <button data-act="search" aria-label="Buscar" title="Buscar (Ctrl+Alt+F)">${I.search(11)}</button>
    <button data-act="lyrics" class="${cfg.lyrics ? 'on' : ''}" aria-pressed="${!!cfg.lyrics}" aria-label="Letras en pantalla (clic derecho: configurar)" title="Letras (clic derecho: configurar)">${I.cc()}</button>
    <button data-act="menu" aria-label="Menú">${I.dot()}</button>
    ${withList ? `<button data-act="list" aria-label="${cfg.listOpen ? 'Ocultar lista' : 'Mostrar lista'}" title="Lista">${I.chev(cfg.listOpen)}</button>` : ''}</div>`;
  const layers = (url) => `<div class="bgart" ${bg(url)}></div><div class="grain"></div><div class="sheen"></div>`;
  const bar = () => `<div class="bar" data-seek><div class="fill" data-fill></div></div>`;
  const themeCls = () => cfg.theme;
  const toastHtml = () => {
    if (S.youThere) return `<div class="toast" role="status">YouTube pregunta si sigues ahí <button class="link" data-cmd="stillThere">Seguir escuchando</button></div>`;
    const t = toast || S.notice;
    return t ? `<div class="toast" role="status">${esc(t)}</div>` : '';
  };

  function ctxLine() {
    let label = S.queueTitle || (S.site === 'yt' ? 'YouTube' : 'YouTube Music');
    if (S.queue && S.queue.length && S.queueIndex >= 0 && !S.queueSuggest) label += ` · ${S.queueIndex + 1}/${S.queue.length}`;
    return `<div class="ctx">${S.ad ? '<span class="ad">ANUNCIO</span>' : eq()}<span>${esc(label)}</span></div>`;
  }

  // ---------- queue panel ----------
  function queueRows() {
    const q = S.queue || [];
    return q.map((t, i) => {
      const cur = i === S.queueIndex;
      return `<button class="tr ${cur ? 'cur' : ''}" data-jump="${i}" ${cur ? 'data-current' : ''}>
        <span class="n">${cur ? eq() : i + 1}</span>${art(t.thumb, isWide(t) ? 'wide' : '')}
        <span class="meta"><span class="title">${esc(t.name)}</span><span class="artist">${esc(t.artists)}</span></span>
        <span class="d">${t.durationMs ? fmt(t.durationMs) : ''}</span></button>`;
    }).join('');
  }
  function panel() {
    const q = S.queue || [];
    const head = `<div class="phead">${art(S.track && S.track.thumb)}<span class="meta"><span class="title">${esc(S.queueTitle || (S.queueSuggest ? 'A continuación' : 'Cola de reproducción'))}</span>
      <span class="artist">${S.queueSuggest ? 'Sugerencias de YouTube' : q.length ? `${q.length} ${q.length === 1 ? 'tema' : 'temas'}` : ''}</span></span></div>`;
    return `<div class="panel">${head}${q.length ? `<div class="list">${queueRows()}</div>` : '<div class="note">Cargando la cola…</div>'}</div>`;
  }

  // ---------- video ----------
  function videoBox() {
    let inner = '';
    if (!S.hasVideo) {
      inner = S.canSwitch
        ? `<div>Esta es la versión <b>canción</b> (solo audio).<br><button class="btn" data-act="av-video">Cambiar a video</button></div>`
        : `<div>${S.status === 'loading' ? 'Cargando…' : 'Este tema no tiene video'}</div>`;
    }
    const sw = S.site === 'music' && S.canSwitch && S.hasVideo ? '<button class="vsw" data-act="av-song">Solo audio</button>' : '';
    return `<div class="vwrap"><div class="vhole" id="vhole">${inner}</div>
      <div class="vstrip"><span class="vlabel">${I.tv(12)} ${S.site === 'yt' ? 'YouTube' : 'YouTube Music'}</span>${sw}
      <button class="ib" data-act="vfull" aria-label="Pantalla completa" title="Pantalla completa">${I.full()}</button>
      <button class="ib" data-act="video" aria-label="Cerrar video" title="Cerrar video">${I.x()}</button></div></div>`;
  }
  function viewVideoFull() {
    const t = S.track || { name: '', artists: '' };
    return `<div class="w vfull t-${themeCls()} ${S.isPlaying ? 'playing' : ''}">
      <div class="vhole" id="vhole">${S.hasVideo ? '' : 'Este tema no tiene video'}</div>
      <div class="pbar vfp" data-seek><div class="fill" data-fill></div></div>
      <div class="vfbar">${art(t.thumb, isWide(t) ? 'wide' : '')}
        <div class="meta"><span class="title">${esc(t.name)}</span><span class="artist">${esc(t.artists)}</span></div>
        <div class="times"><span data-cur>0:00</span>/<span>${fmt(t.durationMs)}</span></div>
        <div class="ctrls">${prevBtn(20)}${ppBtn(22)}${nextBtn(20)}</div>
        <button class="ib" data-act="like" aria-label="Me gusta" style="color:${S.liked ? '#ff3355' : 'inherit'}">${I.heart(!!S.liked, 16)}</button>
        <button class="ib" data-act="vfull-exit" aria-label="Salir de pantalla completa (Esc)" title="Salir (Esc)">${I.unfull()}</button>
      </div></div>`;
  }

  // ---------- views ----------
  function viewEmpty(text, sub) {
    return `<div class="w s-normal t-${themeCls()}" style="width:340px">${layers(null)}${tiny(false)}
      <div class="empty"><div class="ic">${I.yt(26)}</div>
      <div class="meta" style="flex:1"><span class="title" style="font-size:14px">${esc(text)}</span><span class="artist" style="font-size:12px;white-space:normal">${esc(sub)}</span></div></div>
      ${toastHtml()}</div>`;
  }
  function viewNothing() {
    const l = cfg.last;
    return `<div class="w s-normal t-${themeCls()}" style="width:360px">${layers(null)}${tiny(false)}
      <div class="empty"><div class="ic">${I.yt(26)}</div>
      <div class="meta" style="flex:1"><span class="title" style="font-size:14px">Nada sonando</span>
      <span class="artist" style="font-size:12px;white-space:normal">Busca música o videos, o retoma lo último que escuchaste.</span></div></div>
      ${l && l.videoId ? `<button class="resume" data-cmd="resume">${art(l.thumb)}<span class="meta"><span class="kind">CONTINUAR</span><span class="title">${esc(l.title)}</span><span class="artist">${esc(l.artists)}</span></span>${I.play(16)}</button>` : ''}
      <div class="acts"><button class="btn" data-act="search">${I.search(14)} Buscar</button>
      ${A.loggedIn ? `<button class="btn ghost" data-playlist="LM">${I.heart(true, 13)} Mis me gusta</button>` : `<button class="btn ghost" data-act="account">${I.user()} Iniciar sesión</button>`}</div>
      ${toastHtml()}</div>`;
  }

  function viewPlayer() {
    const t = S.track;
    const size = cfg.size;
    const cls = `w s-${size} t-${themeCls()} ${S.isPlaying ? 'playing' : ''} ${vid.on ? 'vid' : ''}`;
    const L = layers(t.image);
    const coverCls = isWide(t) && (size === 'normal' || size === 'small' || size === 'mini') ? '' : '';
    if (size === 'normal') {
      return `<div class="${cls}">${L}${tiny()}
        <div class="head"><div class="row">${art(t.thumb, coverCls)}
          <div class="meta"><span class="title">${esc(t.name)}</span><span class="artist">${esc(t.artists)}</span>${ctxLine()}</div>
          <div class="ctrls">${shufBtn()}${prevBtn()}${ppBtn(18)}${nextBtn()}</div>
        </div>${bar()}</div>${vid.on ? videoBox() : ''}${toastHtml()}${cfg.listOpen ? panel() : ''}</div>`;
    }
    if (size === 'small') {
      return `<div class="${cls}">${L}<div class="row">${art(t.thumb)}
          <div class="meta"><span class="title">${esc(t.name)}</span><span class="artist">${esc(t.artists)}</span></div>
          <div class="ctrls">${prevBtn(14)}${ppBtn(15)}${nextBtn(14)}</div></div>${bar()}${toastHtml()}</div>`;
    }
    if (size === 'mini') {
      return `<div class="${cls}">${L}<div class="row">${art(t.thumb)}<div class="meta"><span class="title">${esc(t.name)}</span><span class="artist">${esc(t.artists)}</span></div></div>
        <div class="hover">${prevBtn(14)}${ppBtn(14)}${nextBtn(14)}</div>${bar()}</div>`;
    }
    if (size === 'card') {
      return `<div class="${cls}">${L}${tiny(false)}${art(t.image)}
        <div class="meta"><span class="title">${esc(t.name)}</span><span class="artist">${esc(t.artists)}</span></div>
        <div class="ctrls">${prevBtn(14)}${ppBtn(15)}${nextBtn(14)}</div>${bar()}</div>`;
    }
    if (size === 'drop') return `<div class="${cls}">${L}${art(t.thumb)}<div class="hover">${ppBtn(14)}</div></div>`;
    if (size === 'round') {
      const r = RING_R, C = 2 * Math.PI * r;
      return `<div class="${cls}">${L}${art(t.image)}
        <svg class="ring" width="150" height="150" viewBox="0 0 150 150" aria-hidden="true">
          <circle cx="75" cy="75" r="${r}" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="4"/>
          <circle data-ring cx="75" cy="75" r="${r}" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
        <div class="hover">${prevBtn(14)}${ppBtn(16)}${nextBtn(14)}</div></div>`;
    }
    // large
    const q = S.queue || [];
    const up = S.queueIndex >= 0 ? q.slice(S.queueIndex + 1, S.queueIndex + 4) : q.slice(0, 3);
    const base = S.queueIndex >= 0 ? S.queueIndex + 1 : 0;
    return `<div class="${cls}">${L}${vid.on ? '' : tiny()}
      <div class="top">${vid.on ? tiny() + videoBox() : art(t.image)}
        <div class="meta"><span class="title">${esc(t.name)}</span><span class="artist">${esc(t.artists)}</span>${ctxLine()}</div>
        <div><div class="pbar" data-seek><div class="fill" data-fill></div></div>
        <div class="times" style="margin-top:6px"><span data-cur>0:00</span><span>${fmt(t.durationMs)}</span></div></div>
        <div class="ctrls">${shufBtn() || '<span style="width:30px"></span>'}${prevBtn(20)}${ppBtn(22)}${nextBtn(20)}${repBtn() || '<span style="width:30px"></span>'}</div>
        ${!cfg.listOpen && up.length ? `<div class="upnext"><span class="lbl">A CONTINUACIÓN</span>${up.map((u, k) => `<button class="it" data-jump="${base + k}">${art(u.thumb)}<span>${esc(u.name)} <em>· ${esc(u.artists)}</em></span></button>`).join('')}</div>` : ''}
      </div>${toastHtml()}${cfg.listOpen ? panel() : ''}</div>`;
  }

  // ---------- account / plan B ----------
  function viewAccount() {
    return `<div class="w s-setup t-${themeCls()}">${layers(null)}
      <button class="ib close" data-act="back-player" aria-label="Volver">${I.x()}</button>
      <h1>Tu cuenta de YouTube</h1>
      ${A.loggedIn ? `<p>Sesión iniciada ✓. Tus “Me gusta”, playlists e historial son los de tu cuenta.</p>` : `
      <p>Sin iniciar sesión puedes buscar y escuchar. Inicia sesión una vez para usar <b>Me gusta</b>, <b>tus playlists</b> y tu cuenta Premium (sin anuncios si la tienes). La sesión queda guardada en este PC.</p>`}
      ${A.error ? `<div class="err">${esc(A.error)}</div>` : ''}
      ${A.loggedIn ? '' : `<button class="btn" data-act="login" ${A.busy ? 'disabled' : ''}>${A.busy ? 'Ventana de inicio de sesión abierta…' : 'Iniciar sesión con Google'}</button>
      <button class="link" data-act="login-alt" style="align-self:flex-start">¿Google no te deja? Probar el método alternativo</button>
      <button class="link" data-act="cookies" style="align-self:flex-start">Plan B: importar la sesión desde tu navegador</button>`}
      <div class="credit">${esc(cfg.credit)}</div></div>`;
  }
  function viewCookies() {
    return `<div class="w s-setup t-${themeCls()}">${layers(null)}
      <button class="ib close" data-act="back-player" aria-label="Volver">${I.x()}</button>
      <h1>Importar sesión (Plan B)</h1>
      <p>Si Google bloquea el inicio de sesión dentro de la app, copia la sesión que ya tienes en Chrome o Edge:</p>
      <ol>
        <li>En tu navegador abre <b>music.youtube.com</b> con tu cuenta.</li>
        <li>Pulsa <b>F12</b> → pestaña <b>Red</b> (Network) y recarga la página.</li>
        <li>Clic en cualquier petición a <code>music.youtube.com</code> (por ejemplo <code>browse</code>) → <b>Encabezados</b> → copia el valor completo de <code>cookie</code>.</li>
        <li>Pégalo aquí. Se guarda solo en este PC, dentro de la sesión de la app.</li>
      </ol>
      <textarea id="ck" spellcheck="false" placeholder="VISITOR_INFO1_LIVE=…; SID=…; SAPISID=…; …" aria-label="Valor de la cookie"></textarea>
      ${CK.error ? `<div class="err">${esc(CK.error)}</div>` : A.error ? `<div class="err">${esc(A.error)}</div>` : ''}
      <button class="btn" data-act="ck-import" ${CK.busy ? 'disabled' : ''}>${CK.busy ? 'Importando…' : 'Importar sesión'}</button>
      <div class="credit">${esc(cfg.credit)}</div></div>`;
  }
  const CK = { busy: false, error: null };

  function viewAbout() {
    return `<div class="w s-lyr t-${themeCls()}">${layers(S.track && S.track.image)}
      <div class="lhead"><button class="ib" data-act="back-player" aria-label="Volver">${I.back()}</button><span class="ltitle">Acerca de</span></div>
      <div class="about">
        <div class="logo">${I.yt(40)}<div><b>TubeWidget</b><br><span>Versión ${esc(cfg.version)} · ${esc(cfg.credit)}</span></div></div>
        <div>Mini reproductor flotante para YouTube y YouTube Music. Reproduce con la propia página de YouTube (oculta), con tu sesión.</div>
        <div><kbd>Ctrl+Alt+S</kbd> mostrar/ocultar · <kbd>Ctrl+Alt+F</kbd> buscar · <kbd>Ctrl+Alt+L</kbd> letras · <kbd>Ctrl+Alt+V</kbd> video · <kbd>Ctrl+Alt+K</kbd> acordes</div>
        <div>Letras de LRCLIB · Acordes de Cifra Club. TubeWidget no está afiliado a YouTube ni a Google.</div>
        <div class="tabs"><button class="tab" data-act="open-log">Carpeta del registro</button><button class="tab" data-act="account">Cuenta de YouTube</button></div>
      </div>
      <div class="credit">${esc(cfg.credit)}</div></div>`;
  }

  // ---------- lyrics & chords panels ----------
  const LSTATUS = {
    off: 'Desactivadas', loading: 'Buscando la letra…', synced: 'Letra sincronizada lista ✓', instrumental: 'Tema instrumental',
    plain: 'Este tema solo tiene letra sin tiempos; no se puede sincronizar', none: 'No encontré letra sincronizada para este tema',
    busy: 'Servicio de letras ocupado, reintentando…', error: 'No pude conectar con el servicio de letras'
  };
  const chip = (key, val, label, on) => `<button class="tab ${on ? 'on' : ''}" data-lset="${key}" data-val="${val}" aria-pressed="${!!on}">${label}</button>`;
  const secs = (ms) => (Math.abs(ms) / 1000).toFixed(1).replace('.', ',');
  function viewLyrics() {
    const c = cfg, off = c.lyricsOffset || 0;
    const offTxt = off === 0 ? 'en punto' : `${secs(off)} s ${off > 0 ? 'antes' : 'después'}`;
    const status = c.lyrics ? (S.track ? (LSTATUS[c.lyricsStatus] || '') : 'Reproduce algo para ver la letra') : LSTATUS.off;
    return `<div class="w s-lyr t-${themeCls()}">${layers(S.track && S.track.image)}
      <div class="lhead"><button class="ib" data-act="back-player" aria-label="Volver">${I.back()}</button>
        <span class="ltitle">Letras en pantalla</span>
        <button class="switch ${c.lyrics ? 'on' : ''}" data-act="lyr-toggle" role="switch" aria-checked="${!!c.lyrics}" aria-label="Mostrar letras"><i></i></button></div>
      <div class="lstatus ${c.lyricsStatus === 'synced' && c.lyrics ? 'ok' : ''}">${esc(status)}</div>
      <div class="lgroup"><span class="lbl">TAMAÑO</span><div class="tabs">${[['xs', 'XS'], ['s', 'S'], ['m', 'M'], ['l', 'L'], ['xl', 'XL'], ['xxl', 'XXL']].map(([v, l]) => chip('lyricsSize', v, l, c.lyricsSize === v)).join('')}</div></div>
      <div class="lgroup"><span class="lbl">POSICIÓN</span><div class="tabs">${[['bottom', 'Abajo'], ['center', 'Centro'], ['top', 'Arriba']].map(([v, l]) => chip('lyricsPos', v, l, c.lyricsPos === v)).join('')}
        <button class="tab ${c.lyricsPos === 'custom' || c.adjusting ? 'on' : ''}" data-act="lyr-move">${c.adjusting ? 'Fijar aquí' : c.lyricsPos === 'custom' ? 'Personalizada · mover' : 'Mover…'}</button></div>
        ${c.adjusting ? '<span class="hint">Arrastra los subtítulos a donde quieras y pulsa “Fijar aquí” (o doble clic sobre ellos).</span>' : ''}</div>
      <div class="lgroup"><span class="lbl">ESTILO</span><div class="tabs">${[['shadow', 'Sombra'], ['box', 'Caja'], ['outline', 'Contorno']].map(([v, l]) => chip('lyricsStyle', v, l, c.lyricsStyle === v)).join('')}</div></div>
      <div class="lgroup"><span class="lbl">LÍNEAS</span><div class="tabs">${chip('lyricsLines', 1, '1 línea', c.lyricsLines === 1)}${chip('lyricsLines', 2, '2 líneas', c.lyricsLines !== 1)}</div></div>
      <div class="lgroup"><span class="lbl">SINCRONÍA</span><div class="tabs">
        <button class="tab" data-act="lyr-off" data-d="-500" title="Mostrar 0,5 s más tarde">−0,5</button><button class="tab" data-act="lyr-off" data-d="-100" title="Mostrar 0,1 s más tarde">−0,1</button>
        <span class="offv">${offTxt}</span>
        <button class="tab" data-act="lyr-off" data-d="100" title="Mostrar 0,1 s antes">+0,1</button><button class="tab" data-act="lyr-off" data-d="500" title="Mostrar 0,5 s antes">+0,5</button>
        ${off !== c.lyricsOffsetDefault ? '<button class="link" data-act="lyr-off" data-d="0">Restablecer</button>' : ''}</div>
        <span class="hint">Por defecto la letra aparece 0,5 s antes de la voz. “+” la adelanta, “−” la retrasa.</span></div>
      <div class="lgroup"><span class="lbl">ACORDES DE GUITARRA</span><div class="tabs"><button class="tab ${c.chords ? 'on' : ''}" data-act="open-chords">${I.guitar(12)} ${c.chords ? 'Activados · configurar' : 'Configurar acordes'}</button></div></div>
      <div class="credit">Letras de LRCLIB · ${esc(c.credit)}</div>
      ${toastHtml()}</div>`;
  }
  function viewChords() {
    const c = cfg;
    const st = c.chords ? (c.chordMessage || 'Siguiendo la cifra de Cifra Club ✓') : 'Desactivados';
    return `<div class="w s-lyr t-${themeCls()}">${layers(S.track && S.track.image)}
      <div class="lhead"><button class="ib" data-act="back-lyrics" aria-label="Volver">${I.back()}</button>
        <span class="ltitle">Acordes de guitarra</span>
        <button class="switch ${c.chords ? 'on' : ''}" data-act="ch-toggle" role="switch" aria-checked="${!!c.chords}" aria-label="Mostrar acordes"><i></i></button></div>
      <div class="lstatus ${c.chords && !c.chordMessage ? 'ok' : ''}">${esc(st)}</div>
      <div class="lgroup"><span class="hint">Se buscan por artista y canción en cifraclub.com, se leen de la página y se alinean con la letra sincronizada: los acordes aparecen sobre las palabras.</span></div>
      <div class="lgroup"><span class="lbl">MOSTRAR</span><div class="tabs">${chip('chordsPanel', 'toggle', 'Panel con diagrama', c.chordsPanel)}${chip('chordsInLyrics', 'toggle', 'Sobre la letra', c.chordsInLyrics)}</div>
        ${c.chordsInLyrics && !c.lyrics ? '<span class="hint">Activa también las letras para ver los acordes sobre las palabras.</span>' : ''}</div>
      <div class="lgroup"><span class="lbl">NOTACIÓN</span><div class="tabs">${chip('chordNotation', 'american', 'C D E', c.chordNotation !== 'latin')}${chip('chordNotation', 'latin', 'Do Re Mi', c.chordNotation === 'latin')}</div></div>
      <div class="lgroup"><span class="lbl">TAMAÑO DEL PANEL</span><div class="tabs">${[['s', 'Pequeño'], ['m', 'Mediano'], ['l', 'Grande']].map(([v, l]) => chip('chordsSize', v, l, c.chordsSize === v)).join('')}</div></div>
      <div class="lgroup"><span class="lbl">CIFRA CLUB</span><div class="tabs"><button class="tab on" data-act="cifra">${I.ext(11)} Ver la cifra</button></div>
        <span class="hint">Si encontró otra canción, abre la cifra correcta en esa ventana y el widget la toma sola.</span></div>
      <div class="credit">Acordes de Cifra Club · ${esc(c.credit)}</div>
      ${toastHtml()}</div>`;
  }

  function view() {
    if (vid.full && vid.on && S.track) return viewVideoFull();
    if (mode === 'lyrics') return viewLyrics();
    if (mode === 'chords') return viewChords();
    if (mode === 'about') return viewAbout();
    if (mode === 'cookies') return viewCookies();
    if (mode === 'account') return viewAccount();
    if (S.status === 'idle' || !S.status) return viewEmpty('Cargando YouTube…', 'Preparando el reproductor');
    if (S.status === 'loading' && !S.track) return viewEmpty('Cargando…', 'Abriendo en YouTube');
    if (!S.track) return viewNothing();
    return viewPlayer();
  }

  // ---------- render ----------
  function key() {
    return JSON.stringify([cfg.theme, cfg.size, cfg.listOpen, cfg.lyrics, cfg.last && cfg.last.videoId, A.loggedIn, A.busy, A.error, S.status, S.track && S.track.id, S.track && S.track.durationMs,
      S.liked, S.isPlaying, S.waiting, S.shuffle, S.repeat, S.ad, S.youThere, S.hasVideo, S.canSwitch, toast, S.notice, mode, vid.on, vid.full,
      S.queueIndex, S.queueTitle, (S.queue || []).length, CK.busy, CK.error]);
  }
  function render(force) {
    if (mode === 'search') { renderSearch(force); reportRect(); return; }
    if (mode === 'addpl') { renderAddPl(force); reportRect(); return; }
    if (root.querySelector('.s-search')) force = true;
    const k = key();
    if (!force && k === lastKey) { tick(); return; }
    lastKey = k;
    const prevList = root.querySelector('.list');
    const scroll = prevList ? prevList.scrollTop : 0;
    const ck = root.querySelector('#ck');
    const ckVal = ck ? ck.value : null;
    root.innerHTML = view();
    root.classList.toggle('vfullroot', vid.full && vid.on && !!S.track);
    const list = root.querySelector('.list');
    if (list) {
      const cur = list.querySelector('[data-current]');
      // scroll inside the list only (scrollIntoView would move the whole window)
      if (cur && S.queueIndex !== lastIndex) list.scrollTop = cur.offsetTop - list.clientHeight / 2 + cur.offsetHeight / 2;
      else list.scrollTop = scroll;
      lastIndex = S.queueIndex;
    }
    const ck2 = root.querySelector('#ck');
    if (ck2 && ckVal) ck2.value = ckVal;
    tick(); measure(); reportRect();
  }
  function tick() {
    if (!S.track) return;
    const p = live();
    const pct = S.track.durationMs ? Math.min(100, (p / S.track.durationMs) * 100) : 0;
    root.querySelectorAll('[data-fill]').forEach((el) => { el.style.width = pct + '%'; });
    root.querySelectorAll('[data-cur]').forEach((c) => { c.textContent = fmt(p); });
    const ring = root.querySelector('[data-ring]');
    if (ring) { const C = 2 * Math.PI * RING_R; ring.setAttribute('stroke-dashoffset', String(C * (1 - pct / 100))); }
  }
  function measure() {
    if (vid.full) return;
    const w = root.querySelector('.w');
    if (w) W.resize(w.offsetWidth, w.offsetHeight);
  }
  new ResizeObserver(measure).observe(root);

  // where the real YouTube view must sit inside the widget (CSS px = window DIP)
  let lastRect = '';
  function reportRect() {
    let r = null;
    const hole = root.querySelector('#vhole');
    if (vid.on && hole && S.hasVideo && document.visibilityState !== 'hidden') {
      const b = hole.getBoundingClientRect();
      if (b.width > 20 && b.height > 20) r = { x: Math.round(b.left), y: Math.round(b.top), width: Math.round(b.width), height: Math.round(b.height) };
    }
    const k = JSON.stringify(r);
    if (k !== lastRect) { lastRect = k; W.videoRect(r); }
  }
  window.addEventListener('resize', reportRect);
  setInterval(reportRect, 400);

  // ---------- search ----------
  const SR = { q: '', type: 'all', loading: false, results: null, error: null, mine: null, stack: [], seq: 0 };
  let lastShell = '', lastBody = '', searchTimer = null;
  const TABS = [['all', 'Todo'], ['track', 'Canciones'], ['ytvideo', 'Videos'], ['artist', 'Artistas'], ['album', 'Álbumes'], ['playlist', 'Playlists'], ['podcast', 'Podcasts']];

  function openSearch() {
    mode = 'search'; W.focus(); render(true);
    const q = root.querySelector('#q');
    if (q) { q.focus(); q.select(); }
    if (!SR.mine) loadMine();
  }
  function closeSearch() { mode = 'player'; SR.stack = []; render(true); }
  async function loadMine() {
    const r = await W.myPlaylists();
    SR.mine = r.ok ? r.data : [];
    render();
  }
  function runSearch(now) {
    clearTimeout(searchTimer);
    const go = async () => {
      const q = SR.q.trim();
      if (!q) { SR.results = null; SR.loading = false; SR.error = null; render(); return; }
      const seq = ++SR.seq;
      SR.loading = true; render();
      const r = await W.search(q, SR.type);
      if (seq !== SR.seq) return;
      SR.loading = false;
      SR.results = r.ok ? r.data : null;
      SR.error = r.ok ? null : r.error;
      render();
      const b = root.querySelector('.sbody'); if (b) b.scrollTop = 0;
    };
    if (now) go(); else searchTimer = setTimeout(go, 380);
  }
  async function openDetail(kind, id) {
    SR.stack.push({ kind, id, loading: true });
    render();
    const r = await W.detail(kind, id);
    const top = SR.stack[SR.stack.length - 1];
    if (!top || top.id !== id) return;
    SR.stack[SR.stack.length - 1] = r.ok ? { ...r.data, loading: false } : { kind, id, loading: false, error: r.error };
    render();
    const b = root.querySelector('.sbody'); if (b) b.scrollTop = 0;
  }

  function searchShell() {
    return `<div class="w s-search t-${themeCls()}">${layers(S.track && S.track.image)}
      <div class="shead">
        <button class="ib" data-act="back" aria-label="Volver">${I.back()}</button>
        <label class="sbox">${I.search(14)}<input id="q" type="search" spellcheck="false" autocomplete="off" placeholder="Canciones, artistas, álbumes, videos…" aria-label="Buscar en YouTube"></label>
        <button class="ib" data-act="account" aria-label="Cuenta" title="${A.loggedIn ? 'Sesión iniciada' : 'Iniciar sesión'}" style="${A.loggedIn ? 'color:var(--accent)' : ''}">${I.user(16)}</button>
      </div>
      <div class="sbody"></div><div class="sfoot"></div></div>`;
  }
  const thumb = (url, round, wide) => `<div class="art ${url ? '' : 'ph'} ${round ? 'round' : ''} ${wide ? 'wide' : ''}" ${bg(url)}></div>`;
  const playAttrs = (o) => `data-play="1" data-site="${o.site || 'music'}" ${o.v ? `data-v="${esc(o.v)}"` : ''} ${o.list ? `data-list="${esc(o.list)}"` : ''}`;
  const KIND_TAG = { video: 'VIDEO', episode: 'EPISODIO' };

  function trackRows(list, listId) {
    const cur = S.track && S.track.id;
    return list.map((t, i) => {
      const site = t.kind === 'ytvideo' ? 'yt' : 'music';
      const on = t.videoId === cur;
      return `<button class="tr ${on ? 'cur' : ''}" ${playAttrs({ site, v: t.videoId, list: listId || t.playlistId })}>
        <span class="n">${on ? eq() : i + 1}</span>${thumb(t.thumb, false, t.kind === 'ytvideo' || t.kind === 'video')}
        <span class="meta"><span class="title">${esc(t.name)}${KIND_TAG[t.kind] && !listId ? `<span class="tag">${KIND_TAG[t.kind]}</span>` : ''}</span><span class="artist">${esc(t.sub || t.artists)}</span></span>
        <span class="d">${t.durationMs ? fmt(t.durationMs) : ''}</span></button>`;
    }).join('');
  }
  function itemRows(list) {
    return list.map((it) => {
      const listId = it.playlistId || (it.kind === 'playlist' && it.browseId && it.browseId.startsWith('VL') ? it.browseId.slice(2) : null);
      return `<div class="ri"><button class="ro" data-open="${it.kind}" data-id="${esc(it.browseId)}">${thumb(it.thumb, it.kind === 'artist')}
          <span class="meta"><span class="title">${esc(it.name)}</span><span class="artist">${esc(it.sub)}</span></span></button>
        ${listId ? `<button class="ib sp" ${playAttrs({ list: listId })} aria-label="Reproducir ${esc(it.name)}">${I.play(14)}</button>` : ''}</div>`;
    }).join('');
  }
  const sec = (label, html) => (html ? `<div class="sec">${label}</div>${html}` : '');

  function bodyHome() {
    if (!A.loggedIn) return `<div class="note pad">Escribe arriba para buscar en YouTube Music y YouTube.<br><br><button class="link" data-act="account">Inicia sesión</button> para ver tus playlists, usar “Me gusta” y agregar temas a tus listas.</div>`;
    if (!SR.mine) return `<div class="note pad">Cargando tus playlists…</div>`;
    if (!SR.mine.length) return `<div class="note pad">Escribe arriba para buscar en YouTube Music y YouTube.</div>`;
    return sec('TUS PLAYLISTS', itemRows(SR.mine));
  }
  function bodyResults() {
    const tabs = `<div class="tabs" role="tablist">${TABS.map(([v, l]) => `<button role="tab" aria-selected="${SR.type === v}" class="tab ${SR.type === v ? 'on' : ''}" data-tab="${v}">${l}</button>`).join('')}</div>`;
    if (SR.error) return tabs + `<div class="err m">${esc(SR.error)}</div>`;
    if (!SR.results) return tabs + `<div class="note pad">${SR.loading ? 'Buscando…' : ''}</div>`;
    const R = SR.results;
    const html = sec('CANCIONES', R.tracks.length ? trackRows(R.tracks.slice(0, SR.type === 'all' ? 6 : 30)) : '') +
      sec(SR.type === 'ytvideo' ? 'VIDEOS DE YOUTUBE' : 'VIDEOS', R.videos.length ? trackRows(R.videos.slice(0, SR.type === 'all' ? 4 : 30)) : '') +
      sec('ARTISTAS', itemRows(R.artists.slice(0, SR.type === 'all' ? 3 : 30))) + sec('ÁLBUMES', itemRows(R.albums)) + sec('PLAYLISTS', itemRows(R.playlists.slice(0, SR.type === 'all' ? 4 : 30))) +
      sec('PODCASTS', itemRows(R.podcasts)) + sec('EPISODIOS', R.episodes.length ? trackRows(R.episodes.slice(0, SR.type === 'all' ? 3 : 30)) : '');
    return tabs + (html || `<div class="note pad">Sin resultados para “${esc(SR.q)}”.</div>`) + (SR.loading ? '<div class="loading" aria-hidden="true"></div>' : '');
  }
  function bodyDetail(d) {
    if (d.loading) return `<div class="note pad">Cargando…</div>`;
    if (d.error) return `<div class="err m">${esc(d.error)}</div>`;
    const first = d.tracks && d.tracks[0];
    const playBtn = d.kind === 'artist'
      ? (first ? `<button class="btn sm" ${playAttrs({ v: first.videoId })}>${I.play(13)} Reproducir</button>` : '')
      : (d.playlistId || first ? `<button class="btn sm" ${playAttrs({ v: first && first.videoId, list: d.playlistId })}>${I.play(13)} Reproducir</button>` : '');
    const head = `<div class="dhead">${thumb(d.image || d.thumb, d.kind === 'artist')}
      <div class="meta"><span class="kind">${{ album: 'ÁLBUM', playlist: 'PLAYLIST', artist: 'ARTISTA', podcast: 'PODCAST' }[d.kind]}</span>
      <span class="title">${esc(d.name)}</span><span class="artist">${esc(d.sub)}</span>${playBtn}</div></div>`;
    let list = '';
    if (d.kind === 'artist') list = sec('CANCIONES', d.tracks.length ? trackRows(d.tracks) : '') + sec('DISCOGRAFÍA Y LISTAS', itemRows(d.albums || []));
    else if (d.tracks && d.tracks.length) list = sec(d.kind === 'podcast' ? 'EPISODIOS' : 'TEMAS', trackRows(d.tracks, d.playlistId));
    else list = `<div class="note pad">No pude cargar el contenido, pero puedes reproducirlo completo.</div>`;
    return head + list;
  }
  function footHtml() {
    if (!S.track) return '';
    return `<div class="nowbar ${S.isPlaying ? 'playing' : ''}">${thumb(S.track.thumb)}
      <span class="meta"><span class="title">${esc(S.track.name)}</span><span class="artist">${esc(S.track.artists)}</span></span>
      ${prevBtn(14)}<button class="ib" data-cmd="toggle" aria-label="${S.isPlaying ? 'Pausar' : 'Reproducir'}">${S.isPlaying ? I.pause(16) : I.play(16)}</button>${nextBtn(14)}</div>`;
  }
  function renderSearch(force) {
    const shellKey = [cfg.theme, A.loggedIn].join('|');
    if (force || !root.querySelector('.s-search:not(.s-addpl)') || shellKey !== lastShell) {
      const keep = (root.querySelector('#q') || {}).value;
      root.innerHTML = searchShell();
      root.classList.remove('vfullroot');
      lastShell = shellKey; lastBody = ''; lastKey = '';
      const q = root.querySelector('#q');
      q.value = keep != null ? keep : SR.q;
      q.addEventListener('input', () => { SR.q = q.value; SR.stack = []; runSearch(false); });
      q.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { SR.stack = []; runSearch(true); }
        if (e.key === 'Escape') { e.preventDefault(); goBack(); }
      });
    }
    const top = SR.stack[SR.stack.length - 1];
    const body = top ? bodyDetail(top) : SR.q.trim() ? bodyResults() : bodyHome();
    if (body !== lastBody) {
      const el = root.querySelector('.sbody');
      const st = el.scrollTop;
      el.innerHTML = body; el.scrollTop = st; lastBody = body;
    }
    const foot = footHtml();
    const f = root.querySelector('.sfoot');
    if (f.dataset.k !== foot) { f.innerHTML = foot; f.dataset.k = foot; }
    measure();
  }
  function goBack() {
    if (mode === 'addpl') { mode = 'player'; render(true); return; }
    if (SR.stack.length) { SR.stack.pop(); render(); return; }
    closeSearch();
  }

  // ---------- add to playlist / new playlist ----------
  const AP = { list: null, error: null, busy: null, creating: false, done: {} };
  let lastAp = '';
  function openAddPl() {
    if (!S.track) return;
    if (!A.loggedIn) { mode = 'account'; render(true); return; }
    AP.list = null; AP.error = null; AP.busy = null; AP.creating = false; AP.done = {};
    mode = 'addpl'; W.focus(); render(true);
    loadAddOptions();
  }
  async function loadAddOptions() {
    const r = await W.addplOptions();
    AP.list = r.ok ? r.data : [];
    AP.error = r.ok ? null : r.error;
    render(true);
  }
  function apBody() {
    let h = `<div class="ri"><button class="ro" data-act="newpl"><div class="art pl-new">${I.plus(18)}</div>
      <span class="meta"><span class="title">Nueva playlist</span><span class="artist">Se crea privada con lo que suena</span></span></button></div>`;
    if (AP.creating) h += `<div class="newbox"><input id="plname" type="text" maxlength="100" spellcheck="false" placeholder="Nombre de la playlist" aria-label="Nombre de la nueva playlist">
        <button class="btn" data-act="newpl-ok" ${AP.busy ? 'disabled' : ''}>${AP.busy === 'new' ? 'Creando…' : 'Crear'}</button></div>`;
    if (AP.error) h += `<div class="note pad err">${esc(AP.error)}</div>`;
    if (!AP.list) h += `<div class="note pad">Cargando tus playlists…</div>`;
    else if (!AP.list.length) h += `<div class="note pad">No tienes playlists propias todavía. Crea una arriba.</div>`;
    else h += sec('TUS PLAYLISTS', AP.list.map((p) => {
      const has = p.contains || AP.done[p.id];
      return `<div class="ri"><button class="ro" data-addpl="${esc(p.id)}" data-name="${esc(p.name)}" ${AP.busy || has ? 'disabled' : ''}>${thumb(p.thumb)}
          <span class="meta"><span class="title">${esc(p.name)}</span><span class="artist">${has ? 'Ya está en esta playlist' : esc(p.sub)}</span></span>
          <span class="addmark ${has ? 'ok' : ''}">${AP.busy === p.id ? '…' : has ? I.check() : I.plus(14)}</span></button></div>`;
    }).join(''));
    return h;
  }
  function renderAddPl(force) {
    const t = S.track || { name: '', artists: '' };
    const body = apBody();
    const k = [cfg.theme, t.id, body].join('|');
    if (!force && k === lastAp && root.querySelector('.s-addpl')) return;
    lastAp = k; lastKey = ''; lastShell = '';
    const inp = root.querySelector('#plname');
    const keepName = inp ? inp.value : null, hadFocus = inp && document.activeElement === inp;
    const sc = root.querySelector('.s-addpl .sbody');
    const st = sc ? sc.scrollTop : 0;
    root.classList.remove('vfullroot');
    root.innerHTML = `<div class="w s-search s-addpl t-${themeCls()}">${layers(t.image)}
      <div class="shead"><button class="ib" data-act="back" aria-label="Volver">${I.back()}</button>
        <div class="aphead"><span class="title">Agregar a playlist</span><span class="artist">${esc(t.name)} · ${esc(t.artists)}</span></div></div>
      <div class="sbody">${body}</div></div>`;
    root.querySelector('.sbody').scrollTop = st;
    const ni = root.querySelector('#plname');
    if (ni) {
      if (keepName !== null) ni.value = keepName;
      if (hadFocus || (AP.creating && keepName === null)) ni.focus();
      ni.addEventListener('keydown', (e) => { if (e.key === 'Enter') createPl(); if (e.key === 'Escape') { AP.creating = false; render(true); } });
    }
    measure();
  }
  async function addPl(id, name) {
    if (AP.busy) return;
    AP.busy = id; AP.error = null; render(true);
    const r = await W.addToPlaylist(id);
    AP.busy = null;
    if (!r.ok) { AP.error = r.error; render(true); return; }
    AP.done[id] = true;
    mode = 'player'; render(true);
    showToast(`Agregado a «${name}»`);
  }
  async function createPl() {
    const ni = root.querySelector('#plname');
    const name = ni ? ni.value.trim() : '';
    if (!name) { if (ni) ni.focus(); return; }
    if (AP.busy) return;
    AP.busy = 'new'; AP.error = null; render(true);
    const r = await W.createPlaylist(name);
    AP.busy = null;
    if (!r.ok) { AP.error = r.error; render(true); return; }
    mode = 'player'; render(true);
    showToast(`Playlist privada «${r.data.name}» creada`);
  }

  function showToast(t, ms = 2600) {
    toast = t; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast = null; render(); }, ms);
    render();
  }

  // ---------- events ----------
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button, [data-seek]');
    if (!b) return;
    if (b.hasAttribute('data-seek')) {
      const r = b.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      if (S.track && S.track.durationMs) { const ms = ratio * S.track.durationMs; W.cmd({ type: 'seek', ms }); S.progressMs = ms; S.at = Date.now(); tick(); }
      return;
    }
    if (b.dataset.cmd) { W.cmd({ type: b.dataset.cmd }); return; }
    if (b.dataset.play) {
      W.cmd({ type: 'play', site: b.dataset.site, videoId: b.dataset.v || null, list: b.dataset.list || null });
      if (mode === 'search') closeSearch();
      return;
    }
    if (b.dataset.playlist) { W.cmd({ type: 'play', site: 'music', list: b.dataset.playlist }); return; }
    if (b.dataset.jump !== undefined) { W.cmd({ type: 'jump', index: Number(b.dataset.jump) }); return; }
    if (b.dataset.addpl) { addPl(b.dataset.addpl, b.dataset.name || 'la playlist'); return; }
    if (b.dataset.open) { if (b.dataset.id) openDetail(b.dataset.open, b.dataset.id); return; }
    if (b.dataset.tab) { SR.type = b.dataset.tab; runSearch(true); return; }
    if (b.dataset.lset) {
      const k = b.dataset.lset;
      const v = b.dataset.val === 'toggle' ? !cfg[k] : k === 'lyricsLines' ? Number(b.dataset.val) : b.dataset.val;
      W.set(k, v);
      return;
    }
    switch (b.dataset.act) {
      case 'menu': W.menu(); break;
      case 'search': openSearch(); break;
      case 'like': W.cmd({ type: 'like' }); break;
      case 'addpl': openAddPl(); break;
      case 'newpl': AP.creating = !AP.creating; render(true); break;
      case 'newpl-ok': createPl(); break;
      case 'lyrics': case 'lyr-toggle': W.set('lyrics', !cfg.lyrics); break;
      case 'lyr-move': if (!cfg.lyrics) W.set('lyrics', true); W.lyricsAdjust(!cfg.adjusting); break;
      case 'lyr-off': { const d = Number(b.dataset.d); W.set('lyricsOffset', d === 0 ? cfg.lyricsOffsetDefault : Math.round(((cfg.lyricsOffset || 0) + d) / 100) * 100); break; }
      case 'open-chords': mode = 'chords'; render(true); break;
      case 'back-lyrics': mode = 'lyrics'; render(true); break;
      case 'ch-toggle': W.set('chords', !cfg.chords); break;
      case 'cifra': W.cifra(); break;
      case 'video': W.video(); break;
      case 'vfull': W.videoFull(true); break;
      case 'vfull-exit': W.videoFull(false); break;
      case 'av-video': W.cmd({ type: 'av', video: true }); break;
      case 'av-song': W.cmd({ type: 'av', video: false }); break;
      case 'list': W.set('listOpen', !cfg.listOpen); break;
      case 'back-player': if (cfg.adjusting) W.lyricsAdjust(false); mode = 'player'; render(true); break;
      case 'back': goBack(); break;
      case 'account': mode = 'account'; W.focus(); render(true); break;
      case 'login': W.login(false); break;
      case 'login-alt': W.login(true); break;
      case 'cookies': mode = 'cookies'; W.focus(); render(true); break;
      case 'ck-import': importCk(); break;
      case 'open-log': W.open('log'); break;
      case 'hide': W.hide(); break;
    }
  });
  async function importCk() {
    const t = (root.querySelector('#ck') || {}).value || '';
    if (!t.trim()) return;
    CK.busy = true; CK.error = null; render(true);
    const r = await W.importCookies(t);
    CK.busy = false;
    if (!r.ok) { CK.error = r.error; render(true); return; }
    mode = 'player'; render(true);
  }

  // dragging: press anywhere that is not a control and move (manual drag keeps hover working)
  let press = null, dragged = false;
  root.addEventListener('pointerdown', (e) => {
    if (vid.full) return;
    if (e.button !== 0 || e.target.closest('button, input, textarea, label, .list, .sbody, [data-seek], #vhole')) return;
    press = { x: e.screenX, y: e.screenY, id: e.pointerId };
    dragged = false;
    root.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', (e) => {
    if (!press || dragged) return;
    if (Math.abs(e.screenX - press.x) + Math.abs(e.screenY - press.y) > 4) { dragged = true; W.dragStart(); }
  });
  const endPress = (e) => {
    if (!press) return;
    try { root.releasePointerCapture(press.id); } catch { /* ignore */ }
    if (dragged) W.dragEnd();
    else if (e.type === 'pointerup' && S.track && (cfg.size === 'drop' || cfg.size === 'round') && !e.target.closest('button')) W.set('size', 'normal');
    press = null;
  };
  root.addEventListener('pointerup', endPress);
  root.addEventListener('pointercancel', endPress);
  root.addEventListener('lostpointercapture', (e) => { if (press && dragged) endPress(e); });
  root.addEventListener('contextmenu', (e) => {
    if (e.target.closest('input, textarea')) return;
    e.preventDefault();
    if (e.target.closest('[data-act="lyrics"]')) { mode = 'lyrics'; render(true); return; }
    W.menu();
  });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && vid.full) W.videoFull(false); });

  // wheel over the widget: volume
  let volTimer = null, pendingVol = null;
  root.addEventListener('wheel', (e) => {
    if (e.target.closest('.list, .sbody') || S.volume == null) return;
    e.preventDefault();
    const base = pendingVol != null ? pendingVol : S.volume;
    pendingVol = Math.max(0, Math.min(100, base + (e.deltaY < 0 ? 5 : -5)));
    showToast(`Volumen ${pendingVol}%`, 1200);
    clearTimeout(volTimer);
    volTimer = setTimeout(() => { W.cmd({ type: 'volume', value: pendingVol }); S.volume = pendingVol; pendingVol = null; }, 200);
  }, { passive: false });

  // ---------- wiring ----------
  W.onSettings((s) => {
    const prev = cfg, first = !gotSettings;
    gotSettings = true; cfg = s;
    if (first) { render(true); return; }
    if (mode === 'player' && s.lyrics && prev.lyricsStatus === 'loading' && (s.lyricsStatus === 'none' || s.lyricsStatus === 'plain')) { showToast('Sin letra sincronizada para este tema'); return; }
    if (mode === 'player' && s.lyrics && !prev.lyrics) showToast('Letras activadas · clic derecho en el botón para configurarlas');
    if (mode === 'player' && !s.lyrics && prev.lyrics) showToast('Letras desactivadas');
    if (s.chords && !prev.chords) showToast('Acordes de Cifra Club activados');
    render(mode === 'search' || mode === 'addpl' ? false : true);
  });
  W.onAuth((a) => {
    const was = A.loggedIn;
    A = a;
    if (a.loggedIn && !was) { SR.mine = null; if (mode === 'account' || mode === 'cookies') mode = 'player'; }
    render(true);
  });
  W.onToast((t) => showToast(t));
  W.onOpenSearch(() => openSearch());
  W.onOpenView((v) => { if (['lyrics', 'chords', 'about', 'cookies', 'account'].includes(v)) { mode = v; render(true); } });
  W.onVideoState((v) => {
    const wasFull = vid.full;
    vid.on = !!v.on; vid.full = !!v.full;
    if (v.hasVideo !== undefined) { if (S.hasVideo !== v.hasVideo || S.canSwitch !== v.canSwitch) { S.hasVideo = v.hasVideo; S.canSwitch = v.canSwitch; render(); } return; }
    if (vid.on && mode !== 'player' && mode !== 'search') mode = 'player';
    if (vid.full !== wasFull && mode === 'search') mode = 'player';
    render(true);
  });
  W.onState((s) => { S = s; render(); });

  setInterval(tick, 250);
  render(true);
})();
