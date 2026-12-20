(function () {
  "use strict";

  var BRAND_KEY = "xishi";
  var DEBOUNCE_MS = 800;
  var SCROLL_THRESHOLDS = [25, 50, 75, 90];
  var PORTAL_HOST = "shoe.sixiangjialaundry.com";
  var LINE_XISHI_PATH_RE = /^\/(?:R\/)?(?:ti\/p|oaMessage)\/@873axiro(?:\/|$)/i;

  var viewSent = false;
  var scrollFired = {};
  var scrollFiredCount = 0;
  var scrollRafPending = false;
  var clickTimes = typeof WeakMap === "function" ? new WeakMap() : null;

  function getPathname() {
    return window.location && window.location.pathname ? window.location.pathname : "/";
  }

  function getContentId() {
    var body = document.body;
    if (body && body.dataset && body.dataset.xishiPageId) {
      return body.dataset.xishiPageId;
    }
    return getPathname();
  }

  function sendEvent(name, params) {
    if (!name || typeof name !== "string") return false;
    if (typeof window.gtag !== "function") return false;

    var payload = {
      brand: BRAND_KEY,
      page_path: getPathname(),
      transport_type: "beacon"
    };

    if (params && typeof params === "object") {
      Object.assign(payload, params);
      payload.brand = BRAND_KEY;
    }

    try {
      window.gtag("event", name, payload);
      return true;
    } catch (_err) {
      return false;
    }
  }

  function emitViewService() {
    if (viewSent) return;
    if (!document.body) return;
    viewSent = true;
    sendEvent("view_service", {
      content_id: getContentId(),
      service_division: BRAND_KEY
    });
  }

  function isElementDebounced(el) {
    var now = Date.now();
    var last = 0;
    if (clickTimes) {
      last = clickTimes.get(el) || 0;
      if (now - last < DEBOUNCE_MS) return true;
      clickTimes.set(el, now);
      return false;
    }
    last = el.__xishiLastClickTs || 0;
    if (now - last < DEBOUNCE_MS) return true;
    el.__xishiLastClickTs = now;
    return false;
  }

  function findClosestTarget(node, selector) {
    if (!node) return null;
    var el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return null;
    if (typeof el.closest === "function") {
      return el.closest(selector);
    }
    return null;
  }

  function cleanLabel(text) {
    if (!text || typeof text !== "string") return "";
    return text.replace(/\s+/g, " ").trim().slice(0, 64);
  }

  function getCtaId(el, fallback) {
    var attr = el.getAttribute ? el.getAttribute("data-xishi-cta") : "";
    if (attr && attr.trim()) return attr.trim().slice(0, 80);
    if (el.id && String(el.id).trim()) return String(el.id).trim().slice(0, 80);
    var label = cleanLabel(el.textContent);
    if (label) return label;
    return fallback;
  }

  function parseUrl(rawHref) {
    if (!rawHref) return null;
    try {
      return new URL(rawHref, window.location.href);
    } catch (_err) {
      return null;
    }
  }

  function isLineXishiUrl(parsed) {
    if (!parsed) return false;
    var host = (parsed.hostname || "").toLowerCase();
    if (!/(^|\.)line\.me$/.test(host)) return false;
    var rawPath = parsed.pathname || "";
    var decodedPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch (_err) {
      return false;
    }
    return LINE_XISHI_PATH_RE.test(decodedPath);
  }

  function isPortalUrl(parsed) {
    if (!parsed) return false;
    var host = (parsed.hostname || "").toLowerCase();
    return host === PORTAL_HOST;
  }

  function onDocumentClick(event) {
    if (!event || !event.target) return;
    var el = findClosestTarget(event.target, "a[href], [data-xishi-cta]");
    if (!el) return;

    var rawHref = el.getAttribute ? el.getAttribute("href") || "" : "";
    var hasCtaAttr = Boolean(el.hasAttribute && el.hasAttribute("data-xishi-cta"));
    var parsed = parseUrl(rawHref);
    var isPortal = isPortalUrl(parsed);
    var isLineXishi = isLineXishiUrl(parsed);

    if (!isPortal && !isLineXishi && !hasCtaAttr) return;
    if (isElementDebounced(el)) return;

    if (isPortal) {
      var portalCta = getCtaId(el, "xishi_portal");
      sendEvent("xishi_portal_click", {
        cta_name: portalCta,
        brand: BRAND_KEY,
        content_id: getContentId()
      });
      return;
    }

    var contentId = getContentId();
    if (isLineXishi) {
      var lineCtaId = getCtaId(el, "xishi_line_cta");
      sendEvent("xishi_cta_click", {
        cta_name: lineCtaId,
        link_source: lineCtaId,
        brand: BRAND_KEY,
        content_id: contentId
      });
      sendEvent("line_click", {
        link_source: lineCtaId,
        cta_name: lineCtaId,
        brand: BRAND_KEY,
        content_id: contentId
      });
      sendEvent("click_line_cta", {
        cta_name: lineCtaId,
        link_source: lineCtaId,
        brand: BRAND_KEY,
        content_id: contentId
      });
      return;
    }

    var ctaId = getCtaId(el, "xishi_cta");
    sendEvent("xishi_cta_click", {
      cta_name: ctaId,
      link_source: ctaId,
      brand: BRAND_KEY,
      content_id: contentId
    });
  }

  function evaluateScrollDepth() {
    scrollRafPending = false;
    var docEl = document.documentElement;
    var body = document.body;
    if (!docEl || !body) return;

    var scrollTop = window.pageYOffset || docEl.scrollTop || body.scrollTop || 0;
    if (scrollTop <= 0) return;

    var viewportH = window.innerHeight || docEl.clientHeight || 0;
    var docH = Math.max(docEl.scrollHeight || 0, body.scrollHeight || 0);
    if (docH <= 0 || docH <= viewportH) return;

    var percent = Math.min(100, Math.round(((scrollTop + viewportH) / docH) * 100));
    var contentId = getContentId();

    for (var i = 0; i < SCROLL_THRESHOLDS.length; i += 1) {
      var threshold = SCROLL_THRESHOLDS[i];
      if (!scrollFired[threshold] && percent >= threshold) {
        scrollFired[threshold] = true;
        scrollFiredCount += 1;
        sendEvent("scroll_depth", {
          percent_scrolled: threshold,
          content_id: contentId,
          service_division: BRAND_KEY
        });
      }
    }

    if (scrollFiredCount >= SCROLL_THRESHOLDS.length) {
      window.removeEventListener("scroll", onScroll);
    }
  }

  function onScroll() {
    if (scrollRafPending || scrollFiredCount >= SCROLL_THRESHOLDS.length) return;
    scrollRafPending = true;
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(evaluateScrollDepth);
    } else {
      window.setTimeout(evaluateScrollDepth, 100);
    }
  }

  try {
    Object.defineProperty(window, "__xishiTrack", {
      value: sendEvent,
      writable: false,
      configurable: false,
      enumerable: true
    });
  } catch (_err) {
    window.__xishiTrack = sendEvent;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", emitViewService, { once: true });
  } else {
    emitViewService();
  }

  document.addEventListener("click", onDocumentClick);
  window.addEventListener("scroll", onScroll, { passive: true });
})();
