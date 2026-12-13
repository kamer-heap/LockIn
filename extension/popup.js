(() => {
  const byId = (id) => document.getElementById(id);
  const END_WAIT = 150; // seconds to wait before an early end (2.5 minutes)
  let devMode = false;
  let endTimer = null;

  function show(text) {
    const node = byId("message");
    node.textContent = text;
    node.dataset.state = /^(Saved|Server is reachable|Session started)$/.test(text) ? "ok" : (text ? "bad" : "");
  }

  function send(message) {
    return new Promise((resolve) => chrome.runtime.sendMessage(message, resolve));
  }

  function clock(seconds) {
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }

  // The wait is saved by start time, so closing the popup does not reset it.
  function startEndFlow(startedAt) {
    byId("running-view").hidden = true;
    byId("end-flow").hidden = false;
    clearInterval(endTimer);
    const tick = () => {
      const left = Math.max(0, END_WAIT - Math.floor((Date.now() - startedAt) / 1000));
      byId("count").textContent = clock(left);
      const ready = left === 0;
      byId("end-reason").disabled = !ready;
      byId("confirm-end").disabled = !ready;
      if (ready) clearInterval(endTimer);
    };
    tick();
    endTimer = setInterval(tick, 1000);
  }

  async function refresh() {
    const response = await send({type: "lockin_state"});
    if (!response || !response.ok) {
      show("Start the LockIn server");
      return;
    }
    const state = response.state;
    devMode = !!state.dev_mode;
    byId("minutes").min = devMode ? 1 : 15;
    byId("measure-label").textContent = state.measure_mode ? "on (recording only)" : "off";
    const session = state.session;
    const active = session && state.phase !== "ended";
    byId("start-view").hidden = !!active;
    byId("running-view").hidden = !active;
    if (!active) {
      await chrome.storage.local.remove("lockinEndAt");
      return;
    }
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
    const saved = await chrome.storage.local.get("lockinEndAt");
    if (saved.lockinEndAt && state.mode !== "exam") startEndFlow(saved.lockinEndAt);
  }

  byId("start-button").addEventListener("click", () => {
    const goal = byId("goal").value.trim();
    const minutes = Number(byId("minutes").value);
    const mode = document.querySelector("input[name=mode]:checked").value;
    const study = Number(byId("study-min").value);
    const breaks = Number(byId("break-min").value);
    const least = devMode ? 1 : 15;
    if (!goal) {
      show("Enter a study goal.");
      return;
    }
    if (!(minutes >= least && minutes <= 240)) {
      show("Session length must be " + least + " to 240 minutes (you entered " + minutes + ").");
      return;
    }
    if (breaks > 0 && study <= 0) {
      show("Enter a study block, or set the break block to 0.");
      return;
    }
    if (breaks > 0 && study + breaks > minutes) {
      show("Study block (" + study + ") + break block (" + breaks + ") = " + (study + breaks) +
        " min, but the session is only " + minutes + " min.");
      return;
    }
    show("");
    const endAt = new Date(Date.now() + minutes * 60000);
    const endText = endAt.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"});
    const plan = breaks
      ? "Study " + study + " min, then break " + breaks + " min, repeating."
      : "No breaks.";
    byId("confirm-text").textContent =
      (mode === "exam" ? "Exam mode (locked until the end). " : "Daily mode. ") +
      "Ends at " + endText + ". " + plan;
    byId("end-confirm").hidden = false;
    byId("start-button").hidden = true; // only one start button at a time
  });

  byId("confirm-back").addEventListener("click", () => {
    byId("end-confirm").hidden = true;
    byId("start-button").hidden = false;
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
    byId("start-button").hidden = false;
    await refresh();
  });

  // End session: wait 2.5 minutes, then pick a reason.
  byId("end-button").addEventListener("click", async () => {
    const startedAt = Date.now();
    await chrome.storage.local.set({lockinEndAt: startedAt});
    startEndFlow(startedAt);
  });

  byId("confirm-end").addEventListener("click", async () => {
    byId("confirm-end").disabled = true;
    await send({type: "lockin_end", reason: byId("end-reason").value});
    await chrome.storage.local.remove("lockinEndAt");
    byId("end-flow").hidden = true;
    await refresh();
  });

  byId("setup-button").addEventListener("click", () => chrome.tabs.create({url: chrome.runtime.getURL("setup.html")}));
  byId("report-button").addEventListener("click", () => chrome.tabs.create({url: chrome.runtime.getURL("report.html")}));
  refresh();
})();