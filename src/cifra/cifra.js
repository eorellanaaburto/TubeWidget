// Cifra Club: finds the chord sheet of the song that is playing by name (artist/song) on cifraclub.com,
// reads it from the page in a hidden window, and hands the text to the parser. "Ver cifra" shows the same window.
const { BrowserWindow, shell } = require('electron');

const HOME = 'https://www.cifraclub.com/';
const ALLOWED = /(^|\.)cifraclub\.(com|com\.br)$/i;

const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const cleanTitle = (t) => String(t || '')
  .replace(/\s*[([].*?(remaster|version|versión|live|en vivo|ao vivo|feat|ft\.|with|con |edit|mono|stereo|acoustic|acústic|official|oficial|video|audio|lyric|letra).*?[)\]]/gi, '')
  .replace(/\s+-\s+.*$/g, '')
  .trim();

function candidates(t) {
  const artist = (t.mainArtist || t.artists || '').split(/,|&/)[0].trim();
  const title = cleanTitle(t.lyricName || t.name);
  const a = slug(artist), s = slug(title);
  const list = [`${HOME}${a}/${s}/`];
  if (/^the-/.test(a)) list.push(`${HOME}${a.slice(4)}/${s}/`);
  const noParen = slug(title.replace(/\(.*?\)/g, ''));
  if (noParen && noParen !== s) list.push(`${HOME}${a}/${noParen}/`);
  return { list, search: `${HOME}?q=${encodeURIComponent(`${artist} ${title}`.trim())}`, label: `${title} — ${artist}`, artistSlug: a, titleSlug: s };
}

const EXTRACT = `(() => {
  const pres = Array.from(document.querySelectorAll('pre'));
  if (!pres.length) return null;
  pres.sort((a, b) => b.innerText.length - a.innerText.length);
  const h1 = document.querySelector('h1');
  return { text: pres[0].innerText.slice(0, 60000), title: h1 ? h1.innerText : document.title, url: location.href };
})()`;
// On a search page: the first link that looks like /artist/song/
const FIRST_RESULT = `(() => {
  const links = Array.from(document.querySelectorAll('a[href]')).map((a) => a.href)
    .filter((h) => /^https:\\/\\/www\\.cifraclub\\.com(\\.br)?\\/[a-z0-9-]+\\/[a-z0-9-]+\\/?$/.test(h) && !/\\/(blog|aprenda|academy|top|estilos|musicos|lancamentos|tv)\\//.test(h));
  return links[0] || null;
})()`;

function createCifra({ iconPath, getTrack, onSheet, log }) {
  let win = null, quitting = false;
  let cur = { id: null, c: null, step: 0, status: '' };
  let lastKey = '', poll = null;
  require('electron').app.on('before-quit', () => { quitting = true; });

  function ensure() {
    if (win && !win.isDestroyed()) return win;
    win = new BrowserWindow({
      width: 640, height: 860, show: false, title: 'Cifra Club · TubeWidget', icon: iconPath, backgroundColor: '#15151b', autoHideMenuBar: true,
      webPreferences: { partition: 'persist:cifraclub', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
    });
    win.removeMenu();
    const wc = win.webContents;
    wc.session.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    wc.setWindowOpenHandler(({ url }) => { if (isAllowed(url)) wc.loadURL(url); else external(url); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { if (!isAllowed(url)) { e.preventDefault(); external(url); } });
    wc.on('did-navigate', (_e, url, code) => onNavigated(url, code));
    wc.on('did-finish-load', () => setTimeout(extract, 700));
    wc.on('did-fail-load', (_e, code, _d, url, isMain) => { if (isMain && code !== -3) { cur.status = 'Sin conexión con Cifra Club'; log(`cifra load failed ${code} ${url}`); } });
    win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } }); // closing only hides it
    win.on('closed', () => { win = null; });
    clearInterval(poll);
    poll = setInterval(extract, 4000); // picks up transpositions made on the page
    return win;
  }

  const isAllowed = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && ALLOWED.test(u.hostname); } catch { return false; } };
  const external = (url) => { try { const u = new URL(url); if (/^https?:$/.test(u.protocol)) shell.openExternal(u.href); } catch { /* ignore */ } };

  async function onNavigated(url, code) {
    log(`cifra page ${code} ${url}`);
    if (!cur.c) return;
    if (code === 404) {
      cur.step++;
      if (cur.step < cur.c.list.length) { win.webContents.loadURL(cur.c.list[cur.step]).catch(() => {}); return; }
      if (cur.step === cur.c.list.length) { cur.status = 'Buscando en Cifra Club…'; win.webContents.loadURL(cur.c.search).catch(() => {}); return; }
      cur.status = 'Cifra Club no tiene esta canción'; onSheet(null, cur.id);
      return;
    }
    if (url.includes('?q=')) {
      // search results are built by script; give them a moment
      setTimeout(async () => {
        if (!win || !cur.c || !win.webContents.getURL().includes('?q=')) return;
        let link = null;
        try { link = await win.webContents.executeJavaScriptInIsolatedWorld(1000, [{ code: FIRST_RESULT }]); } catch { link = null; }
        log(`cifra search result: ${link}`);
        if (link && link.includes(cur.c.artistSlug)) { cur.step = 99; win.webContents.loadURL(link).catch(() => {}); }
        else { cur.status = 'Cifra Club no tiene esta canción'; onSheet(null, cur.id); }
      }, 3500);
    }
  }

  async function extract() {
    if (!win || win.isDestroyed() || !cur.id) return;
    let r = null;
    try { r = await win.webContents.executeJavaScriptInIsolatedWorld(1000, [{ code: EXTRACT }]); } catch { r = null; }
    if (!r || !r.text) return;
    const key = cur.id + '|' + r.url + '|' + r.text.length + '|' + r.text.slice(0, 200);
    if (key === lastKey) return;
    lastKey = key;
    cur.status = '';
    onSheet({ trackId: cur.id, url: String(r.url), title: String(r.title || ''), text: String(r.text) }, cur.id);
  }

  function load(t, force) {
    if (!t) return;
    if (!force && cur.id === t.id) return;
    ensure();
    cur = { id: t.id, c: candidates(t), step: 0, status: 'Buscando la cifra…' };
    lastKey = '';
    onSheet(undefined, t.id); // "searching"
    win.webContents.loadURL(cur.c.list[0]).catch(() => {});
  }

  return {
    onTrack: (t, active) => { if (active && t) load(t, false); },
    reload: () => { const t = getTrack(); if (t) load(t, true); },
    show: () => {
      const t = getTrack();
      ensure();
      if (t && cur.id !== t.id) load(t, true);
      else if (!t) win.webContents.loadURL(HOME).catch(() => {});
      win.show(); win.focus();
    },
    status: () => cur.status,
    stop: () => { cur = { id: null, c: null, step: 0, status: '' }; },
    destroy: () => { clearInterval(poll); if (win && !win.isDestroyed()) win.destroy(); win = null; }
  };
}

module.exports = { createCifra, cleanTitle, slug, candidates };
