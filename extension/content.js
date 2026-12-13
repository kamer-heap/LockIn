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

  function showCover(title, detail, buttons) {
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
  const DOODLES = '<svg class="lockin-doodle d1" viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="40" cy="40" rx="34" ry="12"/><ellipse cx="40" cy="40" rx="34" ry="12" transform="rotate(60 40 40)"/><ellipse cx="40" cy="40" rx="34" ry="12" transform="rotate(120 40 40)"/><circle cx="40" cy="40" r="4"/></svg>' +
    '<svg class="lockin-doodle d2" viewBox="0 0 90 70" fill="none" stroke="currentColor" stroke-width="2"><path d="M45 12C32 4 14 6 4 12v50c10-6 28-8 41 0 13-8 31-6 41 0V12C76 6 58 4 45 12zM45 12v50"/></svg>';
  const CHIPS = [["\u{1F4BB}", "Data structures"], ["\u{1F9EE}", "Calculus"], ["\u{1F40D}", "Python tutorial"],
    ["\u{1F4C4}", "Past paper solved"], ["\u{1F310}", "Computer Networks"]];
  let homeChip = null;

  function updateHomeChip() {
    if (!homeChip || !state || !state.session) return;
    const end = new Date(state.end_at * 1000)
      .toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
    const left = Math.max(0, Math.ceil((state.end_at - Date.now() / 1000) / 60));
    const text = "Session ends " + end + " \u00B7 " + left + " min left";
    if (homeChip.textContent !== text) homeChip.textContent = text;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function showSearchHome() {
    clearCover();
    if (searchHome) return;
    searchHome = el("main");
    searchHome.id = "lockin-home-screen";
    searchHome.insertAdjacentHTML("beforeend", DOODLES); // static markup, no page text

    const top = el("header", "lockin-top");
    const brand = el("div", "lockin-brand");
    brand.insertAdjacentHTML("beforeend", LOGO);
    const name = el("span", "", "YouTube ");
    name.appendChild(el("b", "", "Study"));
    brand.appendChild(name);
    homeChip = el("div", "lockin-chip-time");
    top.append(brand, homeChip);

    const hero = el("div", "lockin-hero");
    const big = el("div", "lockin-logo-big");
    big.insertAdjacentHTML("beforeend", LOGO);
    const title = el("h1", "", "YouTube ");
    title.appendChild(el("b", "", "Study"));
    hero.append(big, title, el("p", "lockin-tagline", "Focus \u2022 Learn \u2022 Grow"));

    const form = el("form", "lockin-search");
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
    for (const [icon, label] of CHIPS) {
      const chip = el("button", "lockin-quick");
      chip.type = "button";
      chip.append(el("span", "", icon), document.createTextNode(" " + label));
      chip.addEventListener("click", () => goSearch(label));
      chips.appendChild(chip);
    }
    const note = el("p", "lockin-note", "\u{1F512} Distractions are hidden. Only study results will show.");
    hero.append(form, chips, note);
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
        showCover("Not for study time", (answer.message || "") + " Try: " + suggestion, [
          ["Try suggested search", () => goSearch(suggestion)],
          ["Back to search", goHome]
        ]);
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
