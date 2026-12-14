(() => {
  const root = document.documentElement;
  let lastUrl = "";
  let state = null;
  let generation = 0;
  let locked = true;
  let cover = null;
  let searchHome = null;
  let notice = null;
  let breakBanner = null;
  let observer = null;
  let scanTimer = null;
  const priorMuted = new WeakMap();
  const stoppedByUs = new Set();

  // Hide feeds from the first moment; removed again if no study session is running.
  root.classList.add("lockin-study");

  // Always mount on <html>: <body> may not exist yet at document_start.
  function mount(element) {
    root.appendChild(element);
    return element;
  }

  function send(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) return resolve(null);
          resolve(response || null);
        });
      } catch (_) {
        resolve(null); // extension was reloaded; the page needs a refresh
      }
    });
  }

  function isStudy() {
    return !!(state && state.session && state.phase === "study");
  }

  // ---- video lock ----
  function lockOne(video) {
    if (!priorMuted.has(video)) priorMuted.set(video, video.muted);
    if (!video.paused) stoppedByUs.add(video);
    video.muted = true;
    video.pause();
  }

  function lockVideos() {
    locked = true;
    document.querySelectorAll("video").forEach(lockOne);
  }

  function unlockVideos(playWatchVideo) {
    locked = false;
    document.querySelectorAll("video").forEach((video) => {
      if (priorMuted.has(video)) {
        video.muted = priorMuted.get(video);
        priorMuted.delete(video);
      }
      const isMain = video.closest("#movie_player");
      if (stoppedByUs.has(video) || (playWatchVideo && isMain)) {
        const playing = video.play();
        if (playing && playing.catch) playing.catch(() => {}); // user can press play
      }
    });
    stoppedByUs.clear();
  }

  document.addEventListener("play", (event) => {
    if (locked && event.target instanceof HTMLMediaElement) lockOne(event.target);
  }, true);

  // ---- screens ----
  function clearCover() {
    if (cover) cover.remove();
    cover = null;
  }

  function clearSearchHome() {
    if (searchHome) searchHome.remove();
    searchHome = null;
    homeChip = null;
  }

  function goHome() {
    location.assign(LockInLib.searchHomeUrl(location.origin));
  }

  function goSearch(query) {
    location.assign(location.origin + "/results?search_query=" + encodeURIComponent(query));
  }

  function showCover(title, detail, buttons, suggestion) {
    clearCover();
    clearSearchHome();
    cover = document.createElement("div");
    cover.id = "lockin-cover";
    const panel = document.createElement("div");
    panel.className = "lockin-panel";
    panel.insertAdjacentHTML("beforeend", LOGO); // static markup
    const heading = document.createElement("h1");
    heading.textContent = title;
    const reason = document.createElement("p");
    reason.textContent = detail;
    panel.append(heading, reason);
    if (suggestion) {
      const label = document.createElement("p");
      label.className = "lockin-try";
      label.textContent = "Try a focused search:";
      const pill = document.createElement("div");
      pill.className = "lockin-suggestion";
      pill.textContent = suggestion;
      panel.append(label, pill);
    }
    for (const [label, action] of buttons || []) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (panel.querySelector("button")) button.className = "ghost";
      button.addEventListener("click", action);
      panel.appendChild(button);
    }
    cover.appendChild(panel);
    mount(cover);
  }

  function block(detail) {
    lockVideos();
    showCover("Not for study time", detail, [["Back to search", goHome]]);
  }

  const LOGO = '<svg viewBox="0 0 64 58" aria-hidden="true"><rect x="2" y="16" width="60" height="40" rx="12" fill="#FF0000"/><path d="M26 27l16 9-16 9z" fill="#fff"/><path d="M10 12l22-9 22 9-22 9z" fill="#fff"/><path d="M18 17v7c0 3 6 5 14 5s14-2 14-5v-7l-14 6z" fill="#dfe6f0"/></svg>';
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>';
  const LOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>';
  const CHIPS = ["Data structures", "Calculus", "Python tutorial", "Past paper solved", "Computer Networks"];
  let homeChip = null;

  function updateHomeChip() {
    if (!homeChip || !state || !state.session) return;
    if (!homeChip.firstChild) {
      homeChip.append(el("span", "lockin-ring"), el("strong"), el("span"));
    }
    const [ring, time, info] = homeChip.children;
    const left = Math.max(0, Math.ceil(state.end_at - Date.now() / 1000));
    const total = Math.max(1, state.end_at - state.session.start_at);
    const h = Math.floor(left / 3600);
    const m = Math.floor(left / 60) % 60;
    const s = String(left % 60).padStart(2, "0");
    const end = new Date(state.end_at * 1000)
      .toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
    ring.style.setProperty("--p", Math.min(100, (left / total) * 100) + "%");
    time.textContent = h ? h + ":" + String(m).padStart(2, "0") + ":" + s : m + ":" + s;
    info.textContent = "left \u00B7 ends " + end;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function brand() {
    const node = el("div", "lockin-brand");
    node.insertAdjacentHTML("beforeend", LOGO); // static markup, no page text
    node.appendChild(el("span", "", "YouTube Study"));
    return node;
  }

  function showSearchHome() {
    clearCover();
    if (searchHome) return;
    searchHome = el("main");
    searchHome.id = "lockin-home-screen";

    const top = el("header", "lockin-top");
    homeChip = el("div", "lockin-chip-time");
    top.append(brand(), homeChip);

    const hero = el("div", "lockin-hero");
    const center = brand();
    center.classList.add("center");

    const form = el("form", "lockin-search");
    form.insertAdjacentHTML("beforeend", SEARCH_ICON);
    const input = el("input");
    input.type = "search";
    input.placeholder = "Search for something to study";
    input.setAttribute("aria-label", "Search YouTube");
    input.autocomplete = "off";
    const button = el("button", "", "Search");
    button.type = "submit";
    form.append(input, button);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (input.value.trim()) goSearch(input.value.trim());
    });

    const chips = el("div", "lockin-chips");
    for (const label of CHIPS) {
      const chip = el("button", "lockin-quick", label);
      chip.type = "button";
      chip.addEventListener("click", () => goSearch(label));
      chips.appendChild(chip);
    }
    const note = el("p", "lockin-note");
    note.insertAdjacentHTML("beforeend", LOCK_ICON);
    note.appendChild(document.createTextNode(" Distractions are hidden. Only study results will show."));

    hero.append(center, el("p", "lockin-tagline", "Focus - Learn - Grow"), form, chips, note);
    searchHome.append(top, hero);
    mount(searchHome);
    updateHomeChip();
    input.focus();
  }

  function setNotice(text) {
    if (!text) {
      if (notice) notice.remove();
      notice = null;
      return;
    }
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "lockin-notice";
      mount(notice);
    }
    // Only touch the page when the text changes, so the observer is not woken.
    if (notice.textContent !== text) notice.textContent = text;
  }

  function updateBreakBanner() {
    if (!state || !state.session || state.phase !== "break") {
      if (breakBanner) breakBanner.remove();
      breakBanner = null;
      return;
    }
    if (!breakBanner) {
      breakBanner = document.createElement("div");
      breakBanner.id = "lockin-break";
      mount(breakBanner);
    }
    const left = Math.max(0, Math.ceil(state.phase_end - Date.now() / 1000));
    const text = "Break - " + left + " seconds";
    if (breakBanner.textContent !== text) breakBanner.textContent = text;
  }

  // ---- search results ----
  function stopResults() {
    if (observer) observer.disconnect();
    observer = null;
    clearTimeout(scanTimer);
    scanTimer = null;
    setNotice("");
    document.querySelectorAll("[data-lockin]").forEach((item) => item.removeAttribute("data-lockin"));
  }

  function readCard(element) {
    const link = element.querySelector('a[href*="/watch?v="], a[href*="/shorts/"]');
    if (!link) return null;
    const parsed = LockInLib.videoFromHref(link.getAttribute("href"), location.origin);
    if (!parsed) return null;
    const title = element.querySelector("#video-title, h3");
    const text = title ? title.textContent.trim().slice(0, 200) : "";
    if (!text) return null; // not loaded yet
    const channel = element.querySelector(LockInSelectors.resultChannel);
    return {
      element,
      video_id: parsed.id,
      title: text,
      channel: channel ? channel.textContent.trim().replace(/\s+/g, " ").slice(0, 100) : "",
      is_short: parsed.isShort
    };
  }

  function startResults(current) {
    const verdicts = new Map();
    let busy = false;
    let problem = "";
    const startedAt = Date.now();

    async function scan() {
      scanTimer = null;
      if (current !== generation) return;
      const cards = Array.from(document.querySelectorAll(LockInSelectors.resultItems))
        .map(readCard)
        .filter(Boolean);
      const fresh = new Map();
      for (const card of cards) {
        if (!verdicts.has(card.video_id) && verdicts.size + fresh.size < 20) {
          fresh.set(card.video_id, card);
        }
      }
      if (fresh.size && !busy) {
        busy = true;
        setNotice("Checking results...");
        const items = Array.from(fresh.values()).map(({element, ...item}) => item);
        const response = await send({type: "lockin_check_batch", items});
        busy = false;
        if (current !== generation) return;
        const answers = response && response.ok ? response.result.items : null;
        problem = answers ? "" : "Could not check results: " +
          ((response && response.error) || "refresh the page");
        // Failed items stay hidden and are not retried, which prevents request loops.
        for (const item of items) verdicts.set(item.video_id, false);
        for (const answer of answers || []) verdicts.set(answer.video_id, !!answer.allow);
        schedule();
      }
      let shown = 0;
      for (const card of cards) {
        if (verdicts.get(card.video_id) === true) {
          if (card.element.getAttribute("data-lockin") !== "ok") {
            card.element.setAttribute("data-lockin", "ok");
          }
          shown++;
        } else if (card.element.hasAttribute("data-lockin")) {
          card.element.removeAttribute("data-lockin");
        }
      }
      if (busy) return;
      if (problem) setNotice(problem);
      else if (shown) setNotice("");
      else if (verdicts.size || Date.now() - startedAt > 8000) {
        setNotice("No study results. Try another search.");
      }
    }

    function schedule() {
      if (!scanTimer && current === generation) scanTimer = setTimeout(scan, 600);
    }

    observer = new MutationObserver(schedule);
    observer.observe(root, {childList: true, subtree: true});
    setNotice("Checking results...");
    schedule();
    setTimeout(schedule, 9000);
  }

  // ---- routing ----
  async function routePage() {
    const current = ++generation;
    const url = location.href;
    const route = LockInLib.routeYoutubeUrl(url);
    stopResults();
    if (!state || isStudy()) {
      lockVideos();
      if (route !== "home") showCover("LockIn", "Checking...");
    }

    const response = await send({type: "lockin_state"});
    if (current !== generation) return;
    if (!response || !response.ok) {
      state = null;
      root.classList.add("lockin-study");
      lockVideos();
      showCover("LockIn", "Start the LockIn server, then refresh this page.");
      return;
    }
    state = response.state;
    updateBreakBanner();

    if (!isStudy()) {
      root.classList.remove("lockin-study");
      clearCover();
      clearSearchHome();
      unlockVideos(false);
      return;
    }
    root.classList.add("lockin-study");
    lockVideos();

    if (route === "home") {
      showSearchHome();
      return;
    }
    if (route === "results") {
      clearSearchHome();
      const query = new URL(url).searchParams.get("search_query");
      const reply = await send({type: "lockin_check_search", query});
      if (current !== generation) return;
      if (!reply || !reply.ok) {
        block("Could not check this search: " + ((reply && reply.error) || "refresh the page"));
        return;
      }
      const answer = reply.result;
      if (!answer.allow) {
        const suggestion = answer.suggestion || "study lecture";
        showCover("Not for study time", (answer.message || ""), [
          ["Try suggested search", () => goSearch(suggestion)],
          ["Back to search", goHome]
        ], suggestion);
        return;
      }
      clearCover();
      startResults(current);
      return;
    }
    if (route === "watch" || route === "live" || route === "shorts") {
      const videoId = LockInLib.videoIdFromUrl(url);
      if (!videoId) {
        block("This video could not be checked.");
        return;
      }
      const reply = await send({
        type: "lockin_check_video",
        video_id: videoId,
        is_short: route === "shorts"
      });
      if (current !== generation) return;
      if (!reply || !reply.ok) {
        block("Could not check this video: " + ((reply && reply.error) || "refresh the page"));
        return;
      }
      if (!reply.result.allow) {
        block(reply.result.message || "This video is not for study.");
        return;
      }
      if (route === "shorts") {
        location.replace(location.origin + "/watch?v=" + videoId);
        return;
      }
      clearCover();
      unlockVideos(true);
      return;
    }
    block("This YouTube page is blocked during study time.");
  }

  function checkUrl() {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    routePage();
  }

  // Picks up a session start, a break or the end without a page reload.
  async function watchState() {
    const response = await send({type: "lockin_state"});
    if (!response || !response.ok) return;
    const next = response.state;
    const key = (s) => s && s.session ? s.session.id + ":" + s.phase : "none";
    const changed = key(next) !== key(state);
    state = next;
    updateBreakBanner();
    if (changed) routePage();
  }

  function typing(event) {
    const target = event.composedPath()[0];
    return !!(target && (target.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)));
  }

  document.addEventListener("keydown", (event) => {
    if (!isStudy() || typing(event)) return;
    const key = event.key.toLowerCase();
    if (key === "i" || (event.shiftKey && (key === "n" || key === "p"))) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  document.addEventListener("yt-navigate-finish", checkUrl);
  setInterval(checkUrl, 300);
  setInterval(watchState, 5000);
  setInterval(() => { updateBreakBanner(); updateHomeChip(); }, 1000);
  checkUrl();
})();