// InnerTube client: the same private JSON API that music.youtube.com and www.youtube.com use.
// Calls run inside the hidden YouTube page when it is on the same site (exactly what the page itself does),
// otherwise from the main process with the persistent session's cookies. No API key / quota needed.
const crypto = require('crypto');
const P = require('./parse');

const ORIGIN = { music: 'https://music.youtube.com', yt: 'https://www.youtube.com' };
const CLIENT = {
  music: { clientName: 'WEB_REMIX', clientVersion: '1.20261128.03.00', nameId: '67' },
  yt: { clientName: 'WEB', clientVersion: '2.20261130.09.00', nameId: '1' }
};
// YouTube Music search filters (same values the site uses)
const FILTER = { track: 'II', video: 'IQ', album: 'IY', artist: 'Ig', playlist: 'Io', podcast: 'JQ', episode: 'JI' };
const filterParam = (f) => (FILTER[f] ? `EgWKAQ${FILTER[f]}AWoMEA4QChADEAQQCRAF` : undefined);

// Runs in the page's isolated world: same origin, same cookies as the page.
const PAGE_CALL = (origin, ep, payload) => `(async () => {
  const ck = Object.fromEntries(document.cookie.split(';').map((s) => { const i = s.indexOf('='); return [s.slice(0, i).trim(), s.slice(i + 1)]; }));
  const sap = ck['SAPISID'] || ck['__Secure-3PAPISID'];
  const headers = { 'Content-Type': 'application/json', 'X-Goog-AuthUser': '0', 'X-Origin': ${JSON.stringify(origin)} };
  if (sap) {
    const ts = Math.floor(Date.now() / 1000);
    const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(ts + ' ' + sap + ' ' + ${JSON.stringify(origin)}));
    headers.Authorization = 'SAPISIDHASH ' + ts + '_' + [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  const r = await fetch('/youtubei/v1/${ep}?prettyPrint=false', { method: 'POST', credentials: 'include', headers, body: ${JSON.stringify(payload)} });
  return { status: r.status, text: await r.text() };
})()`;

class InnerTube {
  constructor({ session, getPage, log }) {
    this.ses = session;
    this.getPage = getPage; // () => { wc, site } | null
    this.log = log || (() => {});
    this.gl = 'CL';
    this.hl = 'es';
  }

  setClient(site, version, gl, hl) {
    if (version && CLIENT[site]) CLIENT[site].clientVersion = version;
    if (gl) this.gl = gl;
    if (hl) this.hl = hl;
  }

  async cookie(name) {
    try {
      const list = await this.ses.cookies.get({ url: 'https://www.youtube.com', name });
      return list.length ? list[0].value : null;
    } catch { return null; }
  }
  async loggedIn() { return !!((await this.cookie('SAPISID')) || (await this.cookie('__Secure-3PAPISID'))); }

  async call(site, ep, body) {
    const origin = ORIGIN[site];
    const c = CLIENT[site];
    const payload = JSON.stringify({ context: { client: { clientName: c.clientName, clientVersion: c.clientVersion, hl: this.hl, gl: this.gl } }, ...body });
    const page = this.getPage && this.getPage();
    let res = null;
    if (page && page.site === site && page.wc && !page.wc.isDestroyed()) {
      try { res = await page.wc.executeJavaScriptInIsolatedWorld(998, [{ code: PAGE_CALL(origin, ep, payload) }]); } catch (e) { this.log(`innertube page call ${ep} failed: ${e.message}`); }
    }
    if (!res) res = await this.mainCall(site, ep, payload);
    if (res.status === 401 || res.status === 403) throw Object.assign(new Error('YouTube pidió iniciar sesión para esto'), { status: res.status });
    if (res.status >= 400) throw Object.assign(new Error(`YouTube respondió ${res.status}`), { status: res.status });
    try { return JSON.parse(res.text); } catch { throw new Error('Respuesta de YouTube no válida'); }
  }

