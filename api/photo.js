// Vercel serverless function: /api/photo?q=Eiffel%20Tower%20Paris
// Free stock photos. Uses Unsplash (UNSPLASH_ACCESS_KEY) or Pexels (PEXELS_API_KEY), whichever key exists.
// Keys: Vercel -> Settings -> Environment Variables. No card, no billing.
// Both services require credit to the photographer and the service; the site shows it under each photo.
// Unsplash also asks to "trigger a download" when a photo is used: /api/photo?track=<download_location>.

const BLOCK_RE = /\b(war|attack|bombing|explosion|fire|disaster|earthquake|flood|protest|riot|funeral|accident|crash|weapon|gun|blood|military|soldier|police)\b/i;
const APP = 'planwithmtamta';

function send(res, code, body, cache) {
  res.setHeader('Cache-Control', cache || 'no-store');
  return res.status(code).json(body);
}

async function searchUnsplash(q, key) {
  const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&orientation=landscape&per_page=10&content_filter=high`;
  const r = await fetch(url, { headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Object.assign(new Error(`Unsplash HTTP ${r.status}`), { status: r.status });
  const data = await r.json();
  const utm = `utm_source=${APP}&utm_medium=referral`;
  return (data.results || [])
    .filter((p) => p && p.urls && !BLOCK_RE.test(`${p.alt_description || ''} ${p.description || ''}`))
    .map((p) => ({
      src: p.urls.regular,
      alt: String(p.alt_description || ''),
      photographer: String((p.user && p.user.name) || 'Unsplash'),
      photographer_url: `${(p.user && p.user.links && p.user.links.html) || 'https://unsplash.com'}?${utm}`,
      url: `https://unsplash.com/?${utm}`,
      source: 'Unsplash',
      track: (p.links && p.links.download_location) || ''
    }));
}

async function searchPexels(q, key) {
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=landscape&per_page=10`;
  const r = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Object.assign(new Error(`Pexels HTTP ${r.status}`), { status: r.status });
  const data = await r.json();
  return (data.photos || [])
    .filter((p) => p && p.src && !BLOCK_RE.test(String(p.alt || '')))
    .map((p) => ({
      src: p.src.landscape || p.src.large || p.src.medium,
      alt: String(p.alt || ''),
      photographer: String(p.photographer || ''),
      photographer_url: String(p.photographer_url || ''),
      url: String(p.url || 'https://www.pexels.com/'),
      source: 'Pexels'
    }));
}

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, { error: 'Method not allowed' });
  }
  const unsplashKey = process.env.UNSPLASH_ACCESS_KEY;
  const pexelsKey = process.env.PEXELS_API_KEY;
  const query = req.query || {};

  if (query.track) {
    const t = String(query.track);
    if (!unsplashKey || !/^https:\/\/api\.unsplash\.com\/photos\/[\w-]+\/download(\?[\w=&%.-]*)?$/.test(t)) {
      return send(res, 400, { error: 'Invalid track URL' });
    }
    try {
      await fetch(t, { headers: { Authorization: `Client-ID ${unsplashKey}` }, signal: AbortSignal.timeout(5000) });
    } catch (_) {}
    return send(res, 200, { ok: true });
  }

  if (!unsplashKey && !pexelsKey) {
    return send(res, 503, { error: 'No photo API key configured (UNSPLASH_ACCESS_KEY or PEXELS_API_KEY)', code: 'NO_KEY' });
  }
  const q = String(query.q || '').trim().slice(0, 100);
  if (q.length < 2) return send(res, 400, { error: 'Use ?q=place name' });

  try {
    let photos = [];
    if (unsplashKey) {
      try { photos = await searchUnsplash(q, unsplashKey); } catch (e) { if (!pexelsKey) throw e; }
    }
    if (!photos.length && pexelsKey) photos = await searchPexels(q, pexelsKey);
    return send(res, 200, { query: q, photos }, 'public, s-maxage=604800, stale-while-revalidate=86400');
  } catch (e) {
    return send(res, e.status === 429 || e.status === 403 ? 429 : 502, { error: 'Photo service unavailable', detail: String(e.message || e).slice(0, 120) });
  }
};
