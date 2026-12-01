module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  var apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      code: "MISSING_SERVER_KEY",
      error: "Server GEMINI_API_KEY is missing in Vercel Environment Variables."
    });
  }

  try {
    var body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    var prompt = body.prompt;
    var temperature = typeof body.temperature === "number" ? body.temperature : 0.65;

    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "Missing prompt" });
    }

    var fastPrompt = "Be concise and fast: write 1-2 short, practical sentences per JSON field so the response finishes quickly.\n\n" + prompt;
    var models = ["gemini-3.8-flash", "gemini-3.8-flash-lite"];
    var timeouts = [4800, 4000];
    var lastStatus = 500;
    var lastErr = "Gemini API error";

    for (var i = 0; i < models.length; i++) {
      var model = models[i];
      var url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(apiKey);
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, timeouts[i]);

      try {
        var geminiResp = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: fastPrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: temperature,
              maxOutputTokens: 1800
            }
          })
        });
        clearTimeout(timer);

        var data = await geminiResp.json();
        if (geminiResp.ok) {
          return res.status(200).json(data);
        }

        lastStatus = geminiResp.status;
        lastErr = (data && data.error && data.error.message) ? data.error.message : ("Gemini API HTTP " + geminiResp.status);
        if (geminiResp.status === 400 || geminiResp.status === 401 || geminiResp.status === 403) {
          break;
        }
      } catch (fetchErr) {
        clearTimeout(timer);
        lastStatus = 504;
        lastErr = "AI server timeout, try again";
      }
    }

    return res.status(lastStatus).json({ error: lastErr });
  } catch (err) {
    return res.status(500).json({ error: (err && err.message) ? err.message : "Internal Server Error" });
  }
};

