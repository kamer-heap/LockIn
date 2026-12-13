(() => {
  let lastUrl = "";
  let state = null;
  let cover = null;
  let breakBanner = null;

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
      location.href = "https://www.youtube.com/results?search_query=";
    });
    panel.append(heading, reason, button);
    cover.appendChild(panel);
    (document.documentElement || document.body).appendChild(cover);
  }

  function clearCover() {
    if (cover) cover.remove();
    cover = null;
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

  function pauseAndMute() {
    document.querySelectorAll("video").forEach((video) => {
      video.muted = true;
      try { video.pause(); } catch (_) {}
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
    pauseAndMute();
    const current = await refreshState();
    if (!current) {
      makeCover("Not for study time", "Start the LockIn server");
      pauseAndMute();
      return;
    }
    state = current;
    const session = state.session;
    const route = LockInLib.routeYoutubeUrl(location.href);
    const active = session && state.phase !== "ended";

    if (!active) {
      clearCover();
      return;
    }
    if (state.phase === "break") {
      clearCover();
      updateBreakBanner();
      return;
    }
    updateBreakBanner();

    if (route === "blocked") {
      makeCover("Not for study time", "This YouTube page is blocked during study time.");
      pauseAndMute();
      return;
    }
    if (route === "shorts") {
      makeCover("Not for study time", "Shorts are blocked until approved searches are available.");
      pauseAndMute();
      return;
    }
    if (route === "results") {
      const query = new URL(location.href).searchParams.get("search_query") || "";
      if (!query) {
        makeCover("Not for study time", "Enter a study search.");
        pauseAndMute();
        return;
      }
      const searchAnswer = await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          type: "lockin_check_search",
          query
        }, (response) => resolve(response && response.ok ? response.result : null));
      });
      if (!searchAnswer || !searchAnswer.allow) {
        makeSearchBlock(searchAnswer && searchAnswer.suggestion
          ? searchAnswer.suggestion
          : "study lecture");
        pauseAndMute();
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
      if (!videoAnswer || !videoAnswer.allow) {
        makeCover("Not for study time", videoAnswer && videoAnswer.message
          ? videoAnswer.message
          : "Could not check");
        pauseAndMute();
        return;
      }
    }
    clearCover();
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
  setInterval(pauseAndMute, 500);
  routePage();
})();
