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

  chrome.storage.local.get(["lockinToken"], (stored) => {
    byId("token").value = stored.lockinToken || "";
  });

  send({type:"lockin_settings_get"}).then((response) => {
    if (!response || !response.ok) return;
    byId("courses").value = (response.settings.courses || []).join("\n");
    byId("exams").value = (response.settings.exams || []).map((exam) =>
      exam.subject + "|" + exam.date
    ).join("\n");
    byId("consent").checked = !!response.settings.consent;
    byId("measure").checked = !!response.settings.measure_mode;
  });

  byId("save").addEventListener("click", async () => {
    if (!byId("consent").checked) {
      show("You must agree before starting a session.");
      return;
    }
    const token = byId("token").value.trim();
    await chrome.storage.local.set({lockinToken: token});
    const courses = byId("courses").value.split("\n").map((v) => v.trim()).filter(Boolean);
    const exams = byId("exams").value.split("\n").map((line) => {
      const parts = line.split("|");
      return parts.length === 2 ? {subject: parts[0].trim(), date: parts[1].trim()} : null;
    }).filter((exam) => exam && exam.subject && exam.date);
    const response = await send({type:"lockin_settings_put", settings:{
      courses,
      exams,
      measure_mode: byId("measure").checked,
      consent: true
    }});
    show(response && response.ok ? "Saved" : "Could not save: " + ((response && response.error) || "no reply from the extension"));
  });

  byId("test").addEventListener("click", async () => {
    const response = await send({type:"lockin_state"});
    show(response && response.ok ? "Server is reachable" : "Start the LockIn server");
  });
})();
