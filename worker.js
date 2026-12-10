export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN || "*";
    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const urlObj = new URL(request.url);
    const targetUrl = urlObj.searchParams.get("url");

    if (urlObj.pathname === "/health") {
      return jsonResponse({ ok: true, service: "siyaj-multi-source-worker" }, 200, corsHeaders);
    }

    if (!targetUrl) {
      return jsonResponse({ ok: false, error: "يرجى تمرير معامل url" }, 400, corsHeaders);
    }

    let parsedTarget;
    try {
      parsedTarget = new URL(targetUrl);
    } catch {
      return jsonResponse({ ok: false, error: "الرابط غير صالح" }, 400, corsHeaders);
    }

    if (!["http:", "https:"].includes(parsedTarget.protocol)) {
      return jsonResponse({ ok: false, error: "يُسمح فقط بروابط http و https" }, 400, corsHeaders);
    }

    const hostname = parsedTarget.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".local")) {
      return jsonResponse({ ok: false, error: "لا يُسمح بالوصول إلى العناوين المحلية" }, 403, corsHeaders);
    }

    try {
      // 1) مسار يوتيوب الرسمي
      if (hostname.includes("youtube.com") || hostname === "youtu.be") {
        const videoId = extractYouTubeId(parsedTarget);
        if (!videoId) {
          return jsonResponse({ ok: false, error: "تعذر استخراج معرّف فيديو YouTube" }, 400, corsHeaders);
        }
        if (!env.YOUTUBE_API_KEY) {
          return jsonResponse({ ok: false, error: "مفتاح YOUTUBE_API_KEY غير مضبوط في Worker" }, 500, corsHeaders);
        }

        const comments = await fetchYouTubeComments(videoId, env.YOUTUBE_API_KEY);
        return jsonResponse({
          ok: true,
          source: "youtube",
          videoId,
          count: comments.length,
          comments
        }, 200, corsHeaders);
      }

      // 2) مسار المواقع والصفحات العامة المفتوحة
      const response = await fetch(parsedTarget.toString(), {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SiyajAnalyzer/1.0)"
        }
      });

      if (!response.ok) {
        return jsonResponse({
          ok: false,
          error: `تعذر جلب الصفحة من الموقع (رمز الحالة: ${response.status})`
        }, 502, corsHeaders);
      }

      const html = await response.text();
      const extractedItems = extractTextBlocksFromHtml(html);

      return jsonResponse({
        ok: true,
        source: "webpage",
        url: parsedTarget.toString(),
        count: extractedItems.length,
        comments: extractedItems
      }, 200, corsHeaders);

    } catch (err) {
      return jsonResponse({
        ok: false,
        error: err && err.message ? err.message : "حدث خطأ أثناء المعالجة"
      }, 500, corsHeaders);
    }
  }
};

function jsonResponse(data, status, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders
    }
  });
}

function extractYouTubeId(url) {
  if (url.hostname === "youtu.be") {
    return url.pathname.replace("/", "").trim() || null;
  }
  if (url.searchParams.get("v")) {
    return url.searchParams.get("v").trim();
  }
  const parts = url.pathname.split("/").filter(Boolean);
  const idx = parts.findIndex((p) => ["shorts", "embed", "v"].includes(p));
  if (idx !== -1 && parts[idx + 1]) {
    return parts[idx + 1].trim();
  }
  return null;
}

async function fetchYouTubeComments(videoId, apiKey) {
  const allComments = [];
  let pageToken = "";
  let pages = 0;

  while (pages < 10) {
    const apiUrl = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
    apiUrl.searchParams.set("part", "snippet");
    apiUrl.searchParams.set("videoId", videoId);
    apiUrl.searchParams.set("maxResults", "100");
    apiUrl.searchParams.set("textFormat", "plainText");
    apiUrl.searchParams.set("key", apiKey);
    if (pageToken) {
      apiUrl.searchParams.set("pageToken", pageToken);
    }

    const res = await fetch(apiUrl.toString());
    const data = await res.json();

    if (!res.ok || data.error) {
      throw new Error(data.error?.message || "فشل جلب تعليقات YouTube API");
    }

    for (const item of data.items || []) {
      const top = item.snippet?.topLevelComment?.snippet;
      if (top?.textDisplay) {
        allComments.push({
          author: top.authorDisplayName || "مستخدم",
          text: top.textDisplay.trim(),
          publishedAt: top.publishedAt || ""
        });
      }
    }

    pageToken = data.nextPageToken || "";
    pages += 1;
    if (!pageToken) break;
  }

  return allComments;
}

function extractTextBlocksFromHtml(html) {
  const cleanedHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");

  const blocks = [];
  const matches = cleanedHtml.match(/<(p|li|article|blockquote|div)[^>]*>([\s\S]*?)<\/\1>/gi) || [];

  for (const rawBlock of matches) {
    const text = rawBlock
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();

    if (text.length >= 15 && text.length <= 1500 && !blocks.includes(text)) {
      blocks.push(text);
    }
    if (blocks.length >= 200) break;
  }

  return blocks.map((text, index) => ({
    author: `مصدر_ويب_${index + 1}`,
    text
  }));
}
