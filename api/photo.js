// Vercel serverless function: /api/photo?q=Trevi%20Fountain%20Rome
// Free stock photos from Pexels (https://www.pexels.com/api/). Needs a free key:
// Vercel -> Settings -> Environment Variables -> PEXELS_API_KEY. No card, no billing.
// Pexels requires credit to Pexels and the photographer; the site shows it under each photo.

const BLOCK_RE = /\b(war|attack|bombing|explosion|fire|disaster|earthquake|flood|protest|riot|funeral|accident|crash|weapon|gun|blood|military|soldier|police|ruins of war)\b/i;

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const key = process.env.PEXELS_API_KEY;
  if (!key) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'PEXELS_API_KEY is not configured', code: 'NO_KEY' });
  }
  const q = String((req.query && req.query.q) || '').trim().slice(0, 100);
  if (q.length < 2) return res.status(400).json({ error: 'Use ?q=place name' });

  try {
    const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=landscape&per_page=10`;
    const r = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(r.status === 429 ? 429 : 502).json({ error: `Pexels HTTP ${r.status}` });
    }
    const data = await r.json();
    const photos = (data.photos || [])
      .filter((p) => p && p.src && !BLOCK_RE.test(String(p.alt || '')))
      .map((p) => ({
        src: p.src.landscape || p.src.large || p.src.medium,
        alt: String(p.alt || ''),
        photographer: String(p.photographer || ''),
        photographer_url: String(p.photographer_url || ''),
        url: String(p.url || 'https://www.pexels.com/')
      }));
    // Same search → same answer: cache at Vercel's edge for a week to save the free quota.
    res.setHeader('Cache-Control', 'public, s-maxage=604800, stale-while-revalidate=86400');
    return res.status(200).json({ query: q, photos });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Photo service unavailable', detail: String(e.message || e).slice(0, 120) });
  }
};
