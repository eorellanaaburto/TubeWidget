// Synced lyrics from LRCLIB (https://lrclib.net), a free and open lyrics database.
const BASE = 'https://lrclib.net/api';
const cache = new Map(); // trackId -> result
let backoffUntil = 0;
let userAgent = 'TubeWidget (desktop widget designed by Meinmundy)';

function setVersion(v) { userAgent = `TubeWidget v${v} (desktop widget designed by Meinmundy)`; }

// "[01:23.45]text" (a line may carry several timestamps). Returns [{ t: ms, text }] sorted.
function parseLrc(lrc) {
  if (!lrc) return [];
  const out = [];
  for (const raw of String(lrc).split(/\r?\n/)) {
    const stamps = [];
    let rest = raw;
    let m;
    while ((m = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/.exec(rest))) {
      const frac = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) : 0;
      stamps.push(parseInt(m[1], 10) * 60000 + parseInt(m[2], 10) * 1000 + frac);
      rest = rest.slice(m[0].length);
    }
    if (!stamps.length) continue; // metadata like [ar:...] or plain text
    const text = rest.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim(); // drop word-level tags
    for (const t of stamps) out.push({ t, text });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

async function getJson(path) {
  if (Date.now() < backoffUntil) throw Object.assign(new Error('rate'), { rate: true });
  const r = await fetch(BASE + path, { headers: { 'User-Agent': userAgent, 'Lrclib-Client': userAgent } });
  if (r.status === 404) return null;
  if (r.status === 429) {
    const s = parseInt(r.headers.get('retry-after') || '30', 10);
    backoffUntil = Date.now() + Math.min(Math.max(s, 5), 600) * 1000 * (1 + Math.random() * 0.3);
    throw Object.assign(new Error('rate'), { rate: true });
  }
  if (!r.ok) throw new Error(`LRCLIB ${r.status}`);
  return r.json();
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\s*[([].*?(remaster|version|live|en vivo|feat|ft\.|edit|mono|stereo).*?[)\]]/g, '')
  .replace(/\s+-\s+.*(remaster|version|live|en vivo|edit).*$/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function pick(list, track) {
  const d = Math.round(track.durationMs / 1000);
  const name = norm(track.name);
  const scored = (list || [])
    .filter((x) => x && (x.syncedLyrics || x.instrumental))
    .map((x) => {
      let score = 0;
      const dd = Math.abs((x.duration || 0) - d);
      if (dd <= 2) score += 4; else if (dd <= 5) score += 2; else if (dd > 15) score -= 5;
      if (norm(x.trackName) === name) score += 3;
      if (norm(x.artistName).includes(norm(track.mainArtist))) score += 2;
      if (x.syncedLyrics) score += 1;
      return { x, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored.length && scored[0].score >= 5 ? scored[0].x : null;
}

function result(rec) {
  if (!rec) return { status: 'none', lines: [] };
  if (rec.instrumental) return { status: 'instrumental', lines: [] };
  const lines = parseLrc(rec.syncedLyrics);
  if (lines.length) return { status: 'synced', lines, source: `${rec.artistName} — ${rec.trackName}` };
  return { status: rec.plainLyrics ? 'plain' : 'none', lines: [] };
}

// track: { id, name, mainArtist, album: { name }, durationMs, isEpisode }
async function forTrack(track) {
  if (!track || track.isEpisode) return { status: 'none', lines: [] };
  if (cache.has(track.id)) return cache.get(track.id);
  const d = Math.round(track.durationMs / 1000);
  let res = null;
  try {
    const qs = new URLSearchParams({ track_name: track.name, artist_name: track.mainArtist || '' });
    if (track.album && track.album.name) qs.set('album_name', track.album.name);
    if (d >= 1 && d <= 3600) qs.set('duration', String(d));
    let rec = await getJson(`/get?${qs}`);
    if (!rec || (!rec.syncedLyrics && !rec.instrumental)) {
      const s1 = await getJson(`/search?${new URLSearchParams({ track_name: track.name, artist_name: track.mainArtist || '' })}`);
      rec = pick(s1, track) || rec;
      if (!rec || (!rec.syncedLyrics && !rec.instrumental)) {
        const s2 = await getJson(`/search?${new URLSearchParams({ q: `${norm(track.name)} ${track.mainArtist || ''}` })}`);
        rec = pick(s2, track) || rec;
      }
    }
    res = result(rec);
  } catch (e) {
    return { status: e.rate ? 'busy' : 'error', lines: [] }; // not cached: retry next time
  }
  cache.set(track.id, res);
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return res;
}

module.exports = { forTrack, parseLrc, setVersion, _norm: norm };
