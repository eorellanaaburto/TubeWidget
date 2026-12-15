/* Parsers for YouTube / YouTube Music InnerTube JSON (the same private JSON the web pages use).
   Defensive by design: walks the response looking for known renderers instead of fixed paths,
   so small layout changes on YouTube's side don't break everything. Works in Node and in a page. */
(function (root) {
  const isObj = (o) => o && typeof o === 'object';

  function txt(o) {
    if (!o) return '';
    if (typeof o === 'string') return o;
    if (o.simpleText) return o.simpleText;
    if (Array.isArray(o.runs)) return o.runs.map((r) => r.text || '').join('');
    if (o.content && typeof o.content === 'string') return o.content; // view models
    return '';
  }

  // depth-limited search for the first value under `key`
  function find(o, key, depth = 12) {
    if (!isObj(o) || depth < 0) return undefined;
    if (Object.prototype.hasOwnProperty.call(o, key)) return o[key];
    for (const k of Object.keys(o)) {
      const v = find(o[k], key, depth - 1);
      if (v !== undefined) return v;
    }
    return undefined;
  }

  function walk(o, fn, depth = 0) {
    if (!isObj(o) || depth > 60) return;
    if (Array.isArray(o)) { for (const x of o) walk(x, fn, depth + 1); return; }
    for (const k of Object.keys(o)) {
      if (fn(k, o[k]) === false) continue; // false = don't descend
      walk(o[k], fn, depth + 1);
    }
  }

  function thumbs(o) {
    let list = find(o, 'thumbnails', 10);
    if (!Array.isArray(list) || !list.length) {
      const src = find(o, 'sources', 10); // view models use image.sources
      if (Array.isArray(src) && src.length && src[0].url) list = src;
    }
    if (!Array.isArray(list) || !list.length) return { thumb: null, image: null };
    const fix = (u) => (u && u.startsWith('//') ? 'https:' + u : u);
    const sorted = list.filter((t) => t && t.url).slice().sort((a, b) => (a.width || 0) - (b.width || 0));
    if (!sorted.length) return { thumb: null, image: null };
    const small = sorted.find((t) => (t.width || 0) >= 90) || sorted[sorted.length - 1];
    let big = sorted[sorted.length - 1].url;
    // googleusercontent art can be requested bigger
    big = big.replace(/=w\d+-h\d+(-[a-z0-9-]+)?$/i, '=w544-h544-l90-rj');
    return { thumb: fix(small.url), image: fix(big) };
  }

  const parseDur = (s) => {
    const m = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(String(s || '').trim());
    if (!m) return 0;
    return m[3] ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 : (+m[1] * 60 + +m[2]) * 1000;
  };

  const PAGE_KIND = {
    MUSIC_PAGE_TYPE_ARTIST: 'artist', MUSIC_PAGE_TYPE_USER_CHANNEL: 'artist', MUSIC_PAGE_TYPE_LIBRARY_ARTIST: 'artist',
    MUSIC_PAGE_TYPE_ALBUM: 'album', MUSIC_PAGE_TYPE_AUDIOBOOK: 'album',
    MUSIC_PAGE_TYPE_PLAYLIST: 'playlist',
    MUSIC_PAGE_TYPE_PODCAST_SHOW_DETAIL_PAGE: 'podcast',
    MUSIC_PAGE_TYPE_NON_MUSIC_AUDIO_TRACK_PAGE: 'episode'
  };
  const VIDEO_KIND = { MUSIC_VIDEO_TYPE_ATV: 'track', MUSIC_VIDEO_TYPE_OMV: 'video', MUSIC_VIDEO_TYPE_UGC: 'video', MUSIC_VIDEO_TYPE_OFFICIAL_SOURCE_MUSIC: 'video', MUSIC_VIDEO_TYPE_PODCAST_EPISODE: 'episode' };
  const TYPE_WORDS = /^(canción|cancion|song|video|vídeo|álbum|album|sencillo|single|ep|artista|artist|playlist|lista|episodio|episode|podcast|perfil|profile)$/i;

  function endpointInfo(r) {
    const we = find(r, 'watchEndpoint', 14);
    const be = find(r, 'browseEndpoint', 14);
    const wpe = find(r, 'watchPlaylistEndpoint', 14);
    const out = {};
    if (we && we.videoId) {
      out.videoId = we.videoId;
      if (we.playlistId) out.playlistId = we.playlistId;
      const mvt = find(we, 'musicVideoType', 6);
      out.videoKind = VIDEO_KIND[mvt] || null;
    }
    if (be && be.browseId) {
      out.browseId = be.browseId;
      const pt = find(be, 'pageType', 6);
      out.pageKind = PAGE_KIND[pt] || (be.browseId.startsWith('UC') ? 'artist' : be.browseId.startsWith('MPRE') ? 'album' : be.browseId.startsWith('VL') ? 'playlist' : be.browseId.startsWith('MPSP') ? 'podcast' : null);
    }
    if (wpe && wpe.playlistId) out.playlistId = out.playlistId || wpe.playlistId;
    return out;
  }

  function subtitleParts(runs) {
    runs = (runs || []).filter((r) => r && r.text && r.text.trim() !== '•' && r.text !== ' • ');
    const artists = [];
    let dur = 0;
    const plain = [];
    runs.forEach((r, i) => {
      const t = r.text.trim();
      if (!t || t === '•' || t === '&' || t === ',') return;
      if (parseDur(t)) { dur = parseDur(t); return; }
      if (i === 0 && TYPE_WORDS.test(t)) return;
      const pt = r.navigationEndpoint && find(r.navigationEndpoint, 'pageType', 6);
      if (pt === 'MUSIC_PAGE_TYPE_ARTIST' || pt === 'MUSIC_PAGE_TYPE_USER_CHANNEL') artists.push(t);
      plain.push(t);
    });
    return { artists: artists.join(', '), sub: plain.join(' • '), durationMs: dur };
  }

  // musicResponsiveListItemRenderer: rows in search results, albums, playlists
  function fromListItem(r) {
    const cols = (r.flexColumns || []).map((c) => (c.musicResponsiveListItemFlexColumnRenderer || {}).text || {});
    const name = txt(cols[0]);
    if (!name) return null;
    const runs = [];
    cols.slice(1).forEach((c, i) => { if (i) runs.push({ text: ' • ' }); runs.push(...(c.runs || [])); });
    const sp = subtitleParts(runs);
    const fixed = (r.fixedColumns || []).map((c) => txt((c.musicResponsiveListItemFixedColumnRenderer || {}).text)).find((t) => parseDur(t));
    const t = thumbs(r.thumbnail);
    // a row that navigates to a page (album, playlist, artist, podcast) is that page, even if it has a play button
    if (r.navigationEndpoint && r.navigationEndpoint.browseEndpoint) {
      const ep = endpointInfo({ navigationEndpoint: r.navigationEndpoint });
      const play = endpointInfo({ overlay: r.overlay });
      if (!ep.pageKind) return null;
      return { kind: ep.pageKind, name, sub: sp.sub, artists: sp.artists || sp.sub, durationMs: 0, videoId: null, browseId: ep.browseId, playlistId: play.playlistId || null, ...t };
    }
    const ep = endpointInfo({ c: cols[0], o: r.overlay, n: r.navigationEndpoint }); // never the menu
    const videoId = (r.playlistItemData && r.playlistItemData.videoId) || ep.videoId;
    const kind = videoId ? (ep.videoKind || 'track') : (ep.pageKind || null);
    if (!kind) return null;
    return { kind, name, sub: sp.sub, artists: sp.artists || sp.sub, durationMs: fixed ? parseDur(fixed) : sp.durationMs, videoId: videoId || null, browseId: videoId ? null : ep.browseId || null, playlistId: ep.playlistId || null, ...t };
  }

  // musicTwoRowItemRenderer: cards (albums, playlists, artists in carousels)
  function fromTwoRow(r) {
    const name = txt(r.title);
    if (!name) return null;
    const sp = subtitleParts((r.subtitle && r.subtitle.runs) || []);
    const ep = endpointInfo(r.navigationEndpoint || {});
    const t = thumbs(r.thumbnailRenderer || r.thumbnail);
    let kind = ep.videoId ? (ep.videoKind || 'video') : ep.pageKind;
    if (!kind) return null;
    const play = find(r.thumbnailOverlay || {}, 'watchPlaylistEndpoint', 10) || find(r.thumbnailOverlay || {}, 'watchEndpoint', 10);
    return { kind, name, sub: sp.sub, artists: sp.artists || sp.sub, durationMs: sp.durationMs, videoId: ep.videoId || null, browseId: ep.videoId ? null : ep.browseId, playlistId: ep.playlistId || (play && play.playlistId) || null, ...t };
  }

  // musicMultiRowListItemRenderer: podcast episodes
  function fromMultiRow(r) {
    const name = txt(r.title);
    if (!name) return null;
    const ep = endpointInfo(r.title || r);
    const ep2 = ep.videoId ? ep : endpointInfo(r.onTap || r);
    const t = thumbs(r.thumbnail);
    const sub = txt(r.subtitle);
    const dur = (sub.match(/(\d+)\s*min/) || [])[1];
    return { kind: 'episode', name, sub, artists: sub, durationMs: dur ? +dur * 60000 : 0, videoId: ep2.videoId || null, browseId: ep2.videoId ? null : ep2.browseId || null, playlistId: null, ...t };
  }

  // musicCardShelfRenderer: the big "top result" card
  function fromCardShelf(r) {
    const name = txt(r.title);
    if (!name) return null;
    const ep = endpointInfo(r.title);
    const ep2 = ep.videoId || ep.browseId ? ep : endpointInfo(r.buttons || r.onTap || {});
    const sp = subtitleParts((r.subtitle && r.subtitle.runs) || []);
    const kind = ep2.videoId ? (ep2.videoKind || 'track') : ep2.pageKind;
    if (!kind) return null;
    return { kind, name, sub: sp.sub, artists: sp.artists || sp.sub, durationMs: sp.durationMs, videoId: ep2.videoId || null, browseId: ep2.videoId ? null : ep2.browseId, playlistId: ep2.playlistId || null, top: true, ...thumbs(r.thumbnail) };
  }

  // www.youtube.com: videoRenderer / lockupViewModel
  function fromVideoRenderer(r) {
    if (!r.videoId) return null;
    const name = txt(r.title);
    const ch = txt(r.ownerText || r.longBylineText || r.shortBylineText);
    return { kind: 'ytvideo', name, sub: [ch, txt(r.viewCountText || r.shortViewCountText)].filter(Boolean).join(' • '), artists: ch, durationMs: parseDur(txt(r.lengthText)), videoId: r.videoId, browseId: null, playlistId: null, site: 'yt', ...thumbs(r.thumbnail) };
  }
  function fromLockup(r) {
    if (r.contentType && !/VIDEO/.test(r.contentType)) return null;
    const id = r.contentId;
    if (!id || id.length !== 11) return null;
    const meta = find(r, 'lockupMetadataViewModel', 8) || {};
    const name = txt(meta.title);
    const rows = find(meta, 'metadataRows', 8) || [];
    const parts = [];
    rows.forEach((row) => (row.metadataParts || []).forEach((p) => { const t = txt(p.text); if (t) parts.push(t); }));
    const badge = find(r, 'thumbnailBadgeViewModel', 10);
    return { kind: 'ytvideo', name, sub: parts.join(' • '), artists: parts[0] || '', durationMs: badge ? parseDur(badge.text) : 0, videoId: id, browseId: null, playlistId: null, site: 'yt', ...thumbs(r.contentImage || r) };
  }

  const ROW_PARSERS = {
    musicResponsiveListItemRenderer: fromListItem,
    musicTwoRowItemRenderer: fromTwoRow,
    musicMultiRowListItemRenderer: fromMultiRow,
    musicCardShelfRenderer: fromCardShelf,
    videoRenderer: fromVideoRenderer,
    lockupViewModel: fromLockup
  };

  function items(json) {
    const out = [];
    const seen = new Set();
    walk(json, (k, v) => {
      const p = ROW_PARSERS[k];
      if (!p || !isObj(v)) return true;
      let it = null;
      try { it = p(v); } catch { it = null; }
      if (it) {
        const key = it.kind + ':' + (it.videoId || it.browseId || it.name);
        if (!seen.has(key)) { seen.add(key); out.push(it); }
      }
      // the top-result card also contains rows; keep descending only into it
      return k === 'musicCardShelfRenderer';
    });
    return out;
  }

  const GROUPS = { track: 'tracks', video: 'videos', ytvideo: 'videos', artist: 'artists', album: 'albums', playlist: 'playlists', podcast: 'podcasts', episode: 'episodes' };
  function parseSearch(json) {
    const R = { tracks: [], videos: [], artists: [], albums: [], playlists: [], podcasts: [], episodes: [] };
    for (const it of items(json)) { const g = GROUPS[it.kind]; if (g) R[g].push(it); }
    return R;
  }

  const HEADERS = ['musicResponsiveHeaderRenderer', 'musicImmersiveHeaderRenderer', 'musicVisualHeaderRenderer', 'musicDetailHeaderRenderer', 'musicHeaderRenderer'];
  function header(json) {
    let h = null;
    for (const name of HEADERS) {
      walk(json, (k, v) => {
        if (h) return false;
        if (k === name && isObj(v) && txt(v.title)) { h = v; return false; }
        return true;
      });
      if (h) break;
    }
    if (!h) return { name: '', sub: '', thumb: null, image: null };
    const sub = [txt(h.straplineTextOne), txt(h.subtitle), txt(h.secondSubtitle)].filter(Boolean).join(' • ');
    const desc = txt(h.description && (h.description.musicDescriptionShelfRenderer ? h.description.musicDescriptionShelfRenderer.description : h.description));
    return { name: txt(h.title), sub, desc, strap: txt(h.straplineTextOne), ...thumbs(h.thumbnail || h.foregroundThumbnail || h) };
  }

  function parseBrowse(json, kind, browseId) {
    const h = header(json);
    const all = items(json);
    const d = { kind, id: browseId, name: h.name, sub: h.sub, thumb: h.thumb, image: h.image, tracks: [], albums: [], playlistId: null };
    // playlist id used to play the whole thing
    let pl = null;
    walk(json, (k, v) => {
      if (pl) return false;
      if ((k === 'watchPlaylistEndpoint' || k === 'watchEndpoint') && v && v.playlistId && !/^RD/.test(v.playlistId) ) { pl = v.playlistId; return false; }
      return true;
    });
    if (kind === 'playlist' && browseId && browseId.startsWith('VL')) pl = browseId.slice(2);
    d.playlistId = pl;
    if (kind === 'artist') {
      d.tracks = all.filter((x) => x.videoId && (x.kind === 'track' || x.kind === 'video')).slice(0, 12);
      d.albums = all.filter((x) => x.kind === 'album' || x.kind === 'playlist');
    } else if (kind === 'podcast') {
      d.tracks = all.filter((x) => x.videoId);
    } else {
      d.tracks = all.filter((x) => x.videoId);
      // album rows carry no thumbnail or artist: use the album's
      const albumArtist = (h.strap || '').trim();
      d.tracks.forEach((t) => {
        if (!t.thumb) { t.thumb = d.thumb; t.image = d.image; }
        if (kind === 'album' && albumArtist) { t.sub = t.sub ? albumArtist + ' • ' + t.sub : albumArtist; t.artists = albumArtist; }
      });
    }
    return d;
  }

  function parseAddToPlaylist(json) {
    const out = [];
    walk(json, (k, v) => {
      if (k !== 'playlistAddToOptionRenderer' || !isObj(v)) return true;
      if (v.playlistId && v.playlistId !== 'LM' && v.playlistId !== 'WL') out.push({ id: v.playlistId, name: txt(v.title), contains: v.containsSelectedVideos === 'ALL', sub: v.privacy === 'PRIVATE' ? 'Privada' : v.privacy === 'UNLISTED' ? 'No listada' : v.privacy === 'PUBLIC' ? 'Pública' : '', ...thumbs(v.thumbnail || {}) });
      return false;
    });
    return out;
  }

  function parseLibraryPlaylists(json) {
    return items(json).filter((x) => x.kind === 'playlist' && x.browseId);
  }

  // 'next' endpoint: the play queue (skipping the song/video counterpart of each row)
  function parseNext(json) {
    const out = [];
    let playlistId = null, title = '';
    walk(json, (k, v) => {
      if (k === 'counterpart') return false;
      if (k === 'playlistPanelRenderer' && isObj(v) && !playlistId) { playlistId = v.playlistId || null; title = txt(v.title); }
      if (k === 'playlistPanelVideoRenderer' && isObj(v)) {
        if (v.videoId) {
          const by = txt(v.longBylineText || v.shortBylineText);
          out.push({ kind: 'track', videoId: v.videoId, name: txt(v.title), artists: by.split(' • ')[0], sub: by, durationMs: parseDur(txt(v.lengthText)), selected: !!v.selected, ...thumbs(v.thumbnail) });
        }
        return false;
      }
      return true;
    });
    return { playlistId, title, items: out };
  }

  const api = { txt, find, walk, thumbs, items, parseSearch, parseBrowse, parseAddToPlaylist, parseLibraryPlaylists, parseNext, parseDur, header };
  root.TWParse = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
