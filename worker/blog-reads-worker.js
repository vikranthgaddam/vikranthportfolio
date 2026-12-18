/**
 * Free Cloudflare Worker + Workers KV backend for persistent blog post read counters.
 *
 * Setup (takes ~3 minutes, 100% free tier):
 *   1. Open https://dash.cloudflare.com -> Workers & Pages -> KV -> Create namespace: `BLOG_READS`
 *   2. Go to Workers & Pages -> Create Worker -> paste this file -> Deploy
 *   3. Open Worker Settings -> Bindings -> Add KV Namespace binding:
 *        Variable name: BLOG_READS
 *        KV namespace:  BLOG_READS
 *   4. Copy your deployed Worker URL (e.g. https://portfolio-blog-reads.<subdomain>.workers.dev)
 *      into `BLOG_READS_API_URL` inside `js/blog-reads.js`.
 *
 * Endpoints:
 *   GET  /reads?slugs=slug-1,slug-2   -> { counts: { "slug-1": 12, "slug-2": 4 } }
 *   POST /reads?slug=slug-1           -> { slug: "slug-1", count: 13 }
 */

const ALLOWED_ORIGINS = new Set([
  "https://vikranthgaddam.com",
  "https://www.vikranthgaddam.com",
  "http://localhost:8080",
  "http://127.0.0.1:8080"
]);

const SLUG_REGEX = /^[a-z0-9-]{1,80}$/;
const MAX_SLUGS_PER_REQUEST = 20;

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://vikranthgaddam.com";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin"
  };
}

function jsonResponse(body, status, request) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/reads") {
      return jsonResponse({ error: "Not found" }, 404, request);
    }

    if (!env || !env.BLOG_READS) {
      return jsonResponse(
        { error: "Missing BLOG_READS KV namespace binding" },
        500,
        request
      );
    }

    if (request.method === "GET") {
      const rawSlugs = (url.searchParams.get("slugs") || "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => SLUG_REGEX.test(s))
        .slice(0, MAX_SLUGS_PER_REQUEST);

      const entries = await Promise.all(
        rawSlugs.map(async (slug) => {
          const val = await env.BLOG_READS.get(`read:${slug}`);
          return [slug, val ? parseInt(val, 10) || 0 : 0];
        })
      );

      return jsonResponse({ counts: Object.fromEntries(entries) }, 200, request);
    }

    if (request.method === "POST") {
      const slug = (url.searchParams.get("slug") || "").trim().toLowerCase();
      if (!SLUG_REGEX.test(slug)) {
        return jsonResponse({ error: "Invalid slug" }, 400, request);
      }

      const key = `read:${slug}`;
      const current = await env.BLOG_READS.get(key);
      const next = (current ? parseInt(current, 10) || 0 : 0) + 1;
      await env.BLOG_READS.put(key, String(next));

      return jsonResponse({ slug, count: next }, 200, request);
    }

    return jsonResponse({ error: "Method not allowed" }, 405, request);
  }
};