  async mainCall(site, ep, payload) {
    const origin = ORIGIN[site];
    const headers = { 'Content-Type': 'application/json', 'X-Goog-AuthUser': '0', 'X-Origin': origin, Origin: origin, Referer: origin + '/', 'X-Youtube-Client-Name': CLIENT[site].nameId, 'X-Youtube-Client-Version': CLIENT[site].clientVersion };
    const sap = (await this.cookie('SAPISID')) || (await this.cookie('__Secure-3PAPISID'));
    if (sap) {
      const ts = Math.floor(Date.now() / 1000);
      headers.Authorization = `SAPISIDHASH ${ts}_${crypto.createHash('sha1').update(`${ts} ${sap} ${origin}`).digest('hex')}`;
    }
    const r = await this.ses.fetch(`${origin}/youtubei/v1/${ep}?prettyPrint=false`, { method: 'POST', headers, body: payload, credentials: 'include' });
    return { status: r.status, text: await r.text() };
  }

  // ---- high level ----
  async search(q, type) {
    if (type === 'ytvideo') {
      const j = await this.call('yt', 'search', { query: q, params: 'EgIQAQ%3D%3D' });
      return { tracks: [], videos: P.items(j).filter((x) => x.kind === 'ytvideo').slice(0, 25), artists: [], albums: [], playlists: [], podcasts: [], episodes: [] };
    }
    const params = filterParam(type);
    let R = P.parseSearch(await this.call('music', 'search', params ? { query: q, params } : { query: q }));
    if (params) {
      const g = { track: 'tracks', video: 'videos', album: 'albums', artist: 'artists', playlist: 'playlists', podcast: 'podcasts', episode: 'episodes' }[type];
      if (!R[g].length) { // filter codes changed? fall back to the unfiltered search
        this.log(`search filter ${type} returned nothing, using unfiltered results`);
        R = P.parseSearch(await this.call('music', 'search', { query: q }));
      }
      for (const k of Object.keys(R)) if (k !== g) R[k] = [];
    }
    return R;
  }

  async detail(kind, id) {
    const j = await this.call('music', 'browse', { browseId: id });
    return P.parseBrowse(j, kind, id);
  }

  async libraryPlaylists() {
    const j = await this.call('music', 'browse', { browseId: 'FEmusic_liked_playlists' });
    return P.parseLibraryPlaylists(j);
  }

  async queue(site, videoId, playlistId) {
    if (site === 'yt') {
      const j = await this.call('yt', 'next', playlistId ? { videoId, playlistId } : { videoId });
      const n = P.parseNext(j);
      if (n.items.length > 1) return { playlistId: n.playlistId || playlistId, title: n.title, items: n.items };
      const sug = P.items(j).filter((x) => x.kind === 'ytvideo' && x.videoId !== videoId).slice(0, 20);
      return { playlistId: null, title: 'A continuación en YouTube', suggestions: true, items: sug };
    }
    const j = await this.call('music', 'next', { videoId, playlistId: playlistId || `RDAMVM${videoId}`, isAudioOnly: true, enablePersistentPlaylistPanel: true });
    const n = P.parseNext(j);
    return { playlistId: n.playlistId || playlistId, title: n.title, items: n.items };
  }

  async addToPlaylistOptions(videoId) {
    const j = await this.call('music', 'playlist/get_add_to_playlist', { videoIds: [videoId] });
    return P.parseAddToPlaylist(j);
  }
  async addToPlaylist(playlistId, videoId) {
    const j = await this.call('music', 'browse/edit_playlist', { playlistId, actions: [{ action: 'ACTION_ADD_VIDEO', addedVideoId: videoId, dedupeOption: 'DEDUPE_OPTION_SKIP' }] });
    if (j.status && j.status !== 'STATUS_SUCCEEDED') throw new Error('YouTube no aceptó el cambio en la playlist');
    return true;
  }
  async createPlaylist(title, videoId) {
    const j = await this.call('music', 'playlist/create', { title: String(title).slice(0, 150), description: 'Creada con TubeWidget', privacyStatus: 'PRIVATE', videoIds: videoId ? [videoId] : [] });
    if (!j.playlistId) throw new Error('YouTube no creó la playlist');
    return { id: j.playlistId, name: title };
  }
  async like(videoId, on) {
    await this.call('music', on ? 'like/like' : 'like/removelike', { target: { videoId } });
    return on;
  }
}

module.exports = { InnerTube, ORIGIN };
