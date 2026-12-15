// TubeWidget — mini reproductor flotante para YouTube y YouTube Music. Diseñado por Meinmundy.
const { app, BrowserWindow, ipcMain, Tray, Menu, shell, screen, globalShortcut, nativeImage, session, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

const APP = 'TubeWidget';
const CREDIT = 'Diseñado por Meinmundy';
app.setName(APP);
app.setPath('userData', path.join(app.getPath('appData'), APP));
app.setAppUserModelId('com.meinmundy.tubewidget');
// keep playback smooth while the widget is hidden; let YouTube start playing without a click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-media-suspend');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const VERSION = app.getVersion();
const file = (n) => path.join(app.getPath('userData'), n);

// ---------- diagnostic log: %APPDATA%\TubeWidget\tubewidget.log ----------
function logLine(msg) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    const f = file('tubewidget.log');
    if (fs.existsSync(f) && fs.statSync(f).size > 512 * 1024) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, `${new Date().toISOString()} ${msg}\n`);
  } catch { /* ignore */ }
}
process.on('uncaughtException', (e) => logLine('uncaught: ' + (e && e.stack || e)));
process.on('unhandledRejection', (e) => logLine('unhandled: ' + (e && e.stack || e)));

// ---------- single instance; a newer version replaces an older one ----------
const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
let handingOver = false;
if (!app.requestSingleInstanceLock({ version: VERSION })) {
  let run = null;
  try { run = JSON.parse(fs.readFileSync(file('running.json'), 'utf8')); } catch { run = null; }
  if (run && run.version && cmpVer(VERSION, run.version) > 0 && run.pid) {
    // the old one received our version through 'second-instance' and is closing; wait, then start again
    handingOver = true;
    logLine(`v${VERSION}: replacing running v${run.version} (pid ${run.pid})`);
    const t0 = Date.now();
    const wait = setInterval(() => {
      if (!alive(run.pid) || Date.now() - t0 > 12000) { clearInterval(wait); app.relaunch(); app.exit(0); }
    }, 300);
  } else {
    app.exit(0);
  }
}

const { InnerTube } = require('./yt/innertube');
const { Engine } = require('./engine');
const lyrics = require('./lyrics');
const ChordTheory = require('./chords/theory.js');
const { createCifra, cleanTitle } = require('./cifra/cifra.js');
const sheet = require('./cifra/parse.js');

const SHADOW = 28;
const PARTITION = 'persist:tubewidget';
const DEFAULTS = {
  theme: 'glass', size: 'normal', mode: 'floating', listOpen: false, center: null, startup: false,
  lyrics: false, lyricsSize: 'm', lyricsPos: 'bottom', lyricsStyle: 'shadow', lyricsLines: 2, lyricsOffset: 500, lyricsAnchor: null,
  chords: false, chordsPanel: true, chordsInLyrics: true, chordNotation: 'american', chordsSize: 'm', chordAnchor: null,
  volume: null, last: null, loginAlt: false
};
const THEME_ACCENT = { glass: '#ffffff', youtube: '#ff0033', ytmusic: '#ff2d55', light: '#e0002b' };
const LYR_SIZES = { xs: 24, s: 32, m: 40, l: 52, xl: 66, xxl: 84 };
const CHORD_SCALE = { s: 0.85, m: 1, l: 1.25 };
const HOTKEYS = { toggle: 'Control+Alt+S', search: 'Control+Alt+F', lyrics: 'Control+Alt+L', video: 'Control+Alt+V', chords: 'Control+Alt+K' };

let win = null, tray = null, engine = null, it = null;
let settings = { ...DEFAULTS };
let lastSize = { w: 380, h: 120 };
let applyingBounds = false;
let auth = { loggedIn: false, busy: false, error: null, checked: false };
let video = { on: false, full: false };

// ---------- settings ----------
function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file('settings.json'), 'utf8')) }; } catch { settings = { ...DEFAULTS }; }
}
let saveTimer = null;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { fs.writeFileSync(file('settings.json'), JSON.stringify(settings, null, 2)); } catch { /* ignore */ } }, 250);
}

// ---------- widget window ----------
const iconPath = () => path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

function createWindow() {
  win = new BrowserWindow({
    width: lastSize.w + SHADOW * 2, height: lastSize.h + SHADOW * 2, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true,
    title: APP, icon: iconPath(),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false }
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { placeWindow(); win.showInactive(); });
  win.on('moved', () => {
    if (applyingBounds || video.full) return;
    const b = win.getBounds();
    settings.center = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    if (settings.mode === 'top') { settings.mode = 'floating'; pushSettings(); rebuildMenus(); }
    saveSettings();
  });
  win.on('system-context-menu', (e) => { e.preventDefault(); buildMenu().popup({ window: win }); });
  win.on('show', () => engine && engine.setSlow(false));
  win.on('hide', () => engine && engine.setSlow(!video.on));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('did-finish-load', () => { pushSettings(); pushAuth(); if (engine) send('state', engine.state); sendVideo(); });
  win.webContents.on('render-process-gone', (_e, d) => logLine('widget renderer gone: ' + d.reason));
}
const send = (ch, v) => { if (win && !win.isDestroyed()) win.webContents.send(ch, v); };

function placeWindow() {
  if (!win || video.full) return;
  const w = Math.round(lastSize.w + SHADOW * 2), h = Math.round(lastSize.h + SHADOW * 2);
  let x, y;
  if (settings.mode === 'top') {
    const wa = screen.getDisplayNearestPoint(settings.center || screen.getCursorScreenPoint()).workArea;
    x = Math.round(wa.x + (wa.width - w) / 2);
    y = Math.round(wa.y - SHADOW + 10);
  } else {
    let c = settings.center;
    if (!c || !screen.getAllDisplays().some((d) => inside(c, d.workArea))) {
      const wa = screen.getPrimaryDisplay().workArea;
      c = { x: wa.x + wa.width - 260, y: wa.y + wa.height - 160 };
      settings.center = c;
    }
    x = Math.round(c.x - w / 2); y = Math.round(c.y - h / 2);
    const wa = screen.getDisplayNearestPoint(c).workArea;
    const M = 12 - SHADOW;
    x = Math.min(Math.max(x, wa.x + M), wa.x + wa.width - w - M);
    y = Math.min(Math.max(y, wa.y + M), wa.y + wa.height - h - M);
  }
  applyingBounds = true;
  win.setBounds({ x, y, width: w, height: h });
  setTimeout(() => { applyingBounds = false; }, 150);
}
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

function toggleVisible() {
  if (!win) return;
  if (win.isVisible()) { if (video.full) exitFull(); win.hide(); } else { placeWindow(); win.showInactive(); }
  rebuildMenus();
}

