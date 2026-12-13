(function (root) {
  function phaseFromTimes(startAt, endAt, studyMin, breakMin, now) {
    if (now >= endAt) return "ended";
    if (now < startAt) return "none";
    if (breakMin <= 0) return "study";
    const cycle = (studyMin + breakMin) * 60;
    if (cycle <= 0) return "study";
    const offset = (now - startAt) % cycle;
    return offset < studyMin * 60 ? "study" : "break";
  }

  function routeYoutubeUrl(url) {
    const parsed = new URL(url);
    const path = parsed.pathname;
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "blocked";
    if (path === "/" || path === "") return "home";
    if (path === "/results") {
      return (parsed.searchParams.get("search_query") || "").trim() ? "results" : "home";
    }
    if (path === "/watch" && parsed.searchParams.has("v")) return "watch";
    if (path === "/live" || path.startsWith("/live/")) return "live";
    if (path.startsWith("/shorts/")) return "shorts";
    return "blocked";
  }

  function videoFromHref(href, origin) {
    const url = new URL(href, origin);
    const short = url.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})/);
    if (short) return {id: short[1], isShort: true};
    const id = url.searchParams.get("v");
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? {id, isShort: false} : null;
  }

  function videoIdFromUrl(url) {
    const live = new URL(url).pathname.match(/^\/live\/([A-Za-z0-9_-]{11})/);
    if (live) return live[1];
    const video = videoFromHref(url, url);
    return video ? video.id : null;
  }

  function searchHomeUrl(origin) {
    return new URL("/", origin).href;
  }

  function shouldEnforceVideoLock(phase, allowed) {
    return phase === "study" && !allowed;
  }

  function formatMinutes(seconds) {
    const total = Math.max(0, Math.ceil(seconds / 60));
    return String(total);
  }

  function limitItems(items, limit) {
    return Array.from(items).slice(0, limit || 20);
  }

  const api = {
    phaseFromTimes,
    routeYoutubeUrl,
    searchHomeUrl,
    videoFromHref,
    videoIdFromUrl,
    shouldEnforceVideoLock,
    formatMinutes,
    limitItems
  };
  if (typeof module !== "undefined") module.exports = api;
  root.LockInLib = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
