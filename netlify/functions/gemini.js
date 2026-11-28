exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "Method Not Allowed" })
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: "GEMINI_API_KEY Netlify Environment Variables vich set nahi hai."
      })
    };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch (e) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Invalid JSON body" })
    };
  }

  const { parts, useSearch = false } = payload;
  if (!Array.isArray(parts) || parts.length === 0) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ error: "Missing prompt parts" })
    };
  }

  const models = ["gemini-3.8-flash", "gemini-2.5-flash"];

  async function tryGenerate(model, withSearch) {
    const body = { contents: [{ role: "user", parts }] };
    if (withSearch) {
      body.tools = [{ google_search: {} }];
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    const data = await res.json();
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }

    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("\n")
      .trim();

    if (!text) {
      throw new Error("Empty response from Gemini");
    }
    return text;
  }

  let lastError = "Gemini API request failed";
  for (const model of models) {
    try {
      const text = await tryGenerate(model, useSearch);
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ text, model })
      };
    } catch (err) {
      lastError = err.message;
      if (useSearch && err.status === 400) {
        try {
          const text = await tryGenerate(model, false);
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ text, model })
          };
        } catch (retryErr) {
          lastError = retryErr.message;
        }
      }
    }
  }

  return {
    statusCode: 502,
    headers,
    body: JSON.stringify({ error: lastError })
  };
};
