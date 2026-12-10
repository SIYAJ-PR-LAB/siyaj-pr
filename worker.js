/**
 * SIYAJ PR - Cloudflare Worker
 * Reads public YouTube comments through the official YouTube Data API v3.
 * Required Worker secrets/variables:
 *   YOUTUBE_API_KEY (Secret)
 *   ALLOWED_ORIGIN (Variable; exact GitHub Pages origin, e.g. https://USERNAME.github.io)
 */
const corsHeaders = (origin, allowedOrigin) => ({
  "Access-Control-Allow-Origin": allowedOrigin === "*" ? "*" : (origin === allowedOrigin ? origin : "null"),
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Session-Id",
  "Vary": "Origin",
  "Content-Type": "application/json; charset=utf-8",
});

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers });
}

function getVideoId(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "youtu.be") return u.pathname.split("/").filter(Boolean)[0] || null;
  if (!["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(host)) return null;
  if (u.pathname === "/watch") return u.searchParams.get("v");
  const parts = u.pathname.split("/").filter(Boolean);
  if (["shorts", "embed", "live"].includes(parts[0])) return parts[1] || null;
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = (env.ALLOWED_ORIGIN || "").trim();
    const headers = corsHeaders(origin, allowedOrigin);
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      if (allowedOrigin && allowedOrigin !== "*" && origin !== allowedOrigin) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers });
    }

    if (allowedOrigin && allowedOrigin !== "*" && origin !== allowedOrigin) {
      return json({ error: "ORIGIN_NOT_ALLOWED", message: "هذا النطاق غير مسموح له باستخدام خدمة سِياج." }, 403, headers);
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ ok: true, service: "SIYAJ YouTube comments API" }, 200, headers);
    }

    if (url.pathname !== "/api/fetch-comments" || request.method !== "POST") {
      return json({ error: "NOT_FOUND", message: "المسار غير موجود." }, 404, headers);
    }

    if (!env.YOUTUBE_API_KEY) {
      return json({ error: "MISSING_API_KEY", message: "لم يتم إعداد مفتاح YouTube API في أسرار Worker." }, 500, headers);
    }

    let body;
    try { body = await request.json(); }
    catch { return json({ error: "INVALID_JSON", message: "تعذر قراءة الطلب." }, 400, headers); }

    const videoId = getVideoId(String(body.url || "").trim());
    if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      return json({ error: "INVALID_YOUTUBE_URL", message: "أدخل رابط فيديو YouTube صالحاً." }, 400, headers);
    }

    const comments = [];
    const seen = new Set();
    let pageToken = "";
    const maxPages = 10; // Up to 1,000 top-level comment threads per request.

    try {
      for (let page = 0; page < maxPages; page++) {
        const apiUrl = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
        apiUrl.searchParams.set("part", "snippet,replies");
        apiUrl.searchParams.set("videoId", videoId);
        apiUrl.searchParams.set("maxResults", "100");
        apiUrl.searchParams.set("textFormat", "plainText");
        apiUrl.searchParams.set("order", "relevance");
        apiUrl.searchParams.set("key", env.YOUTUBE_API_KEY);
        if (pageToken) apiUrl.searchParams.set("pageToken", pageToken);

        const apiResponse = await fetch(apiUrl.toString());
        const payload = await apiResponse.json().catch(() => ({}));
        if (!apiResponse.ok) {
          const apiReason = payload?.error?.errors?.[0]?.reason || "YOUTUBE_API_ERROR";
          const apiMessage = payload?.error?.message || "فشل YouTube API في جلب التعليقات.";
          const status = apiResponse.status === 404 ? 404 : (apiResponse.status === 403 ? 403 : 502);
          return json({ error: apiReason, message: apiMessage }, status, headers);
        }

        for (const thread of (payload.items || [])) {
          const top = thread?.snippet?.topLevelComment?.snippet?.textDisplay;
          if (top) {
            const clean = String(top).replace(/\s+/g, " ").trim();
            if (clean && !seen.has(clean)) { seen.add(clean); comments.push(clean); }
          }
          for (const reply of (thread?.replies?.comments || [])) {
            const text = reply?.snippet?.textDisplay;
            if (text) {
              const clean = String(text).replace(/\s+/g, " ").trim();
              if (clean && !seen.has(clean)) { seen.add(clean); comments.push(clean); }
            }
          }
        }
        pageToken = payload.nextPageToken || "";
        if (!pageToken) break;
      }

      if (!comments.length) {
        return json({ error: "NO_COMMENTS", message: "لم يعثر YouTube API على تعليقات متاحة لهذا الفيديو. قد تكون التعليقات معطلة أو غير متاحة." }, 200, headers);
      }
      return json({ ok: true, videoId, count: comments.length, comments, source: "YouTube Data API v3" }, 200, headers);
    } catch (error) {
      return json({ error: "UPSTREAM_FAILURE", message: "تعذر الاتصال بخدمة YouTube حالياً." }, 502, headers);
    }
  }
};
