(() => {
  const byId = (id) => document.getElementById(id);
  function show(text) {
    const node = byId("message");
    node.textContent = text;
    node.dataset.state = /^(Saved|Server is reachable|Session started)$/.test(text) ? "ok" : (text ? "bad" : "");
  }

  function send(message) {
    return new Promise((resolve) => chrome.runtime.sendMessage(message, resolve));
  }

  async function refresh() {
    const response = await send({type: "lockin_state"});
    if (!response || !response.ok) {
      show("Start the LockIn server");
      return;
    }
    const state = response.state;
    byId("measure-label").textContent = state.measure_mode ? "on" : "off";
    const session = state.session;
    const active = session && state.phase !== "ended";
    byId("start-view").hidden = !!active;
    byId("running-view").hidden = !active;
    if (active) {
      byId("running-title").textContent = state.mode === "exam" ? "LockIn - EXAM MODE (locked)" : "LockIn";
      byId("running-goal").textContent = "Goal: " + session.goal;
      const left = Math.max(0, Math.ceil((state.end_at - Date.now() / 1000) / 60));
      if (state.phase === "break") {
        const breakLeft = Math.max(0, Math.ceil((state.phase_end - Date.now() / 1000)));
        byId("running-time").textContent = "Break: " + breakLeft + " seconds";
      } else {
        byId("running-time").textContent = "Ends in " + left + " minutes";
      }
      byId("running-level").textContent = "Level: " + (state.level === 1 ? "Normal" : state.level === 2 ? "Strict" : "Very strict");
      if (state.nearest_exam) {
        const days = state.nearest_exam.days;
        byId("running-exam").textContent =
          state.nearest_exam.subject + " " +
          (days === 0 ? "today" : days === 1 ? "tomorrow" : "in " + days + " days");
      } else {
        byId("running-exam").textContent = "";
      }
      byId("end-button").hidden = state.mode === "exam";
    }
  }

  byId("start-button").addEventListener("click", () => {
    const goal = byId("goal").value.trim();
    const minutes = Number(byId("minutes").value);
    const mode = document.querySelector("input[name=mode]:checked").value;
    const study = Number(byId("study-min").value);
    const breaks = Number(byId("break-min").value);
    if (!goal || minutes < 15 || minutes > 240) {
      show("Enter a goal and 15 to 240 minutes.");
      return;
    }
    const endAt = new Date(Date.now() + minutes * 60000);
    byId("confirm-text").textContent =
      mode + " mode, ends " + endAt.toLocaleTimeString() +
      ", breaks " + (breaks ? study + " study / " + breaks + " break" : "none");
    byId("end-confirm").hidden = false;
  });

  byId("confirm-start").addEventListener("click", async () => {
    const mode = document.querySelector("input[name=mode]:checked").value;
    const response = await send({
      type: "lockin_start",
      session: {
        goal: byId("goal").value.trim(),
        minutes: Number(byId("minutes").value),
        mode,
        study_min: Number(byId("study-min").value),
        break_min: Number(byId("break-min").value)
      }
    });
    show(response && response.ok ? "Session started" : (response && response.error || "Could not start"));
    byId("end-confirm").hidden = true;
    await refresh();
  });

  // End session: 30 second countdown, then pick a reason (same rule as before).
  byId("end-button").addEventListener("click", () => {
    byId("running-view").hidden = true;
    byId("end-flow").hidden = false;
    let left = 30;
    byId("count").textContent = left;
    const timer = setInterval(() => {
      left -= 1;
      byId("count").textContent = left;
      if (left <= 0) {
        clearInterval(timer);
        byId("end-reason").disabled = false;
        byId("confirm-end").disabled = false;
        byId("end-reason").focus();
      }
    }, 1000);
  });

  byId("confirm-end").addEventListener("click", async () => {
    byId("confirm-end").disabled = true;
    await send({type: "lockin_end", reason: byId("end-reason").value});
    byId("end-flow").hidden = true;
    byId("end-reason").disabled = true;
    await refresh();
  });

  byId("setup-button").addEventListener("click", () => chrome.tabs.create({url: chrome.runtime.getURL("setup.html")}));
  byId("report-button").addEventListener("click", () => chrome.tabs.create({url: chrome.runtime.getURL("report.html")}));
  refresh();
})();