// ---------- renderer messaging ----------
function publicSettings() {
  return {
    theme: settings.theme, size: settings.size, mode: settings.mode, listOpen: settings.listOpen, credit: CREDIT, version: VERSION,
    lyrics: !!settings.lyrics, lyricsSize: settings.lyricsSize, lyricsPos: settings.lyricsPos, lyricsStyle: settings.lyricsStyle, lyricsLines: settings.lyricsLines,
    lyricsOffset: settings.lyricsOffset || 0, lyricsOffsetDefault: DEFAULTS.lyricsOffset, lyricsStatus: lyr.status, adjusting: ovAdjusting,
    chords: !!settings.chords, chordsPanel: settings.chordsPanel !== false, chordsInLyrics: settings.chordsInLyrics !== false, chordNotation: settings.chordNotation,
    chordsSize: settings.chordsSize, chordMessage: settings.chords ? cifraStatusText() : null,
    last: settings.last, hotkeys: { toggle: 'Ctrl+Alt+S', search: 'Ctrl+Alt+F', lyrics: 'Ctrl+Alt+L', video: 'Ctrl+Alt+V' }
  };
}
function pushSettings() { send('settings', publicSettings()); }
function pushAuth() { send('auth', { loggedIn: auth.loggedIn, busy: auth.busy, error: auth.error, checked: auth.checked }); }
function sendVideo(extra = {}) { send('video-state', { on: video.on, full: video.full, ...extra }); }
function toast(text) { send('toast', String(text || '')); }

async function checkAuth() {
  if (!it) return;
  const was = auth.loggedIn;
  auth.loggedIn = await it.loggedIn();
  auth.checked = true;
  if (was !== auth.loggedIn) { logLine(`logged in: ${auth.loggedIn}`); rebuildMenus(); }
  pushAuth();
}

