(() => {
  const byId = (id) => document.getElementById(id);

  function send(message) {
    return new Promise((resolve) => chrome.runtime.sendMessage(message, resolve));
  }

  chrome.storage.local.get(["lockinToken"], (stored) => {
    byId("token").value = stored.lockinToken || "";
  });

  send({type:"lockin_settings_get"}).then((response) => {
    if (!response || !response.ok) return;
    byId("courses").value = (response.settings.courses || []).join("\n");
    byId("consent").checked = !!response.settings.consent;
  });

  byId("save").addEventListener("click", async () => {
    if (!byId("consent").checked) {
      byId("message").textContent = "You must agree before starting a session.";
      return;
    }
    const token = byId("token").value.trim();
    await chrome.storage.local.set({lockinToken: token});
    const courses = byId("courses").value.split("\n").map((v) => v.trim()).filter(Boolean);
    const response = await send({type:"lockin_settings_put", settings:{
      courses,
      exams: [],
      measure_mode: false,
      consent: true
    }});
    byId("message").textContent = response && response.ok ? "Saved" : "Could not save";
  });

  byId("test").addEventListener("click", async () => {
    const response = await send({type:"lockin_state"});
    byId("message").textContent = response && response.ok ? "Server is reachable" : "Start the LockIn server";
  });
})();
