// Deployed Cloudflare Worker URL (see worker/blog-reads-worker.js)
export const BLOG_READS_API_URL =
  "https://portfolio-blog-reads.vikranthgaddam99.workers.dev";

const LOCAL_STORAGE_KEY = "vg_blog_reads_v1";
const RECENT_CLICK_COOLDOWN_MS = 2000;
const recentClicks = new Map();
const countCache = new Map();

function isApiConfigured() {
  return (
    typeof BLOG_READS_API_URL === "string" &&
    BLOG_READS_API_URL.startsWith("https://") &&
    !BLOG_READS_API_URL.includes("REPLACE_WITH_")
  );
}

/**
 * Produce a URL-safe, KV-safe slug for any blog post.
 *
 * @param {string} value
 * @returns {string}
 */
export function slugifyBlogId(value) {
  return String(value || "post")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Format a numeric read count for compact monospace display.
 *
 * @param {number} count
 * @returns {string}
 */
export function formatReadCount(count) {
  const n = Math.max(0, Number(count) || 0);
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k reads`;
  }
  return n === 1 ? "1 read" : `${n} reads`;
}

function readLocalCounts() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || "{}");
  } catch (_) {
    return {};
  }
}

function writeLocalCounts(map) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
  } catch (_) {
    // Ignore storage quota or private-browsing errors
  }
}

function escapeAttrValue(val) {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(val);
  }
  return String(val).replace(/["\\]/g, "\\$&");
}

function updateBadgeDOM(slug, count) {
  countCache.set(slug, count);
  const formatted = formatReadCount(count);
  document
    .querySelectorAll(`[data-blog-reads="${escapeAttrValue(slug)}"]`)
    .forEach((el) => {
      el.textContent = formatted;
      el.setAttribute("aria-label", formatted);
    });
}

/**
 * Hydrate all rendered blog post cards with their current read counts.
 * Uses local cache immediately to prevent layout shift, then fetches authoritative
 * counts in one batched request from the Cloudflare Worker when configured.
 *
 * @param {string[]} slugs
 */
export async function hydrateBlogReadCounts(slugs) {
  const uniqueSlugs = [...new Set(slugs.filter(Boolean))];
  if (uniqueSlugs.length === 0) return;

  const localCounts = readLocalCounts();
  uniqueSlugs.forEach((slug) => {
    const cached = countCache.get(slug) ?? localCounts[slug] ?? 0;
    updateBadgeDOM(slug, cached);
  });

  if (!isApiConfigured()) return;

  try {
    const url = `${BLOG_READS_API_URL.replace(/\/$/, "")}/reads?slugs=${encodeURIComponent(
      uniqueSlugs.join(",")
    )}`;
    const res = await fetch(url, { method: "GET" });
    if (!res.ok) return;
    const data = await res.json();
    if (data && typeof data.counts === "object") {
      uniqueSlugs.forEach((slug) => {
        const serverCount = Number(data.counts[slug]) || 0;
        updateBadgeDOM(slug, serverCount);
      });
    }
  } catch (_) {
    // Keep cached counts gracefully if Worker is unreachable
  }
}

/**
 * Increment a blog post's click/read count with optimistic UI update
 * and a short cooldown to prevent accidental double-clicks.
 *
 * @param {string} slug
 */
export function incrementBlogRead(slug) {
  if (!slug) return;

  const now = Date.now();
  if (now - (recentClicks.get(slug) || 0) < RECENT_CLICK_COOLDOWN_MS) return;
  recentClicks.set(slug, now);

  const nextCount = (countCache.get(slug) || 0) + 1;
  updateBadgeDOM(slug, nextCount);

  const localCounts = readLocalCounts();
  localCounts[slug] = nextCount;
  writeLocalCounts(localCounts);

  if (!isApiConfigured()) return;

  const url = `${BLOG_READS_API_URL.replace(/\/$/, "")}/reads?slug=${encodeURIComponent(slug)}`;
  fetch(url, { method: "POST", keepalive: true })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && typeof data.count === "number") {
        updateBadgeDOM(slug, data.count);
      }
    })
    .catch(() => {});
}
