const DEBUG_ENABLED =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("analytics_debug") === "1";

/**
 * Safely send a custom event to Umami Cloud.
 * No-ops gracefully if Umami is blocked by an ad blocker or disabled on non-production domains.
 *
 * @param {string} eventName - Concise snake_case event name.
 * @param {Record<string, string | number | boolean>} [payload] - Optional flat metadata object.
 */
export function trackEvent(eventName, payload = {}) {
  const cleanPayload = Object.fromEntries(
    Object.entries(payload).filter(
      ([, value]) => value !== undefined && value !== null && value !== ""
    )
  );

  if (DEBUG_ENABLED) {
    window.__analyticsDebugLog = window.__analyticsDebugLog || [];
    window.__analyticsDebugLog.push({
      eventName,
      payload: cleanPayload,
      ts: Date.now()
    });
    console.info("[analytics]", eventName, cleanPayload);
  }

  try {
    if (
      typeof window !== "undefined" &&
      window.umami &&
      typeof window.umami.track === "function"
    ) {
      if (Object.keys(cleanPayload).length > 0) {
        window.umami.track(eventName, cleanPayload);
      } else {
        window.umami.track(eventName);
      }
    }
  } catch (_) {
    // Never let analytics interfere with portfolio interactivity
  }
}

/**
 * Resolve which section of the page an element lives in for event attribution.
 *
 * @param {Element} el
 * @returns {string}
 */
function resolveSection(el) {
  if (el.closest("#blog")) return "blog_section";
  if (el.closest(".hero-section")) return "hero";
  if (el.closest("#contact")) return "footer";
  if (el.closest("#case-study-drawer")) return "drawer";
  if (el.closest(".site-header")) return "header";
  return "page";
}

/**
 * Delegated listener for non-blog outbound HTTP(S) and mailto links.
 * Blog card clicks are tracked separately via `blog_read` + read counter to avoid double counting.
 */
export function initOutboundLinkTracking() {
  document.addEventListener("click", (event) => {
    const link = event.target?.closest?.("a[href]");
    if (!link) return;

    if (link.classList.contains("blog-card")) return;

    const href = link.getAttribute("href") || "";
    if (href.startsWith("#")) return;

    if (href.startsWith("mailto:")) {
      trackEvent("outbound_click", {
        destination: "mailto",
        location: resolveSection(link),
        label: link.textContent?.trim().slice(0, 80) || "Email"
      });
      return;
    }

    let url;
    try {
      url = new URL(link.href, window.location.origin);
    } catch (_) {
      return;
    }

    if (url.origin === window.location.origin) return;

    trackEvent("outbound_click", {
      destination: url.hostname.replace(/^www\./, ""),
      location: resolveSection(link),
      label: link.textContent?.trim().slice(0, 80) || url.href,
      url: url.href
    });
  });
}
