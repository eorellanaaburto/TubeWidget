// The engine: a hidden YouTube Music / YouTube page (with the user's persistent session) that does the
// actual playback. The widget reads its state and presses its buttons through isolated-world scripts.
// The same view is shown inside the widget when the user wants to see the video.
const { WebContentsView, shell } = require('electron');
const { EventEmitter } = require('events');
const page = require('./yt/page');

const HOME = { music: 'https://music.youtube.com/', yt: 'https://www.youtube.com/' };
const ALLOWED = /(^|\.)(youtube\.com|youtu\.be|google\.com|googleusercontent\.com|gstatic\.com|ytimg\.com|googlevideo\.com|doubleclick\.net|googlesyndication\.com|consent\.youtube\.com|consent\.google\.com)$/i;
const WORLD = 999;

function cleanArtist(a) {
  return String(a || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').replace(/\s+Official$/i, '').trim();
}
// "Artist - Song (Official Video) [HD]" -> { artist, name }
function songFromVideoTitle(title, channel) {
  let t = String(title || '');
  t = t.replace(/\s*[([][^)\]]*(official|oficial|video|vídeo|audio|lyric|letra|visualizer|hd|4k|remaster|live|en vivo|ao vivo)[^)\]]*[)\]]/gi, '').trim();
  const m = /^(.+?)\s+[-–—|]\s+(.+)$/.exec(t);
  if (m) return { artist: m[1].trim(), name: m[2].replace(/\s*\|.*$/, '').trim() };
  return { artist: cleanArtist(channel), name: t };
}

