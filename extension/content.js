(() => {
  let lastUrl = "";
  let state = null;
  let cover = null;
  let breakBanner = null;
  let searchHome = null;
  let videoAllowed = false;
  let routeGeneration = 0;
  const priorMutedState = new WeakMap();

  function updateBreakBanner() {
    if (!state || state.phase !== "break") {
      if (breakBanner) breakBanner.remove();
      breakBanner = null;
      return;
    }
    if (!breakBanner) {
      breakBanner = document.createElement("div");
      breakBanner.id = "lockin-break";
      (document.documentElement || document.body).appendChild(breakBanner);
    }
    const left = Math.max(0, Math.ceil((state.phase_end - Date.now() / 1000)));
    breakBanner.textContent = "Break - " + left + " seconds";
  }

  function makeCover(title, detail) {
    if (cover) cover.remove();
    cover = document.createElement("div");
    cover.id = "lockin-cover";
    const panel = document.createElement("div");
    panel.className = "lockin-panel";
    const heading = document.createElement("h1");
    heading.textContent = title;
    const reason = document.createElement("p");
    reason.textContent = detail;
    const button = document.createElement("button");
    button.textContent = "Back to search";
    button.type = "button";
    button.addEventListener("click", () => {
      location.href = LockInLib.searchHomeUrl(location.origin);
    });
    panel.append(heading, reason, button);
    cover.appendChild(panel);
    (document.documentElement || document.body).appendChild(cover);
  }

  function clearCover() {
    if (cover) cover.remove();
    cover = null;
  }

  function clearSearchHome() {
    if (searchHome) searchHome.remove();
    searchHome = null;
  }

  function showSearchHome() {
    clearCover();
    if (searchHome) return;
    searchHome = document.createElement("main");
    searchHome.id = "lockin-home-screen";
    const form = document.createElement("form");
    const input = document.createElement("input");
    input.type = "search";
    input.name = "search_query";
    input.placeholder = "Search YouTube";
    input.setAttribute("aria-label", "Search YouTube");
    input.required = true;
    const button = document.createElement("button");
    button.type = "submit";
    button.textContent = "Search";
    form.append(input, button);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const query = input.value.trim();
      if (!query) return;
      location.href = "https://www.youtube.com/results?search_query=" + encodeURIComponent(query);
    });
    searchHome.appendChild(form);
    (document.documentElement || document.body).appendChild(searchHome);
    input.focus();
  }

  let resultObserver = null;

  function showNoResults() {
    const message = document.createElement("p");
    message.id = "lockin-no-results";
    message.textContent = "No study results. Try another search.";
    (document.querySelector("ytd-search") || document.body).prepend(message);
  }

  async function filterResultItems() {
    const items = LockInLib.limitItems(
      document.querySelectorAll(LockInSelectors.resultItems),
      20
    );
    const payload = [];
    for (const item of items) {
      item.removeAttribute("data-lockin");
      const link = item.querySelector("a[href]");
      if (!link) continue;
      const url = new URL(link.href, location.origin);
      const videoId = url.searchParams.get("v");
      if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) continue;
      const title = item.querySelector("#video-title");
      const channel = item.querySelector("ytd-channel-name");
      payload.push({
        video_id: videoId,
        title: title ? title.textContent.trim().slice(0, 200) : "YouTube video",
        channel: channel ? channel.textContent.trim().slice(0, 100) : "",
        is_short: url.pathname.startsWith("/shorts/")
      });
    }
    if (!payload.length) {
      showNoResults();
      return;
    }
    const answer = await new Promise((resolve) => {
      chrome.runtime.sendMessage({
        type: "lockin_check_batch",
        items: payload
      }, (response) => resolve(response && response.ok ? response.result : null));
    });
    let allowed = 0;
    if (answer && answer.items) {
      for (const verdict of answer.items) {
        const item = Array.from(items).find((candidate) => {
          const link = candidate.querySelector("a[href]");
          return link && new URL(link.href, location.origin).searchParams.get("v") === verdict.video_id;
        });
        if (verdict.allow && item) {
          item.setAttribute("data-lockin", "ok");
          allowed++;
        }
      }
    }
    const oldMessage = document.getElementById("lockin-no-results");
    if (oldMessage) oldMessage.remove();
    if (allowed === 0) showNoResults();
  }

  function observeResults() {
    if (resultObserver) resultObserver.disconnect();
    resultObserver = new MutationObserver(() => filterResultItems());
    resultObserver.observe(document.documentElement, {childList: true, subtree: true});
  }

  function makeSearchBlock(suggestion) {
    makeCover("Not for study time", "Try: " + suggestion);
    if (cover) {
      const button = cover.querySelector("button");
      if (button) {
        button.textContent = "Try suggested search";
        button.onclick = () => {
          location.href =
            "https://www.youtube.com/results?search_query=" +
            encodeURIComponent(suggestion);
        };
      }
    }
  }

  function enforceVideoLock() {
    document.querySelectorAll("video").forEach((video) => {
      if (!priorMutedState.has(video)) priorMutedState.set(video, video.muted);
      video.muted = true;
      try { video.pause(); } catch (_) {}
    });
  }

  function releaseVideoLock(resumePlayback) {
    document.querySelectorAll("video").forEach((video) => {
      if (priorMutedState.has(video)) {
        video.muted = priorMutedState.get(video);
        priorMutedState.delete(video);
      }
      if (resumePlayback) {
        const playback = video.play();
        if (playback && typeof playback.catch === "function") playback.catch(() => {});
      }
    });
  }

  async function refreshState() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({type: "lockin_state"}, (response) => {
        resolve(response && response.ok ? response.state : null);
      });
    });
  }

  async function routePage() {
    const generation = ++routeGeneration;
    const pageUrl = location.href;
    videoAllowed = false;
    enforceVideoLock();
    const current = await refreshState();
    if (generation !== routeGeneration || pageUrl !== location.href) return;
    if (!current) {
      clearSearchHome();
      makeCover("Not for study time", "Start the LockIn server");
      enforceVideoLock();
      return;
    }
    state = current;
    const session = state.session;
    const route = LockInLib.routeYoutubeUrl(location.href);
    const active = session && state.phase !== "ended";

    if (!active) {
      clearCover();
      clearSearchHome();
      videoAllowed = true;
      releaseVideoLock(true);
      return;
    }
    if (state.phase === "break") {
      clearCover();
      clearSearchHome();
      updateBreakBanner();
      videoAllowed = true;
      releaseVideoLock(true);
      return;
    }
    updateBreakBanner();

    if (route === "home") {
      showSearchHome();
      videoAllowed = true;
      releaseVideoLock(false);
      return;
    }
    clearSearchHome();

    if (route === "blocked") {
      makeCover("Not for study time", "This YouTube page is blocked during study time.");
      enforceVideoLock();
      return;
    }
    if (route === "shorts") {
      makeCover("Not for study time", "Shorts are blocked until approved searches are available.");
      enforceVideoLock();
      return;
    }
    if (route === "results") {
      const query = new URL(location.href).searchParams.get("search_query") || "";
      if (!query) {
        makeCover("Not for study time", "Enter a study search.");
        enforceVideoLock();
        return;
      }
      const searchAnswer = await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          type: "lockin_check_search",
          query
        }, (response) => resolve(response && response.ok ? response.result : null));
      });
      if (generation !== routeGeneration || pageUrl !== location.href) return;
      if (!searchAnswer || !searchAnswer.allow) {
        makeSearchBlock(searchAnswer && searchAnswer.suggestion
          ? searchAnswer.suggestion
          : "study lecture");
        enforceVideoLock();
        return;
      }
      document.documentElement.classList.add("lockin-study");
      filterResultItems();
      observeResults();
    }
    if (route === "watch" || route === "live") {
      const videoId = route === "watch"
        ? new URL(location.href).searchParams.get("v")
        : null;
      if (!videoId) {
        makeCover("Not for study time", "This video could not be checked.");
        pauseAndMute();
        return;
      }
      const videoAnswer = await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          type: "lockin_check_video",
          video_id: videoId,
          is_short: false
        }, (response) => resolve(response && response.ok ? response.result : null));
      });
      if (generation !== routeGeneration || pageUrl !== location.href) return;
      if (!videoAnswer || !videoAnswer.allow) {
        makeCover("Not for study time", videoAnswer && videoAnswer.message
          ? videoAnswer.message
          : "Could not check");
        enforceVideoLock();
        return;
      }
    }
    clearCover();
    videoAllowed = route === "watch";
    if (videoAllowed) {
      releaseVideoLock(true);
    } else {
      enforceVideoLock();
    }
  }

  document.addEventListener("yt-navigate-start", () => routePage());
  document.addEventListener("yt-navigate-finish", () => routePage());
  document.addEventListener("keydown", (event) => {
    if (!state || state.phase !== "study") return;
    if ((event.shiftKey && (event.key.toLowerCase() === "n" || event.key.toLowerCase() === "p")) ||
        event.key.toLowerCase() === "i") {
      event.preventDefault();
      event.stopPropagation();
    }
    if (LockInLib.routeYoutubeUrl(location.href) === "shorts" &&
        ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  document.addEventListener("wheel", (event) => {
    if (state && state.phase === "study" &&
        LockInLib.routeYoutubeUrl(location.href) === "shorts") {
      event.preventDefault();
    }
  }, {passive: false, capture: true});
  document.addEventListener("touchmove", (event) => {
    if (state && state.phase === "study" &&
        LockInLib.routeYoutubeUrl(location.href) === "shorts") {
      event.preventDefault();
    }
  }, {passive: false, capture: true});
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      routePage();
    }
  }, 500);
  setInterval(() => {
    if (LockInLib.shouldEnforceVideoLock(state && state.phase, videoAllowed)) {
      enforceVideoLock();
    }
  }, 500);
  routePage();
})();