// ---------- engine (hidden YouTube page) ----------
let lastSaveLast = 0;
let queueKey = '', queueBusy = false;
function startEngine() {
  const ses = session.fromPartition(PARTITION);
  const ua = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome.split('.')[0]}.0.0.0 Safari/537.36`;
  // Only the hidden player page gets a Chrome-like user agent. The session keeps Chromium's own one, so the
  // Google sign-in window sends a user agent that matches its client hints (sec-ch-ua); a mismatch is blocked.
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(['fullscreen', 'clipboard-sanitized-write'].includes(perm)));
  engine = new Engine({ win, partition: PARTITION, log: logLine, userAgent: ua });
  it = new InnerTube({ session: ses, getPage: () => ({ wc: engine.wc, site: engine.site }), log: logLine });
  engine.on('client', ({ site, ver, gl }) => it.setClient(site, ver, gl));
  engine.on('notice', (t) => toast(t));
  engine.on('state', (s) => {
    send('state', s);
    onLyricsState(s);
    if (s.track && Date.now() - lastSaveLast > 8000) {
      lastSaveLast = Date.now();
      settings.last = { site: s.site, videoId: s.track.id, list: s.list || null, t: Math.round(s.progressMs / 1000), title: s.track.name, artists: s.track.artists, thumb: s.track.thumb };
      saveSettings();
    }
    if (s.track) maybeQueue(s);
    if (video.on && s.status === 'nothing') videoOff();
    rebuildMenusSoon();
  });
  engine.on('track', () => { if (settings.chords) cifra.onTrack(curTrack(), true); });
  engine.on('video-avail', (v) => sendVideo({ hasVideo: v.hasVideo, canSwitch: v.canSwitch }));
  engine.start(process.env.TW_TEST_URL || null); // home page; the user resumes the last song from the widget
  if (process.env.TW_TEST_URL) { // automated integration test only
    setTimeout(() => { logLine('TEST state ' + JSON.stringify(engine.state).slice(0, 400)); videoOn(); }, 4000);
    setTimeout(() => command({ type: 'like' }), 6000);
    setTimeout(() => { command({ type: 'next' }); command({ type: 'seek', ms: 20000 }); }, 6500);
    setTimeout(() => logLine('TEST after ' + JSON.stringify({ liked: engine.state.liked, p: engine.state.progressMs, title: engine.raw && engine.raw.title })), 8000);
    setTimeout(() => enterFull(), 9000);
  }
  checkAuth();
  setInterval(checkAuth, 60000);
}
const curTrack = () => (engine && engine.state && engine.state.track) || null;

async function maybeQueue(s) {
  const t = s.track;
  const key = `${s.site}|${s.list || ''}|${s.list ? '' : t.id}`;
  const missing = s.queueIndex < 0 && s.queue && s.queue.length;
  if ((key === queueKey && !missing) || queueBusy) return;
  queueKey = key; queueBusy = true;
  try {
    const q = await it.queue(s.site, t.id, s.list);
    engine.setQueue({ key, items: q.items.slice(0, 200), title: q.title || '', playlistId: q.playlistId, suggestions: !!q.suggestions });
  } catch (e) { logLine('queue failed: ' + e.message); }
  queueBusy = false;
}

// ---------- lyrics overlay ----------
let overlay = null, ovAdjusting = false;
let lyr = { trackId: null, status: 'off', lines: [] };
let lyrSeq = 0;

function overlayBounds() {
  const fsz = LYR_SIZES[settings.lyricsSize] || 40;
  const two = settings.lyricsLines !== 1;
  const anchor = settings.lyricsPos === 'custom' && settings.lyricsAnchor;
  const wa = screen.getDisplayNearestPoint(anchor || settings.center || screen.getCursorScreenPoint()).workArea;
  const chip = settings.chords && settings.chordsInLyrics !== false ? fsz * 0.74 + fsz * 0.18 : 0;
  const h = Math.round(fsz * 1.25 * 2 + (two ? fsz * 0.58 * 1.25 + fsz * 0.18 : 0) + chip + fsz * 0.44 + 44);
  const w = Math.round(Math.min(wa.width * 0.92, Math.max(640, fsz * 26)));
  let cx = wa.x + wa.width / 2, y;
  if (anchor) { cx = anchor.x; y = anchor.y - h / 2; }
  else if (settings.lyricsPos === 'top') y = wa.y + wa.height * 0.04;
  else if (settings.lyricsPos === 'center') y = wa.y + (wa.height - h) / 2;
  else y = wa.y + wa.height - h - wa.height * 0.05;
  let x = cx - w / 2;
  x = Math.min(Math.max(x, wa.x), wa.x + wa.width - w);
  y = Math.min(Math.max(y, wa.y), wa.y + wa.height - h);
  return { x: Math.round(x), y: Math.round(y), width: w, height: h };
}
function ensureOverlay() {
  if (overlay && !overlay.isDestroyed()) return overlay;
  overlay = new BrowserWindow({
    ...overlayBounds(), show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, focusable: false, alwaysOnTop: true, title: `${APP} · Letras`,
    webPreferences: { preload: path.join(__dirname, 'overlay', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.loadFile(path.join(__dirname, 'overlay', 'index.html'));
  overlay.webContents.on('did-finish-load', sendOverlayAll);
  overlay.webContents.on('will-navigate', (e) => e.preventDefault());
  overlay.on('closed', () => { overlay = null; });
  return overlay;
}
const ovCfg = () => ({ fontSize: LYR_SIZES[settings.lyricsSize] || 40, style: settings.lyricsStyle, lines: settings.lyricsLines === 1 ? 1 : 2, offsetMs: settings.lyricsOffset || 0, adjusting: ovAdjusting, showChord: !!settings.chords && settings.chordsInLyrics !== false, chordSource: 'cifra', notation: settings.chordNotation, accent: THEME_ACCENT[settings.theme] || '#ffffff' });
function ovState(s) {
  s = s || (engine && engine.state) || {};
  return { trackId: s.track ? s.track.id : null, progressMs: s.progressMs || 0, at: s.at || Date.now(), isPlaying: !!s.isPlaying && !s.ad };
}
function sendOverlayAll() {
  if (!overlay || overlay.isDestroyed()) return;
  overlay.webContents.send('ovl-cfg', ovCfg());
  overlay.webContents.send('ovl-cifra', cifraAligned);
  overlay.webContents.send('ovl-lyrics', lyr);
  overlay.webContents.send('ovl-state', ovState());
}
const wantOverlay = (s) => ovAdjusting || (!!settings.lyrics && s && s.track && s.status === 'playing' && !s.ad && (lyr.status === 'synced' || lyr.status === 'instrumental'));
function updateOverlay() {
  if (!settings.lyrics && !ovAdjusting) { if (overlay && !overlay.isDestroyed()) overlay.hide(); return; }
  const o = ensureOverlay();
  o.setBounds(overlayBounds());
  sendOverlayAll();
  const show = wantOverlay(engine && engine.state);
  if (show && !o.isVisible()) o.showInactive();
  if (!show && o.isVisible()) o.hide();
}
function setLyr(next) { lyr = next; realign(); pushSettings(); updateOverlay(); }
const needLyrics = () => !!settings.lyrics || !!settings.chords;

async function loadLyricsFor(track) {
  const seq = ++lyrSeq;
  setLyr({ trackId: track.id, status: 'loading', lines: [] });
  const r = await lyrics.forTrack({ id: track.id, name: track.lyricName || track.name, mainArtist: track.mainArtist, album: track.album, durationMs: track.durationMs });
  if (seq !== lyrSeq) return;
  logLine(`lyrics "${track.lyricName}" / ${track.mainArtist}: ${r.status}`);
  setLyr({ trackId: track.id, status: r.status, lines: r.lines });
  if (r.status === 'busy' || r.status === 'error') setTimeout(() => { const t = curTrack(); if (needLyrics() && t && t.id === track.id && lyr.status !== 'synced') loadLyricsFor(t); }, 20000);
}
function onLyricsState(s) {
  if (!needLyrics()) return;
  const t = s && s.track;
  // wait until the duration is known (the lyrics lookup uses it)
  if (t && t.id !== lyr.trackId && t.durationMs > 0 && !s.ad) loadLyricsFor(t);
  if (!t && lyr.trackId && s.status === 'nothing') setLyr({ trackId: null, status: 'none', lines: [] });
  if (overlay && !overlay.isDestroyed() && (settings.lyrics || ovAdjusting)) {
    overlay.webContents.send('ovl-state', ovState(s));
    const want = wantOverlay(s);
    if (want && !overlay.isVisible()) overlay.showInactive();
    if (!want && overlay.isVisible()) overlay.hide();
  }
}
function startAdjust() {
  ovAdjusting = true;
  const o = ensureOverlay();
  o.setIgnoreMouseEvents(false); o.setFocusable(true);
  updateOverlay(); o.show(); o.focus();
  pushSettings(); rebuildMenus();
}
function endAdjust() {
  if (!ovAdjusting) return;
  ovAdjusting = false;
  if (overlay && !overlay.isDestroyed()) {
    const b = overlay.getBounds();
    settings.lyricsAnchor = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    settings.lyricsPos = 'custom';
    saveSettings();
    overlay.setIgnoreMouseEvents(true); overlay.setFocusable(false);
  }
  updateOverlay(); pushSettings(); rebuildMenus();
}
ipcMain.on('ovl-done', endAdjust);
ipcMain.on('lyrics-adjust', (_e, on) => (on ? startAdjust() : endAdjust()));

// ---------- guitar chords from Cifra Club ----------
let chordWin = null, chordSize = { w: 284, h: 420 };
let cifraSheet = null;    // { trackId, parsed, title } | { trackId, searching } | { trackId, parsed: null }
let cifraAligned = null;  // { trackId, lines }
let cifraTicker = null, cifraLast = { key: '' };
const cifra = createCifra({ iconPath: iconPath(), getTrack: curTrack, onSheet: (sh, id) => onCifraSheet(sh, id), log: logLine });

function onCifraSheet(sh, id) {
  const t = curTrack();
  if (!t || t.id !== id) return;
  if (sh === undefined) { cifraSheet = { trackId: id, searching: true }; realign(); return; }
  if (!sh) { cifraSheet = { trackId: id, parsed: null, missing: true }; realign(); return; }
  const want = sheet._norm(cleanTitle(t.lyricName || t.name));
  const okTitle = sheet._dice(sheet._norm(sh.title), want) >= 0.5 || sheet._norm(sh.title).includes(want);
  const parsed = sheet.parseCifra(sh.text);
  logLine(`cifra sheet "${sh.title}" chords=${parsed.chordCount} titleMatch=${okTitle} track="${t.lyricName}"`);
  cifraSheet = { trackId: id, parsed: okTitle && parsed.chordCount >= 2 ? parsed : null, title: sh.title, wrong: !okTitle };
  realign();
}
function realign() {
  const ok = cifraSheet && cifraSheet.parsed && lyr.status === 'synced' && cifraSheet.trackId === lyr.trackId;
  cifraAligned = ok ? { trackId: lyr.trackId, lines: sheet.align(lyr.lines, cifraSheet.parsed) } : null;
  if (cifraAligned) logLine(`cifra aligned: ${cifraAligned.lines.filter(Boolean).length}/${lyr.lines.length} lines`);
  if (overlay && !overlay.isDestroyed()) overlay.webContents.send('ovl-cifra', cifraAligned);
  cifraLast = { key: '' };
}
function cifraStatusText() {
  const t = curTrack();
  if (!t) return 'Reproduce algo para ver los acordes';
  if (!cifraSheet || cifraSheet.trackId !== t.id || cifraSheet.searching) return 'Buscando la cifra en Cifra Club…';
  if (!cifraSheet.parsed) return cifraSheet.wrong ? 'Cifra Club abrió otra canción; usa “Ver cifra” para elegir la correcta' : 'Cifra Club no tiene la cifra de esta canción';
  if (lyr.status === 'loading') return 'Buscando la letra sincronizada…';
  if (lyr.status !== 'synced') return 'Hay cifra, pero falta la letra sincronizada para seguirla';
  return '';
}
// each chord sits at its column's share of the lyric line; intro chords spread over the gap before the line
function buildTimeline(lines, aligned) {
  const ev = [];
  for (let i = 0; i < lines.length; i++) {
    const m = aligned[i];
    if (!m) continue;
    if (m.lead.length) {
      const gapStart = i > 0 ? lines[i - 1].t : 0;
      const span = Math.max(1000, lines[i].t - gapStart);
      m.lead.forEach((name, k) => ev.push({ t: gapStart + (span * k) / m.lead.length, name }));
    }
    const end = i + 1 < lines.length ? lines[i + 1].t : lines[i].t + 4000;
    const dur = Math.max(800, end - lines[i].t);
    for (const c of m.chords) ev.push({ t: lines[i].t + (c.col / m.len) * dur * 0.85, name: c.name });
  }
  return ev.sort((a, b) => a.t - b.t);
}
function evIndexAt(ev, pos) { let lo = 0, hi = ev.length - 1, ans = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (ev[mid].t <= pos) { ans = mid; lo = mid + 1; } else hi = mid - 1; } return ans; }
function livePos() { const s = (engine && engine.state) || {}; return (s.progressMs || 0) + (s.isPlaying ? Date.now() - (s.at || Date.now()) : 0) + (settings.lyricsOffset || 0); }
function cifraTick() {
  const s = (engine && engine.state) || {};
  const A = cifraAligned;
  let name = null; const next = [];
  if (A && s.track && A.trackId === s.track.id) {
    if (!A.timeline) A.timeline = buildTimeline(lyr.lines, A.lines);
    const ev = A.timeline, i = evIndexAt(ev, livePos());
    name = i >= 0 ? ev[i].name : null;
    for (let k = i + 1; k < ev.length && next.length < 4; k++) if (ev[k].name !== (next[next.length - 1] || name)) next.push(ev[k].name);
  }
  const status = cifraStatusText();
  if (status !== cifraLast.status) { cifraLast.status = status; pushSettings(); }
  const key = JSON.stringify([name, next, status, settings.chordNotation]);
  if (key === cifraLast.key) return;
  cifraLast.key = key;
  const th = name ? sheet.toTheory(name) : null;
  const shown = (n) => (settings.chordNotation === 'latin' ? sheet.toLatin(n) : n);
  if (chordWin && !chordWin.isDestroyed()) chordWin.webContents.send('cp-result', { source: 'cifra', label: name ? shown(name) : null, chord: th ? { root: th.root, quality: th.quality } : null, exact: th ? th.exact : true, next: next.map(shown), status, timing: 'estimado' });
}
const chordCfg = () => ({ notation: settings.chordNotation, accent: THEME_ACCENT[settings.theme] || '#ffffff', scale: CHORD_SCALE[settings.chordsSize] || 1 });
function placeChordWin() {
  if (!chordWin || chordWin.isDestroyed()) return;
  const w = Math.ceil(chordSize.w), h = Math.ceil(chordSize.h);
  let c = settings.chordAnchor;
  if (!c || !screen.getAllDisplays().some((d) => inside(c, d.workArea))) {
    const wa = screen.getDisplayNearestPoint(settings.center || screen.getCursorScreenPoint()).workArea;
    c = { x: wa.x + wa.width - w / 2 - 16, y: wa.y + Math.round(wa.height * 0.38) };
  }
  const wa = screen.getDisplayNearestPoint(c).workArea;
  chordWin.setBounds({ x: Math.min(Math.max(Math.round(c.x - w / 2), wa.x - 20), wa.x + wa.width - w + 20), y: Math.min(Math.max(Math.round(c.y - h / 2), wa.y - 20), wa.y + wa.height - h + 20), width: w, height: h });
}
function showChordPanel() {
  if (chordWin && !chordWin.isDestroyed()) { chordWin.showInactive(); return; }
  chordWin = new BrowserWindow({
    width: chordSize.w, height: chordSize.h, show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, maximizable: false, minimizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, title: `${APP} · Acordes`,
    webPreferences: { preload: path.join(__dirname, 'chords', 'panel-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  chordWin.setAlwaysOnTop(true, 'floating');
  chordWin.loadFile(path.join(__dirname, 'chords', 'panel.html'));
  chordWin.webContents.on('will-navigate', (e) => e.preventDefault());
  chordWin.webContents.on('did-finish-load', () => { chordWin.webContents.send('cp-cfg', chordCfg()); cifraLast = { key: '' }; cifraTick(); placeChordWin(); chordWin.showInactive(); });
  chordWin.on('closed', () => { chordWin = null; });
}
function hideChordPanel() { if (chordWin && !chordWin.isDestroyed()) chordWin.close(); }
function applyChords() {
  if (settings.chords) {
    const t = curTrack();
    if (t) { cifra.onTrack(t, true); if (t.id !== lyr.trackId && t.durationMs > 0) loadLyricsFor(t); }
    if (settings.chordsPanel !== false) showChordPanel(); else hideChordPanel();
    if (!cifraTicker) cifraTicker = setInterval(cifraTick, 150);
  } else {
    hideChordPanel(); clearInterval(cifraTicker); cifraTicker = null; cifra.stop();
  }
  if (chordWin && !chordWin.isDestroyed()) chordWin.webContents.send('cp-cfg', chordCfg());
  if (overlay && !overlay.isDestroyed()) overlay.webContents.send('ovl-cfg', ovCfg());
}
ipcMain.on('cp-resize', (e, { w, h }) => {
  if (!chordWin || e.sender !== chordWin.webContents || !Number.isFinite(w) || !Number.isFinite(h)) return;
  const nw = Math.max(120, Math.min(600, Math.ceil(w))), nh = Math.max(120, Math.min(900, Math.ceil(h)));
  if (nw === chordSize.w && nh === chordSize.h) return;
  chordSize = { w: nw, h: nh }; placeChordWin();
});
ipcMain.on('cp-close', () => setSetting('chordsPanel', false));
ipcMain.on('cifra-open', () => cifra.show());

// ---------- video inside the widget ----------
let fullPrev = null;
function videoOn() {
  if (!curTrack()) { toast('Reproduce algo para ver su video'); return; }
  video.on = true;
  if (!['normal', 'large'].includes(settings.size)) { settings.size = 'normal'; saveSettings(); pushSettings(); }
  engine.setVideo(true); engine.setSlow(false);
  logLine('video on');
  sendVideo(); rebuildMenus();
}
function videoOff() {
  if (video.full) exitFull();
  video.on = false;
  engine.setVideo(false);
  logLine('video off');
  sendVideo(); rebuildMenus();
}
function videoToggle() { if (video.on) videoOff(); else videoOn(); }
function enterFull() {
  if (!video.on || video.full) return;
  const d = screen.getDisplayMatching(win.getBounds());
  fullPrev = win.getBounds();
  video.full = true;
  sendVideo();
  applyingBounds = true;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setBounds(d.bounds);
  win.focus();
  setTimeout(() => { applyingBounds = false; }, 200);
  try { globalShortcut.register('Escape', exitFull); } catch { /* ignore */ }
  logLine(`video full screen ${JSON.stringify(d.bounds)}`);
}
function exitFull() {
  if (!video.full) return;
  video.full = false;
  try { globalShortcut.unregister('Escape'); } catch { /* ignore */ }
  win.setAlwaysOnTop(true, 'floating');
  sendVideo();
  if (fullPrev) { applyingBounds = true; win.setBounds(fullPrev); setTimeout(() => { applyingBounds = false; }, 200); }
  placeWindow();
  logLine('video full screen off');
}
ipcMain.on('video-toggle', videoToggle);
ipcMain.on('video-full', (_e, on) => (on ? enterFull() : exitFull()));
ipcMain.on('video-rect', (e, r) => {
  if (e.sender !== (win && win.webContents)) return;
  if (r && !['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k]))) return;
  engine && engine.setVideoRect(r);
});

// ---------- settings changes ----------
const VALID = {
  theme: (v) => ['glass', 'youtube', 'ytmusic', 'light'].includes(v),
  size: (v) => ['large', 'card', 'normal', 'small', 'mini', 'drop', 'round'].includes(v),
  mode: (v) => ['top', 'floating'].includes(v),
  lyricsSize: (v) => v in LYR_SIZES, lyricsPos: (v) => ['bottom', 'center', 'top', 'custom'].includes(v), lyricsStyle: (v) => ['shadow', 'box', 'outline'].includes(v),
  lyricsLines: (v) => v === 1 || v === 2, lyricsOffset: (v) => Number.isFinite(v) && Math.abs(v) <= 10000,
  chordNotation: (v) => ['american', 'latin'].includes(v), chordsSize: (v) => v in CHORD_SCALE
};
const BOOL = ['listOpen', 'startup', 'lyrics', 'chords', 'chordsPanel', 'chordsInLyrics'];
function setSetting(key, value) {
  if (!(key in DEFAULTS) || ['center', 'lyricsAnchor', 'chordAnchor', 'last', 'volume', 'loginAlt'].includes(key)) return;
  if (BOOL.includes(key)) value = !!value;
  else if (VALID[key] && !VALID[key](value)) return;
  if (key === 'lyricsPos' && value === 'custom' && !settings.lyricsAnchor) { startAdjust(); return; }
  if (key === 'size' && video.on && !['normal', 'large'].includes(value)) videoOff();
  settings[key] = value;
  saveSettings();
  if (key === 'mode') placeWindow();
  if (key === 'lyrics') {
    const t = curTrack();
    if (value && t && t.id !== lyr.trackId) loadLyricsFor(t);
    if (!value && ovAdjusting) endAdjust();
  }
  if (key.startsWith('lyrics')) updateOverlay();
  if (key.startsWith('chord') || key === 'theme') { applyChords(); updateOverlay(); }
  if (key === 'startup') setStartup(value);
  pushSettings(); rebuildMenus();
}
ipcMain.on('set', (_e, { key, value }) => setSetting(key, value));

// ---------- sizing & dragging ----------
ipcMain.on('resize', (_e, { w, h }) => {
  if (video.full || !Number.isFinite(w) || !Number.isFinite(h)) return;
  w = Math.max(60, Math.min(1200, Math.ceil(w))); h = Math.max(60, Math.min(1400, Math.ceil(h)));
  if (w === lastSize.w && h === lastSize.h) return;
  lastSize = { w, h }; placeWindow();
});
let drag = null;
ipcMain.on('drag-start', (e) => {
  const target = BrowserWindow.fromWebContents(e.sender);
  if (!target || drag || (target === win && video.full)) return;
  const c = screen.getCursorScreenPoint(), b = target.getBounds();
  drag = { target, cx: c.x, cy: c.y, bx: b.x, by: b.y, w: b.width, h: b.height };
  drag.timer = setInterval(() => {
    const p = screen.getCursorScreenPoint();
    if (target === win) applyingBounds = true;
    target.setBounds({ x: drag.bx + p.x - drag.cx, y: drag.by + p.y - drag.cy, width: drag.w, height: drag.h });
  }, 12);
});
ipcMain.on('drag-end', () => {
  if (!drag) return;
  clearInterval(drag.timer);
  const { target } = drag; drag = null;
  const b = target.getBounds();
  const center = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
  if (target === chordWin) { settings.chordAnchor = center; saveSettings(); return; }
  if (target === overlay) { settings.lyricsAnchor = center; settings.lyricsPos = 'custom'; saveSettings(); pushSettings(); rebuildMenus(); return; }
  settings.center = center; applyingBounds = false;
  if (settings.mode === 'top') { settings.mode = 'floating'; pushSettings(); rebuildMenus(); }
  saveSettings(); placeWindow();
});

// ---------- playback commands ----------
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
async function command(c) {
  if (!engine || !c || typeof c.type !== 'string') return;
  const s = engine.state || {};
  switch (c.type) {
    case 'toggle': case 'next': case 'prev': case 'shuffle': case 'repeat': case 'stillThere': engine.cmd({ type: c.type }); break;
    case 'seek': if (Number.isFinite(c.ms)) engine.cmd({ type: 'seek', s: c.ms / 1000 }); break;
    case 'volume': if (Number.isFinite(c.value)) { settings.volume = Math.max(0, Math.min(100, Math.round(c.value))); saveSettings(); engine.cmd({ type: 'volume', value: settings.volume }); } break;
    case 'av': engine.cmd({ type: 'av', video: !!c.video }); break;
    case 'like': {
      if (!s.track) return;
      if (!auth.loggedIn) { toast('Inicia sesión en YouTube para usar “Me gusta”'); return; }
      const r = await engine.cmd({ type: 'like' });
      if (r && r.ok) { toast(r.was ? 'Quitado de “Me gusta”' : 'Agregado a “Me gusta”'); return; }
      try { const on = !s.liked; await it.like(s.track.id, on); toast(on ? 'Agregado a “Me gusta”' : 'Quitado de “Me gusta”'); engine.poll(); } catch (e) { toast('No se pudo marcar: ' + e.message); }
      break;
    }
    case 'jump': {
      const q = s.queue || [], it2 = q[c.index];
      if (!it2 || !ID_RE.test(it2.videoId)) return;
      engine.play({ site: s.site, videoId: it2.videoId, list: s.queueSuggest ? null : (s.list || (engine.queue && engine.queue.playlistId)) });
      break;
    }
    case 'play': {
      const site = c.site === 'yt' ? 'yt' : 'music';
      const videoId = c.videoId && ID_RE.test(c.videoId) ? c.videoId : null;
      const list = c.list && ID_RE.test(c.list) ? c.list : null;
      if (!videoId && !list) return;
      engine.play({ site, videoId, list, t: Number.isFinite(c.t) ? c.t : undefined });
      break;
    }
    case 'resume': { const l = settings.last; if (l && l.videoId) engine.play({ site: l.site, videoId: l.videoId, list: l.list, t: l.t }); break; }
  }
}
ipcMain.on('cmd', (_e, c) => command(c));

// browsing (renderer asks, main answers)
const wrap = (fn) => async (_e, ...args) => {
  try { return { ok: true, data: await fn(...args) }; } catch (e) { logLine(`ipc error: ${e.message}`); return { ok: false, error: e.message || 'Error' }; }
};
const KINDS = ['album', 'playlist', 'artist', 'podcast'];
const TYPES = ['all', 'track', 'video', 'ytvideo', 'artist', 'album', 'playlist', 'podcast', 'episode'];
ipcMain.handle('search', wrap((q, type) => it.search(String(q || '').slice(0, 200), TYPES.includes(type) && type !== 'all' ? type : null)));
ipcMain.handle('detail', wrap((kind, id) => { if (!KINDS.includes(kind) || !ID_RE.test(String(id))) throw new Error('Elemento no válido'); return it.detail(kind, String(id)); }));
ipcMain.handle('my-playlists', wrap(async () => (auth.loggedIn ? it.libraryPlaylists() : [])));
ipcMain.handle('addpl-options', wrap(() => { const t = curTrack(); if (!t) throw new Error('No suena nada'); if (!auth.loggedIn) throw new Error('Inicia sesión en YouTube para usar tus playlists'); return it.addToPlaylistOptions(t.id); }));
ipcMain.handle('add-to-playlist', wrap(async (id) => { const t = curTrack(); if (!t || !ID_RE.test(String(id))) throw new Error('No se pudo agregar'); await it.addToPlaylist(String(id), t.id); return true; }));
ipcMain.handle('create-playlist', wrap(async (name) => { const t = curTrack(); name = String(name || '').trim(); if (!name) throw new Error('Escribe un nombre'); return it.createPlaylist(name, t ? t.id : null); }));

// ---------- sign in ----------
let loginWin = null;
const FIREFOX_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';
let loginHintsLogged = false;
function login(alt) {
  if (loginWin && !loginWin.isDestroyed()) { loginWin.show(); loginWin.focus(); return; }
  auth.busy = true; auth.error = null; pushAuth();
  const ses = session.fromPartition(PARTITION);
  if (!loginHintsLogged) {
    loginHintsLogged = true;
    // diagnostics only (read-only observer, never changes the request): which client hints Google receives
    ses.webRequest.onSendHeaders({ urls: ['https://accounts.google.com/*'] }, (d) => {
      if (d.resourceType !== 'mainFrame') return;
      const h = d.requestHeaders || {};
      const ua = h['User-Agent'] || h['user-agent'] || '';
      logLine(`login request UA="${ua.replace(/\s*TubeWidget\/[\d.]+/, '')}" hints=${Object.keys(h).filter((k) => /^sec-ch-ua/i.test(k)).join(',') || 'none'}`);
    });
  }
  let method = alt ? 'firefox' : 'chromium';
  loginWin = new BrowserWindow({
    width: 480, height: 720, title: 'Iniciar sesión en YouTube · TubeWidget', icon: iconPath(), autoHideMenuBar: true, backgroundColor: '#ffffff',
    webPreferences: { partition: PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  loginWin.removeMenu();
  const wc = loginWin.webContents;
  const START = 'https://accounts.google.com/ServiceLogin?service=youtube&hl=es&passive=true&continue=' + encodeURIComponent('https://www.youtube.com/signin?action_handle_signin=true&app=desktop&hl=es&next=https%3A%2F%2Fmusic.youtube.com%2F');
  if (method === 'firefox') wc.setUserAgent(FIREFOX_UA);
  wc.setWindowOpenHandler(({ url }) => { wc.loadURL(url); return { action: 'deny' }; });
  logLine(`login window opened (method ${method})`);
  wc.on('did-navigate', async (_e, url) => {
    logLine(`login page ${url.replace(/\?.*$/, '')}`);
    if (/signin\/rejected|\/v3\/signin\/rejected|\/signin\/v2\/rejected/.test(url)) {
      logLine(`login rejected by Google (method ${method})`);
      if (method === 'chromium') {
        // try once more presenting itself as Firefox (sends no client hints, so nothing can mismatch)
        method = 'firefox';
        logLine('retrying login with the alternative method');
        wc.setUserAgent(FIREFOX_UA);
        await ses.clearStorageData({ origin: 'https://accounts.google.com' }).catch(() => {});
        wc.loadURL(START).catch(() => {});
        return;
      }
      auth.error = 'Google bloqueó el inicio de sesión dentro de la app con los dos métodos. Usa el Plan B: importar la sesión desde tu navegador (1 minuto).';
      pushAuth();
      if (loginWin && !loginWin.isDestroyed()) loginWin.close();
      openView('cookies');
      return;
    }
    if (/^https:\/\/(music|www)\.youtube\.com\//.test(url) && (await it.loggedIn())) {
      logLine(`login ok (method ${method})`);
      auth.error = null;
      if (loginWin && !loginWin.isDestroyed()) loginWin.close();
      engine.reload();
      await checkAuth();
      toast('Sesión iniciada ✓');
    }
  });
  loginWin.on('closed', () => { loginWin = null; auth.busy = false; checkAuth(); });
  wc.loadURL(START).catch(() => {});
}
async function logout() {
  const ses = session.fromPartition(PARTITION);
  await ses.clearStorageData();
  logLine('logged out (session cleared)');
  engine.home('music');
  await checkAuth();
  toast('Sesión cerrada');
}
// Plan B: paste the "cookie" request header copied from the browser's developer tools.
async function importCookies(text) {
  text = String(text || '').replace(/^\s*cookie:\s*/i, '').trim();
  const pairs = text.split(/;\s*/).map((p) => { const i = p.indexOf('='); return i > 0 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : null; }).filter((p) => p && /^[\w.-]+$/.test(p[0]));
  const names = new Set(pairs.map((p) => p[0]));
  if (!names.has('SAPISID') && !names.has('__Secure-3PAPISID')) throw new Error('No encontré la cookie SAPISID. Copia el valor completo del encabezado “cookie” de una petición a music.youtube.com.');
  const ses = session.fromPartition(PARTITION);
  const exp = Math.floor(Date.now() / 1000) + 365 * 86400;
  let n = 0;
  for (const [name, value] of pairs) {
    const host = name.startsWith('__Host-');
    try {
      await ses.cookies.set({ url: 'https://www.youtube.com/', name, value, ...(host ? {} : { domain: '.youtube.com' }), path: '/', secure: true, httpOnly: /^(SID|HSID|SSID|__Secure-\dPSID|LOGIN_INFO|__Secure-\dPSIDTS|__Secure-\dPSIDCC)/.test(name), sameSite: 'no_restriction', expirationDate: exp });
      n++;
    } catch (e) { logLine(`cookie ${name} not set: ${e.message}`); }
  }
  logLine(`imported ${n} cookies`);
  engine.reload();
  await checkAuth();
  if (!auth.loggedIn) throw new Error('Las cookies no dieron una sesión válida.');
  toast('Sesión importada ✓');
  return n;
}
ipcMain.on('login', (_e, alt) => login(!!alt));
ipcMain.handle('import-cookies', wrap((text) => importCookies(text)));

// ---------- misc ipc ----------
ipcMain.on('menu', (e) => { const w = BrowserWindow.fromWebContents(e.sender) || win; if (w) buildMenu().popup({ window: w }); });
ipcMain.on('hide', () => toggleVisible());
ipcMain.on('focus', () => { if (win) { if (!win.isVisible()) { placeWindow(); win.show(); } win.focus(); } });
ipcMain.on('open', (_e, what) => {
  const t = curTrack();
  if (what === 'current' && t) shell.openExternal(t.url);
  else if (what === 'ytmusic') shell.openExternal('https://music.youtube.com/');
  else if (what === 'log') shell.openPath(app.getPath('userData'));
  else if (what === 'cookie-help') shell.openExternal('https://music.youtube.com/');
});
function openSearch() {
  if (!win) return;
  if (video.full) exitFull();
  if (!win.isVisible()) placeWindow();
  win.show(); win.focus();
  send('open-search');
}
function openView(v) { if (!win) return; if (!win.isVisible()) { placeWindow(); win.show(); } win.focus(); send('open-view', v); }

// ---------- menus ----------
const THEMES = [['glass', 'Glass'], ['youtube', 'YouTube'], ['ytmusic', 'YouTube Music'], ['light', 'Claro']];
const SIZES = [['large', 'Grande'], ['card', 'Tarjeta mini'], ['normal', 'Normal'], ['small', 'Pequeño'], ['mini', 'Extra pequeño'], ['drop', 'Gota'], ['round', 'Redondo']];
let menuTimer = null, menuKey = '';
function rebuildMenusSoon() {
  const s = (engine && engine.state) || {};
  const k = JSON.stringify([!!s.track, s.liked, auth.loggedIn, video.on]);
  if (k === menuKey) return;
  menuKey = k; clearTimeout(menuTimer); menuTimer = setTimeout(rebuildMenus, 300);
}
function buildMenu() {
  const s = (engine && engine.state) || {};
  return Menu.buildFromTemplate([
    { label: win && win.isVisible() ? 'Ocultar widget   (Ctrl+Alt+S)' : 'Mostrar widget   (Ctrl+Alt+S)', click: toggleVisible },
    { type: 'separator' },
    { label: 'Tema', submenu: THEMES.map(([v, l]) => ({ label: l, type: 'radio', checked: settings.theme === v, click: () => setSetting('theme', v) })) },
    { label: 'Tamaño', submenu: SIZES.map(([v, l]) => ({ label: l, type: 'radio', checked: settings.size === v, click: () => setSetting('size', v) })) },
    { label: 'Posición', submenu: [
      { label: 'Anclado arriba al centro', type: 'radio', checked: settings.mode === 'top', click: () => setSetting('mode', 'top') },
      { label: 'Flotante (arrástralo)', type: 'radio', checked: settings.mode === 'floating', click: () => setSetting('mode', 'floating') }
    ] },
    { label: 'Mostrar lista / cola', type: 'checkbox', checked: !!settings.listOpen, click: (m) => setSetting('listOpen', m.checked) },
    { type: 'separator' },
    { label: 'Buscar   (Ctrl+Alt+F)', click: openSearch },
    { label: s.liked ? 'Quitar “Me gusta”' : 'Me gusta', enabled: !!s.track, click: () => command({ type: 'like' }) },
    { label: video.on ? 'Ocultar video   (Ctrl+Alt+V)' : 'Ver video   (Ctrl+Alt+V)', enabled: video.on || !!s.track, click: videoToggle },
    { label: 'Letras', submenu: [
      { label: 'Mostrar letras   (Ctrl+Alt+L)', type: 'checkbox', checked: !!settings.lyrics, click: (m) => setSetting('lyrics', m.checked) },
      { label: 'Configurar letras…', click: () => openView('lyrics') },
      { type: 'separator' },
      { label: 'Tamaño', submenu: [['xs', 'Muy pequeño'], ['s', 'Pequeño'], ['m', 'Mediano'], ['l', 'Grande'], ['xl', 'Muy grande'], ['xxl', 'Enorme']].map(([v, l]) => ({ label: l, type: 'radio', checked: settings.lyricsSize === v, click: () => setSetting('lyricsSize', v) })) },
      { label: 'Posición', submenu: [
        ...[['bottom', 'Abajo'], ['center', 'Centro'], ['top', 'Arriba']].map(([v, l]) => ({ label: l, type: 'radio', checked: settings.lyricsPos === v, click: () => setSetting('lyricsPos', v) })),
        { label: 'Personalizada', type: 'radio', checked: settings.lyricsPos === 'custom', enabled: !!settings.lyricsAnchor, click: () => setSetting('lyricsPos', 'custom') },
        { type: 'separator' },
        { label: ovAdjusting ? 'Fijar posición' : 'Mover arrastrando…', click: () => (ovAdjusting ? endAdjust() : startAdjust()) }
      ] },
      { label: 'Estilo', submenu: [['shadow', 'Sombra'], ['box', 'Caja oscura'], ['outline', 'Contorno']].map(([v, l]) => ({ label: l, type: 'radio', checked: settings.lyricsStyle === v, click: () => setSetting('lyricsStyle', v) })) },
      { label: 'Líneas', submenu: [[1, 'Solo la actual'], [2, 'Actual + siguiente']].map(([v, l]) => ({ label: l, type: 'radio', checked: settings.lyricsLines === v, click: () => setSetting('lyricsLines', v) })) },
      { label: `Sincronía (${((settings.lyricsOffset || 0) / 1000).toFixed(1).replace('.', ',')} s antes)`, submenu: [
        { label: 'Antes 0,1 s', click: () => setSetting('lyricsOffset', (settings.lyricsOffset || 0) + 100) },
        { label: 'Después 0,1 s', click: () => setSetting('lyricsOffset', (settings.lyricsOffset || 0) - 100) },
        { label: 'Restablecer (0,5 s)', click: () => setSetting('lyricsOffset', DEFAULTS.lyricsOffset) }
      ] }
    ] },
    { label: 'Acordes (guitarra)', submenu: [
      { label: 'Mostrar acordes   (Ctrl+Alt+K)', type: 'checkbox', checked: !!settings.chords, click: (m) => setSetting('chords', m.checked) },
      { label: 'Configurar acordes…', click: () => openView('chords') },
      { type: 'separator' },
      { label: 'Panel con diagrama', type: 'checkbox', checked: settings.chordsPanel !== false, click: (m) => setSetting('chordsPanel', m.checked) },
      { label: 'Acordes sobre la letra', type: 'checkbox', checked: settings.chordsInLyrics !== false, click: (m) => setSetting('chordsInLyrics', m.checked) },
      { label: 'Notación', submenu: [['american', 'C D E (americana)'], ['latin', 'Do Re Mi (latina)']].map(([v, l]) => ({ label: l, type: 'radio', checked: settings.chordNotation === v, click: () => setSetting('chordNotation', v) })) },
      { label: 'Ver cifra en Cifra Club', click: () => cifra.show() }
    ] },
    { type: 'separator' },
    { label: 'Iniciar con Windows', type: 'checkbox', checked: !!settings.startup, click: (m) => setSetting('startup', m.checked) },
    { label: 'Cuenta de YouTube', submenu: auth.loggedIn
      ? [{ label: 'Sesión iniciada ✓', enabled: false }, { label: 'Cerrar sesión', click: logout }]
      : [{ label: 'Iniciar sesión…', click: () => login(false) }, { label: 'Iniciar sesión (método alternativo)…', click: () => login(true) }, { label: 'Importar sesión desde tu navegador…', click: () => openView('cookies') }] },
    { label: 'Abrir lo que suena en el navegador', enabled: !!s.track, click: () => { const t = curTrack(); if (t) shell.openExternal(t.url); } },
    { label: 'Abrir carpeta del registro', click: () => shell.openPath(app.getPath('userData')) },
    { label: 'Acerca de TubeWidget', click: () => openView('about') },
    { type: 'separator' },
    { label: 'Salir', click: () => app.quit() },
    { type: 'separator' },
    { label: `${APP} ${VERSION} · ${CREDIT}`, enabled: false }
  ]);
}
function rebuildMenus() { if (tray) tray.setContextMenu(buildMenu()); }
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createFromPath(iconPath()) : img);
  tray.setToolTip(`${APP} · ${CREDIT}`);
  tray.on('click', toggleVisible);
  rebuildMenus();
}
// portable builds run from a temp folder; register the real .exe
function setStartup(on) {
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  app.setLoginItemSettings({ openAtLogin: !!on, path: exe, name: APP });
}

// ---------- lifecycle ----------
app.on('second-instance', (_e, _argv, _cwd, data) => {
  if (data && data.version && cmpVer(data.version, VERSION) > 0) {
    logLine(`newer version ${data.version} started: closing ${VERSION}`);
    try { if (Notification.isSupported()) new Notification({ title: APP, body: `Actualizando a la versión ${data.version}…`, silent: true }).show(); } catch { /* ignore */ }
    app.quit();
    return;
  }
  if (win && !win.isVisible()) toggleVisible();
  else if (win) win.focus();
});

app.whenReady().then(() => {
  if (handingOver) return;
  try { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(file('running.json'), JSON.stringify({ version: VERSION, pid: process.pid })); } catch { /* ignore */ }
  logLine(`---- ${APP} ${VERSION} start (Electron ${process.versions.electron}, ${process.platform} ${require('os').release()})`);
  loadSettings();
  if (settings.startup) setStartup(true);
  createWindow();
  startEngine();
  createTray();
  const reg = (k, fn) => { try { if (!globalShortcut.register(k, fn)) logLine(`hotkey ${k} is taken`); } catch (e) { logLine(`hotkey ${k}: ${e.message}`); } };
  reg(HOTKEYS.toggle, toggleVisible);
  reg(HOTKEYS.search, openSearch);
  reg(HOTKEYS.lyrics, () => setSetting('lyrics', !settings.lyrics));
  reg(HOTKEYS.video, videoToggle);
  reg(HOTKEYS.chords, () => {
    if (!settings.chords) { settings.chordsPanel = true; setSetting('chords', true); }
    else if (settings.chordsPanel === false) setSetting('chordsPanel', true);
    else setSetting('chords', false);
  });
  lyrics.setVersion(VERSION);
  if (settings.chords) applyChords();
  if (settings.lyrics) updateOverlay();
  screen.on('display-metrics-changed', placeWindow);
  screen.on('display-removed', placeWindow);
});

app.on('before-quit', () => {
  const s = engine && engine.state;
  if (s && s.track) { settings.last = { ...(settings.last || {}), t: Math.round((s.progressMs + (s.isPlaying ? Date.now() - s.at : 0)) / 1000) }; }
  try { fs.writeFileSync(file('settings.json'), JSON.stringify(settings, null, 2)); } catch { /* ignore */ }
  try { const r = JSON.parse(fs.readFileSync(file('running.json'), 'utf8')); if (r.pid === process.pid) fs.rmSync(file('running.json'), { force: true }); } catch { /* ignore */ }
  logLine('quit');
});
app.on('will-quit', () => { globalShortcut.unregisterAll(); if (engine) engine.stopPolling(); cifra.destroy(); });
app.on('window-all-closed', () => app.quit());
