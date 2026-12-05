// Vercel serverless function: /api/visa?from=ge&to=fr
// Free, open visa-requirement data (Passport Index, MIT licence). No API key, no billing.
// Primary source: github.com/imorte/passport-index-data (updated 2026)
// Fallback:       github.com/ilyankou/passport-index-dataset (archived, data to Jan 2025)

const PRIMARY = {
  name: 'Passport Index open data',
  repo: 'https://github.com/imorte/passport-index-data',
  urls: [
    'https://raw.githubusercontent.com/imorte/passport-index-data/main/passport-index.json',
    'https://raw.githubusercontent.com/imorte/passport-index-data/master/passport-index.json'
  ],
  commitsApi: 'https://api.github.com/repos/imorte/passport-index-data/commits?per_page=1'
};
const FALLBACK = {
  name: 'Passport Index open data (archive)',
  repo: 'https://github.com/ilyankou/passport-index-dataset',
  url: 'https://raw.githubusercontent.com/ilyankou/passport-index-dataset/master/passport-index-tidy-iso2.csv',
  updated: '2025-01-12'
};
const CACHE_MS = 12 * 60 * 60 * 1000;
let cache = null; // { at, lookup(from,to), source }

async function getText(url, ms) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'planwithmtamta' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.text();
}

function normalise(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v === -1 ? { status: 'same', days: null } : { status: 'visa free', days: v };
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    if (t === '-1') return { status: 'same', days: null };
    if (/^\d+$/.test(t)) return { status: 'visa free', days: Number(t) };
    return { status: t, days: null };
  }
  if (typeof v === 'object') {
    const status = String(v.status ?? v.requirement ?? '').trim().toLowerCase();
    const d = Number(v.days ?? v.duration);
    if (status === '-1') return { status: 'same', days: null };
    if (/^\d+$/.test(status)) return { status: 'visa free', days: Number(status) };
    return { status: status || 'unknown', days: Number.isFinite(d) && d > 0 ? d : null };
  }
  return null;
}

async function loadPrimary() {
  let lastErr;
  for (const url of PRIMARY.urls) {
    try {
      const json = JSON.parse(await getText(url, 8000));
      const map = {};
      Object.keys(json).forEach((k) => { map[k.toLowerCase()] = json[k]; });
      let updated = '';
      try {
        const commits = JSON.parse(await getText(PRIMARY.commitsApi, 3000));
        updated = String(commits?.[0]?.commit?.committer?.date || '').slice(0, 10);
      } catch (_) { /* date is optional */ }
      return {
        source: { name: PRIMARY.name, url: PRIMARY.repo, updated },
        lookup: (from, to) => {
          const row = map[from];
          if (!row) return null;
          const cell = row[to] ?? row[to.toUpperCase()];
          return normalise(cell);
        }
      };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('primary source unavailable');
}

async function loadFallback() {
  const csv = await getText(FALLBACK.url, 8000);
  const map = new Map();
  csv.split(/\r?\n/).slice(1).forEach((line) => {
    const [p, d, req] = line.split(',');
    if (p && d && req !== undefined) map.set(`${p.trim().toLowerCase()}>${d.trim().toLowerCase()}`, req);
  });
  return {
    source: { name: FALLBACK.name, url: FALLBACK.repo, updated: FALLBACK.updated },
    lookup: (from, to) => normalise(map.get(`${from}>${to}`))
  };
}

async function getData() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  let loaded;
  try { loaded = await loadPrimary(); } catch (_) { loaded = await loadFallback(); }
  cache = { at: Date.now(), ...loaded };
  return cache;
}

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const q = req.query || {};
  const from = String(q.from || '').toLowerCase();
  const to = String(q.to || '').toLowerCase();
  if (!/^[a-z]{2}$/.test(from) || !/^[a-z]{2}$/.test(to)) {
    return res.status(400).json({ error: 'Use ?from=xx&to=yy with ISO-2 country codes.' });
  }
  try {
    const data = await getData();
    const hit = data.lookup(from, to);
    if (!hit) {
      res.setHeader('Cache-Control', 'public, s-maxage=3600');
      return res.status(404).json({ error: 'No data for this pair', from, to, source: data.source });
    }
    res.setHeader('Cache-Control', 'public, s-maxage=43200, stale-while-revalidate=86400');
    return res.status(200).json({ from, to, status: hit.status, days: hit.days, source: data.source });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Visa data source unavailable', detail: String(e.message || e).slice(0, 160) });
  }
};
