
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

    var models = ["gemini-3.8-flash", "gemini-3-flash", "gemini-2.5-flash"];
    var lastStatus = 500;
    var lastErr = "Gemini API error";

    for (var i = 0; i < models.length; i++) {
      var model = models[i];
      var url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(apiKey);
      var geminiResp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: temperature
          }
        })
      });

      var data = await geminiResp.json();
      if (geminiResp.ok) {
        return res.status(200).json(data);
      }

      lastStatus = geminiResp.status;
      lastErr = (data && data.error && data.error.message) ? data.error.message : ("Gemini API HTTP " + geminiResp.status);
      var lowerErr = lastErr.toLowerCase();
      var canFallback = geminiResp.status === 404 || lowerErr.indexOf("no longer available") !== -1 || lowerErr.indexOf("not found") !== -1 || lowerErr.indexOf("not supported") !== -1;
      if (!canFallback) {
        break;
      }
    }

    return res.status(lastStatus).json({ error: lastErr });
  } catch (err) {
    return res.status(500).json({ error: (err && err.message) ? err.message : "Internal Server Error" });
  }
};
