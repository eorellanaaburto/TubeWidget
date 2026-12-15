// Scripts that run inside the hidden YouTube / YouTube Music page, in an isolated world
// (they see the DOM, never the page's own JavaScript). They only read state and press the
// page's own buttons — no ad blocking, nothing YouTube's own player wouldn't do.

// Shared helpers, prepended to every script.
const HELPERS = `
  const $ = (s, r) => (r || document).querySelector(s);
  const first = (sels) => { for (const s of sels) { const e = document.querySelector(s); if (e) return e; } return null; };
  const music = location.hostname === 'music.youtube.com';
  const video = () => document.querySelector('video.html5-main-video') || document.querySelector('#movie_player video') || document.querySelector('video');
  const SEL = {
    play: ['.ytmusicPlayerControlsPlayPauseButton button', 'ytmusic-player-bar #play-pause-button', '.ytp-play-button'],
    next: ['.ytmusicPlayerControlsNextButton button', 'ytmusic-player-bar .next-button', '.ytp-next-button'],
    prev: ['.ytmusicPlayerControlsPreviousButton button', 'ytmusic-player-bar .previous-button', '.ytp-prev-button'],
    shuffle: ['.ytmusicPlayerControlsShuffleButton button', 'ytmusic-player-bar .shuffle'],
    repeat: ['.ytmusicPlayerControlsRepeatButton button', 'ytmusic-player-bar .repeat']
  };
  const visible = (e) => !!e && !e.disabled && e.getAttribute('aria-disabled') !== 'true';
  function likeButton() {
    // new YouTube Music + YouTube: toggle-button view models; old YouTube Music: like-button-renderer
    const old = $('ytmusic-player-bar ytmusic-like-button-renderer');
    if (old) return { el: $('#button-shape-like button', old) || $('.like', old), pressed: old.getAttribute('like-status') === 'LIKE' };
    const scopes = music ? ['ytmusic-player-page', 'ytmusic-app-layout', 'body'] : ['ytd-watch-metadata', '#above-the-fold', 'body'];
    for (const sc of scopes) {
      const root = document.querySelector(sc);
      if (!root) continue;
      const b = [...root.querySelectorAll('like-button-view-model button, toggle-button-view-model button, segmented-like-dislike-button-view-model button')]
        .find((x) => /me gusta|like/i.test(x.getAttribute('aria-label') || '') && !/no me gusta|dislike/i.test(x.getAttribute('aria-label') || ''));
      if (b) return { el: b, pressed: b.getAttribute('aria-pressed') === 'true' };
    }
    return null;
  }
`;

// Reads everything the widget shows. Returns a plain object.
const STATE = `(() => {${HELPERS}
  const v = video();
  const md = navigator.mediaSession && navigator.mediaSession.metadata;
  const u = new URL(location.href);
  let art = null;
  if (md && md.artwork && md.artwork.length) {
    const a = [...md.artwork].sort((x, y) => (parseInt(y.sizes) || 0) - (parseInt(x.sizes) || 0));
    art = { big: a[0].src, small: (a.find((x) => (parseInt(x.sizes) || 0) <= 130) || a[a.length - 1]).src };
  }
  const lk = likeButton();
  const sh = first(SEL.shuffle), rp = first(SEL.repeat);
  const rpl = rp ? (rp.getAttribute('aria-label') || rp.getAttribute('title') || '') : '';
  const av = $('ytmusic-av-toggle');
  const player = document.querySelector('#movie_player');
  const there = first(['ytmusic-you-there-renderer', 'yt-confirm-dialog-renderer #confirm-button']);
  let ver = null, gl = null;
  if (!window.__twVer) {
    const html = document.documentElement.innerHTML;
    const m = /"INNERTUBE_CLIENT_VERSION":"([^"]+)"/.exec(html);
    const g = /"GL":"([A-Z]{2})"/.exec(html);
    window.__twVer = m ? m[1] : '-';
    window.__twGl = g ? g[1] : null;
  }
  ver = window.__twVer !== '-' ? window.__twVer : null; gl = window.__twGl;
  return {
    site: music ? 'music' : 'yt',
    path: u.pathname,
    videoId: u.searchParams.get('v'),
    list: u.searchParams.get('list'),
    title: md ? md.title : (document.title || '').replace(/ - YouTube( Music)?$/, ''),
    artist: md ? md.artist : '',
    album: md ? md.album : '',
    art,
    hasMedia: !!(v && (v.currentSrc || v.src)),
    duration: v && isFinite(v.duration) ? v.duration : 0,
    time: v ? v.currentTime : 0,
    paused: v ? v.paused : true,
    ended: v ? v.ended : false,
    waiting: v ? v.readyState < 3 && !v.paused : false,
    volume: v ? Math.round(v.volume * 100) : null,
    muted: v ? v.muted : false,
    hasVideo: !!(v && v.videoWidth > 0),
    videoMode: av ? av.getAttribute('is-video-playback-mode-selected') === 'true' : null,
    canSwitch: !!(av && av.hasAttribute('selected-item-has-video')),
    ad: !!(player && player.classList.contains('ad-showing')) || !!document.querySelector('.ad-showing'),
    liked: lk ? lk.pressed : null,
    shuffle: sh ? sh.getAttribute('aria-pressed') === 'true' || sh.classList.contains('style-default-active') : null,
    repeat: rp ? (/uno|one|una/i.test(rpl) && !/no repetir|off/i.test(rpl) ? 'track' : /todo|all/i.test(rpl) && !/no repetir/i.test(rpl) ? 'context' : 'off') : null,
    youThere: !!(there && there.offsetParent !== null),
    ver, gl
  };
})()`;