class Engine extends EventEmitter {
  constructor({ win, partition, log, userAgent }) {
    super();
    this.win = win;
    this.log = log || (() => {});
    this.view = new WebContentsView({
      webPreferences: { partition, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', spellcheck: false }
    });
    this.wc = this.view.webContents;
    if (userAgent) this.wc.setUserAgent(userAgent);
    this.view.setBackgroundColor('#000000');
    this.view.setVisible(false);
    this.view.setBounds({ x: 0, y: 0, width: 1280, height: 720 });
    win.contentView.addChildView(this.view);
    this.site = 'music';
    this.raw = null;
    this.state = { status: 'idle' };
    this.gen = 0;
    this.busy = false;
    this.videoOn = false;
    this.videoRect = null;
    this.pendingSeek = null;
    this.desiredVolume = null;
    this.lastKey = '';
    this.lastEmit = 0;
    this.lastTrackId = null;
    this.queue = { key: '', items: [], title: '', playlistId: null };
    this.loadingSince = 0;
    this.wire();
  }

  wire() {
    const wc = this.wc;
    wc.setWindowOpenHandler(({ url }) => { this.openExternal(url); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { try { if (!ALLOWED.test(new URL(url).hostname)) { e.preventDefault(); this.openExternal(url); } } catch { e.preventDefault(); } });
    wc.on('did-navigate', (_e, url, code) => { this.log(`engine page ${code} ${url.replace(/([?&](?:list|si|pp)=)[^&]+/g, '$1…')}`); this.site = /music\.youtube\.com/.test(url) ? 'music' : 'yt'; });
    wc.on('did-fail-load', (_e, code, desc, url, isMain) => { if (isMain && code !== -3) { this.log(`engine load failed ${code} ${desc} ${url}`); this.emitNotice('Sin conexión con YouTube. Reintento en unos segundos…'); setTimeout(() => this.reload(), 8000); } });
    wc.on('dom-ready', () => { if (this.videoOn) this.applyVideoCss(); });
    wc.on('render-process-gone', (_e, d) => { this.log(`engine renderer gone: ${d.reason}`); setTimeout(() => this.reload(), 1500); });
    wc.on('console-message', () => {}); // keep YouTube's console out of our log
    wc.setAudioMuted(false);
  }

  openExternal(url) { try { const u = new URL(url); if (/^https?:$/.test(u.protocol)) shell.openExternal(u.href); } catch { /* ignore */ } }

  start(lastUrl) {
    this.wc.loadURL(lastUrl || HOME.music).catch(() => {});
    this.startPolling();
  }
  reload() { const u = this.wc.getURL(); this.wc.loadURL(u && /youtube\.com/.test(u) ? u : HOME.music).catch(() => {}); }
  home(site = 'music') { this.wc.loadURL(HOME[site]).catch(() => {}); }

  // ---- playback of items ----
  play({ site = 'music', videoId, list, index, t }) {
    const base = site === 'yt' ? HOME.yt : HOME.music;
    const qs = new URLSearchParams();
    if (videoId) qs.set('v', videoId);
    if (list) qs.set('list', list);
    if (Number.isFinite(index)) qs.set('index', String(index));
    if (!videoId && !list) return;
    this.pendingSeek = Number.isFinite(t) && t > 3 ? t : null;
    this.loadingSince = Date.now();
    this.emitState({ status: 'loading' });
    this.wc.loadURL(`${base}watch?${qs}`).catch(() => {});
  }

  // ---- polling (one loop only: generation counter) ----
  startPolling() {
    const gen = ++this.gen;
    const loop = async () => {
      if (gen !== this.gen) return; // a newer loop took over
      await this.poll();
      if (gen !== this.gen) return;
      setTimeout(loop, this.slow ? 1500 : 400);
    };
    loop();
  }
  stopPolling() { this.gen++; }
  setSlow(v) { this.slow = !!v; }

  async poll() {
    if (this.busy || this.wc.isDestroyed()) return;
    this.busy = true;
    let r = null;
    try { r = await this.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: page.STATE }]); } catch (e) { r = null; }
    this.busy = false;
    if (!r) return;
    this.raw = r;
    if (r.ver) this.emit('client', { site: r.site, ver: r.ver, gl: r.gl });
    this.site = r.site;
    this.toState(r);
  }

  toState(r) {
    const onWatch = r.path === '/watch' && !!r.videoId;
    if (!onWatch || !r.hasMedia) {
      const loading = this.loadingSince && Date.now() - this.loadingSince < 15000;
      this.emitState({ status: loading ? 'loading' : 'nothing', site: r.site });
      return;
    }
    this.loadingSince = 0;
    const music = r.site === 'music';
    let name = r.title || '', artists = cleanArtist(r.artist), album = r.album || '';
    let lyricName = name, lyricArtist = artists;
    if (!music || !album) { const s = songFromVideoTitle(r.title, r.artist); lyricName = s.name; lyricArtist = s.artist; }
    const id = r.videoId;
    const durMs = Math.round((r.duration || 0) * 1000);
    const track = {
      id, videoId: id, site: r.site, name, artists, mainArtist: lyricArtist.split(/,|&| feat\.? | ft\.? | y /i)[0].trim(), lyricName, album: { name: album },
      durationMs: durMs, image: r.art ? r.art.big : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, thumb: r.art ? r.art.small : `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      url: (music ? HOME.music : HOME.yt) + 'watch?v=' + id + (r.list ? '&list=' + r.list : '')
    };
    if (id !== this.lastTrackId) {
      this.lastTrackId = id;
      this.onNewTrack(r);
    }
    if (this.pendingSeek && r.duration > this.pendingSeek && !r.ad) { const s = this.pendingSeek; this.pendingSeek = null; this.cmd({ type: 'seek', s }); }
    const isPlaying = !r.paused && !r.ended;
    const s = {
      status: isPlaying ? 'playing' : 'paused', site: r.site, track, isPlaying, progressMs: Math.round(r.time * 1000), at: Date.now(),
      liked: r.liked, shuffle: r.shuffle, repeat: r.repeat, volume: r.volume, hasVideo: r.hasVideo, videoMode: r.videoMode, canSwitch: r.canSwitch,
      ad: r.ad, youThere: r.youThere, list: r.list || null, waiting: r.waiting,
      queue: this.queue.items, queueTitle: this.queue.title, queueSuggest: !!this.queue.suggestions, queueIndex: this.queue.items.findIndex((x) => x.videoId === id)
    };
    this.emitState(s);
    this.emit('video-avail', { hasVideo: r.hasVideo, canSwitch: r.canSwitch, videoMode: r.videoMode });
    if (this.videoOn) this.syncVideoView();
  }

  onNewTrack(r) {
    this.log(`track ${r.site} ${r.videoId} "${r.title}" — ${r.artist}`);
    if (this.desiredVolume != null && r.volume != null && Math.abs(r.volume - this.desiredVolume) > 2) this.cmd({ type: 'volume', value: this.desiredVolume });
    if (this.videoOn) setTimeout(() => this.applyVideoCss(), 300);
    this.emit('track', r);
  }

  setQueue(q) { this.queue = q; if (this.raw) this.toState(this.raw); }

  emitState(s) {
    // only push to the renderer when something visible changed (progress is interpolated there), or every 2 s
    const key = JSON.stringify([s.status, s.track && s.track.id, s.isPlaying, s.liked, s.shuffle, s.repeat, s.volume, s.hasVideo, s.videoMode, s.canSwitch, s.ad, s.youThere, s.queueIndex, (s.queue || []).length, s.queueTitle, s.track && s.track.durationMs, s.notice, s.waiting]);
    this.state = s;
    const seekJump = s.track && this.prevProg != null && Math.abs((s.progressMs - this.prevProg) - (s.at - this.prevAt)) > 1500;
    this.prevProg = s.progressMs; this.prevAt = s.at;
    if (key === this.lastKey && Date.now() - this.lastEmit < 2000 && !seekJump) return;
    this.lastKey = key; this.lastEmit = Date.now();
    this.emit('state', s);
  }
  emitNotice(text) { this.emit('notice', text); }

  async cmd(c) {
    if (this.wc.isDestroyed()) return { ok: false };
    if (c.type === 'volume') this.desiredVolume = c.value;
    let r = null;
    try { r = await this.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: page.CMD(c) }]); } catch (e) { this.log(`cmd ${c.type} failed: ${e.message}`); }
    if (c.type === 'next' && (!r || !r.ok)) this.nextFallback();
    setTimeout(() => this.poll(), 120);
    setTimeout(() => this.poll(), 700);
    return r || { ok: false };
  }

  nextFallback() {
    const s = this.state;
    const q = s.queue || [];
    const i = s.queueIndex;
    const n = q[i + 1] || (i < 0 ? q[0] : null);
    if (n) this.play({ site: s.site, videoId: n.videoId, list: s.queueSuggest ? null : s.list });
  }

  // ---- video inside the widget ----
  setVideo(on) {
    this.videoOn = !!on;
    this.applyVideoCss();
    this.syncVideoView();
  }
  setVideoRect(r) { this.videoRect = r; this.syncVideoView(); }
  applyVideoCss() {
    if (this.wc.isDestroyed()) return;
    this.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: page.VIDEO_ONLY(this.videoOn) }]).then((ok) => { if (this.videoOn) this.log(`video css applied: ${ok}`); }).catch(() => {});
  }
  syncVideoView() {
    const r = this.videoRect;
    const show = this.videoOn && !!r && r.width > 20 && r.height > 20 && !!(this.raw && this.raw.hasVideo);
    if (show) {
      const b = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
      const k = JSON.stringify(b);
      if (k !== this.lastBounds) { this.lastBounds = k; this.view.setBounds(b); this.log(`video view at ${k}`); }
    }
    if (show !== this.viewShown) {
      this.viewShown = show;
      if (!show) this.view.setBounds({ x: 0, y: 0, width: 1280, height: 720 }), (this.lastBounds = null);
      this.view.setVisible(show);
      this.log(`video view ${show ? 'shown' : 'hidden'}`);
    }
  }
  destroy() { this.stopPolling(); try { this.wc.close(); } catch { /* ignore */ } }
}

module.exports = { Engine, HOME, songFromVideoTitle, cleanArtist };
