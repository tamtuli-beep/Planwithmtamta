// Vercel serverless function: /api/gemini
// Configure GEMINI_API_KEY in Vercel -> Project Settings -> Environment Variables.
// The in-memory limiter is best-effort per function instance. For stronger production
// protection across instances, add a shared rate-limit store (e.g. Upstash Redis).
const MODELS = process.env.GEMINI_MODEL
  ? [process.env.GEMINI_MODEL]
  : ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
const MAX_PROMPT = 12000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 12;
const requestsByIp = new Map();

function extractJson(text) {
  const t = String(text || '').replace(/```json|```/gi, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  return a !== -1 && b > a ? t.slice(a, b + 1) : t;
}

function allowRequest(ip, now = Date.now()) {
  const current = (requestsByIp.get(ip) || []).filter((time) => now - time < RATE_WINDOW_MS);
  if (current.length >= RATE_LIMIT) {
    requestsByIp.set(ip, current);
    return false;
  }
  current.push(now);
  requestsByIp.set(ip, current);
  if (requestsByIp.size > 500) {
    for (const [key, times] of requestsByIp) {
      if (!times.some((time) => now - time < RATE_WINDOW_MS)) requestsByIp.delete(key);
    }
  }
  return true;
}

// level 0 = full config, 1 = without thinking/token settings, 2 = temperature only.
// Lower levels are used automatically if a model rejects a setting with HTTP 400.
function buildConfig(temp, grounded, level) {
  const cfg = { temperature: temp };
  if (!grounded && level < 2) cfg.responseMimeType = 'application/json';
  if (level === 0) {
    cfg.maxOutputTokens = 16384;
    cfg.thinkingConfig = { thinkingBudget: 0 };
  }
  return cfg;
}

async function callModel(model, key, prompt, temp, grounded, timeoutMs, level = 0) {
  const generationConfig = buildConfig(temp, grounded, level);
  const body = { contents: [{ parts: [{ text: prompt }] }], generationConfig };
  if (grounded) body.tools = [{ google_search: {} }];
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await r.json().catch(() => ({}));
  return { r, data };
}

async function diagnose(req, res) {
  const key = process.env.GEMINI_API_KEY;
  const out = { key_present: Boolean(key), models_configured: MODELS, available_models: [], tests: [] };
  if (!key) return res.status(200).json(out);
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (!allowRequest(forwarded || String(req.socket?.remoteAddress || 'unknown'))) return res.status(429).json({ error: 'Too many requests' });
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(8000) });
    const j = await r.json().catch(() => ({}));
    out.models_http = r.status;
    out.available_models = (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name).replace('models/', ''))
      .filter((n) => /gemini/.test(n)).slice(0, 60);
    if (!r.ok) out.models_error = String((j.error && j.error.message) || '').slice(0, 200);
  } catch (e) { out.models_error = String((e && e.message) || e).slice(0, 150); }
  for (const model of MODELS.slice(0, 3)) {
    const t = { model };
    try {
      const { r, data } = await callModel(model, key, 'Use web search and answer ONLY with JSON {"today":"YYYY-MM-DD"} for today\'s date.', 0.1, true, 15000);
      const cand = data.candidates && data.candidates[0];
      t.grounded_http = r.status;
      t.has_grounding_metadata = Boolean(cand && cand.groundingMetadata);
      t.grounding_chunks = ((cand && cand.groundingMetadata && cand.groundingMetadata.groundingChunks) || []).length;
      if (!r.ok) t.error = String((data.error && data.error.message) || '').slice(0, 250);
    } catch (e) { t.error = String((e && e.message) || e).slice(0, 150); }
    out.tests.push(t);
  }
  out.plain_tests = [];
  for (const model of MODELS.slice(0, 2)) {
    for (let level = 0; level <= 2; level++) {
      const t = { model, level };
      try {
        const { r, data } = await callModel(model, key, 'Reply ONLY with JSON {"ok":true}', 0.1, false, 12000, level);
        t.http = r.status;
        if (!r.ok) t.error = String((data.error && data.error.message) || '').slice(0, 250);
      } catch (e) { t.error = String((e && e.message) || e).slice(0, 150); }
      out.plain_tests.push(t);
      if (t.http === 200) break;
    }
  }
  return res.status(200).json(out);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' && /[?&]diag=1(&|$)/.test(String(req.url || ''))) return diagnose(req, res);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const origin = req.headers.origin || '';
  const allowedOrigin = /^https:\/\/planwithmtamta\.vercel\.app$/.test(origin)
    || /^http:\/\/localhost:\d+$/.test(origin)
    || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin);
  if (!allowedOrigin) return res.status(403).json({ error: 'Forbidden origin' });

  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || String(req.socket?.remoteAddress || 'unknown');
  if (!allowRequest(ip)) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Too many requests. Please try again shortly.', code: 'RATE_LIMITED' });
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'Server GEMINI_API_KEY missing', code: 'MISSING_SERVER_KEY' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { prompt, temperature, grounded } = body;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT) {
    return res.status(400).json({ error: `Prompt must be a non-empty string of at most ${MAX_PROMPT} characters.` });
  }
  const numericTemp = Number(temperature);
  const temp = Number.isFinite(numericTemp) ? Math.min(Math.max(numericTemp, 0), 1) : 0.5;
  const wantGrounding = grounded !== false;

  let lastErr = 'Gemini error';
  let groundingError = '';
  const t0 = Date.now();
  const TOTAL_BUDGET_MS = 55_000; // Vercel maxDuration is 60s
  const remaining = () => TOTAL_BUDGET_MS - (Date.now() - t0);
  for (const model of MODELS) {
    if (remaining() < 4_000) break;
    try {
      let out = null;
      let usedGrounding = false;
      const groundedTimeout = Math.min(24_000, remaining() - 15_000);
      if (wantGrounding && groundedTimeout >= 5_000) {
        try {
          out = await callModel(model, key, prompt, temp, true, groundedTimeout);
          usedGrounding = Boolean(out && out.r.ok);
          if (!out.r.ok) groundingError = `HTTP ${out.r.status}: ${(out.data && out.data.error && out.data.error.message) || ''}`.slice(0, 220);
        } catch (e) { out = null; groundingError = String((e && e.message) || e).slice(0, 120); }
      }
      if (!out || !out.r.ok) {
        for (let level = 0; level <= 2; level++) {
          if (remaining() < 3_000) break;
          out = await callModel(model, key, prompt, temp, false, Math.min(20_000, remaining() - 2_000), level);
          if (out.r.status !== 400) break;
          console.error(`[gemini] ${model} rejected config level ${level}:`, (out.data && out.data.error && out.data.error.message) || '');
        }
        usedGrounding = false;
      }
      const { r, data } = out;
      if (r.ok) {
        const cand = data.candidates && data.candidates[0];
        if (cand && cand.content && cand.content.parts) {
          const text = cand.content.parts.map((part) => part.text || '').join('');
          cand.content.parts = [{ text: extractJson(text) }];
        }
        const chunks = (cand && cand.groundingMetadata && cand.groundingMetadata.groundingChunks) || [];
        const seen = new Set();
        data._sources = chunks
          .map((chunk) => chunk.web)
          .filter((web) => web && /^https:\/\//.test(web.uri || '') && !seen.has(web.uri) && seen.add(web.uri))
          .slice(0, 5)
          .map((web) => ({ uri: web.uri, title: web.title || '' }));
        data._grounded = usedGrounding;
        data._groundingError = (wantGrounding && !(usedGrounding && data._sources.length)) ? (groundingError || 'model returned no search sources') : '';
        if (data._groundingError) console.error('[gemini] grounding unavailable:', data._groundingError);
        data._checkedAt = new Date().toISOString();
        return res.status(200).json(data);
      }
      lastErr = `${model}: ${(data && data.error && data.error.message) || 'HTTP ' + r.status}`;
      if ([400, 401, 403].includes(r.status)) break;
    } catch (error) {
      lastErr = String(error.message || error);
    }
  }
  return res.status(502).json({ error: lastErr });
};
