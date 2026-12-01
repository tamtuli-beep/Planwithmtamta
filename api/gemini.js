export const config = {
  runtime: 'edge',
};

export default async function handler(req) {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: corsHeaders,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({
        code: 'MISSING_SERVER_KEY',
        error: 'Server GEMINI_API_KEY is missing in Vercel Environment Variables.',
      }),
      { status: 500, headers: corsHeaders }
    );
  }

  try {
    const { prompt, temperature = 0.65 } = await req.json();
    if (!prompt || typeof prompt !== 'string') {
      return new Response(JSON.stringify({ error: 'Missing prompt' }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const models = ['gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-3-flash'];
    let lastStatus = 500;
    let lastErr = 'Gemini API error';

    for (let attempt = 0; attempt < 4; attempt++) {
      const model = models[Math.min(attempt, models.length - 1)];
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, 700));
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const geminiResp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      });

      const data = await geminiResp.json();
      if (geminiResp.ok) {
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: corsHeaders,
        });
      }

      lastStatus = geminiResp.status;
      lastErr = data?.error?.message || `Gemini API HTTP ${geminiResp.status}`;
      if (geminiResp.status === 400 || geminiResp.status === 401 || geminiResp.status === 403) {
        break;
      }
    }

    return new Response(JSON.stringify({ error: lastErr }), {
      status: lastStatus,
      headers: corsHeaders,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Internal Server Error' }),
      { status: 500, headers: corsHeaders }
    );
  }
}