// Commands. Each returns { ok, fallback? }.
const CMD = (cmd) => `(() => {${HELPERS}
  const c = ${JSON.stringify(cmd)};
  const v = video();
  const click = (sels) => { const b = first(sels); if (visible(b)) { b.click(); return true; } return false; };
  switch (c.type) {
    case 'toggle':
      if (click(SEL.play)) return { ok: true };
      if (v) { if (v.paused) v.play(); else v.pause(); return { ok: true }; }
      return { ok: false };
    case 'play': if (v && v.paused) { if (!click(SEL.play)) v.play(); } return { ok: true };
    case 'pause': if (v && !v.paused) { if (!click(SEL.play)) v.pause(); } return { ok: true };
    case 'next': return { ok: click(SEL.next), fallback: true };
    case 'prev':
      if (v && v.currentTime > 4) { v.currentTime = 0; return { ok: true }; }
      if (click(SEL.prev)) return { ok: true };
      if (v) { v.currentTime = 0; return { ok: true }; }
      return { ok: false };
    case 'seek': if (v && isFinite(c.s)) { v.currentTime = Math.max(0, c.s); return { ok: true }; } return { ok: false };
    case 'volume': if (v && isFinite(c.value)) { v.muted = false; v.volume = Math.max(0, Math.min(1, c.value / 100)); return { ok: true }; } return { ok: false };
    case 'shuffle': return { ok: click(SEL.shuffle) };
    case 'repeat': return { ok: click(SEL.repeat) };
    case 'like': { const lk = likeButton(); if (lk && lk.el) { lk.el.click(); return { ok: true, was: lk.pressed }; } return { ok: false, fallback: true }; }
    case 'av': { // YouTube Music: switch between song (audio) and video
      const b = document.querySelector(c.video ? 'ytmusic-av-toggle .video-button' : 'ytmusic-av-toggle .song-button');
      if (b) { b.click(); return { ok: true }; } return { ok: false };
    }
    case 'stillThere': {
      const b = first(['ytmusic-you-there-renderer button', 'ytmusic-you-there-renderer tp-yt-paper-button', 'yt-confirm-dialog-renderer #confirm-button button', 'yt-confirm-dialog-renderer #confirm-button']);
      if (b) { b.click(); return { ok: true }; } return { ok: false };
    }
  }
  return { ok: false };
})()`;

// Shows only the <video>, filling the view, so the view itself can be placed inside the widget.
const VIDEO_ONLY = (on) => `(() => {
  const ID = 'tubewidget-video-only';
  const old = document.getElementById(ID);
  document.querySelectorAll('.tw-vanc').forEach((e) => e.classList.remove('tw-vanc'));
  document.querySelectorAll('.tw-vtarget').forEach((e) => e.classList.remove('tw-vtarget'));
  if (!${on ? 'true' : 'false'}) { if (old) old.remove(); return true; }
  const v = document.querySelector('video.html5-main-video') || document.querySelector('#movie_player video') || document.querySelector('video');
  if (!v) return false;
  const st = old || document.createElement('style');
  st.id = ID;
  st.textContent = \`
    html, body { background: #000 !important; overflow: hidden !important; }
    body * { visibility: hidden !important; }
    .tw-vtarget { visibility: visible !important; position: fixed !important; inset: 0 !important; left: 0 !important; top: 0 !important;
      width: 100vw !important; height: 100vh !important; max-width: none !important; max-height: none !important; margin: 0 !important;
      object-fit: contain !important; background: #000 !important; z-index: 2147483647 !important; transform: none !important; }
    .tw-vanc { transform: none !important; filter: none !important; contain: none !important; clip-path: none !important; perspective: none !important;
      will-change: auto !important; backdrop-filter: none !important; overflow: visible !important; }
    ::-webkit-scrollbar { display: none !important; }\`;
  if (!old) (document.head || document.documentElement).appendChild(st);
  v.classList.add('tw-vtarget');
  for (let e = v.parentElement; e && e !== document.documentElement; e = e.parentElement) e.classList.add('tw-vanc');
  return true;
})()`;

module.exports = { STATE, CMD, VIDEO_ONLY };
