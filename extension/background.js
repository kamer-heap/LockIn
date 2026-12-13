importScripts("lib.js");

const SERVER = "http://127.0.0.1:8000";

async function getToken() {
  const stored = await chrome.storage.local.get(["lockinToken"]);
  return stored.lockinToken || "";
}

async function serverRequest(path, options = {}) {
  const token = await getToken();
  const response = await fetch(SERVER + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-LockIn-Token": token,
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    let detail = "LockIn server request failed";
    try {
      const body = await response.json();
      detail = body.detail || detail;
    } catch (_) {}
    throw new Error(detail);
  }
  return response.json();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (message.type === "lockin_state") {
      try {
        sendResponse({ok: true, state: await serverRequest("/state")});
      } catch (error) {
        sendResponse({ok: false, error: "Start the LockIn server"});
      }
    } else if (message.type === "lockin_settings_get") {
      sendResponse({ok: true, settings: await serverRequest("/settings")});
    } else if (message.type === "lockin_settings_put") {
      sendResponse({ok: true, result: await serverRequest("/settings", {
        method: "PUT",
        body: JSON.stringify(message.settings)
      })});
    } else if (message.type === "lockin_start") {
      sendResponse({ok: true, result: await serverRequest("/session/start", {
        method: "POST",
        body: JSON.stringify(message.session)
      })});
    } else if (message.type === "lockin_end") {
      sendResponse({ok: true, result: await serverRequest("/session/end", {
        method: "POST",
        body: JSON.stringify({reason: message.reason})
      })});
    } else if (message.type === "lockin_check_video") {
      sendResponse({ok: true, result: await serverRequest("/check/video", {
        method: "POST",
        body: JSON.stringify({
          video_id: message.video_id,
          is_short: !!message.is_short,
          description: message.description || null
        })
      })});
    } else if (message.type === "lockin_check_search") {
      sendResponse({ok: true, result: await serverRequest("/check/search", {
        method: "POST",
        body: JSON.stringify({query: message.query})
      })});
    } else if (message.type === "lockin_check_batch") {
      sendResponse({ok: true, result: await serverRequest("/check/batch", {
        method: "POST",
        body: JSON.stringify({items: message.items.slice(0, 20)})
      })});
    } else {
      sendResponse({ok: false, error: "Unknown request"});
    }
  })().catch((error) => sendResponse({ok: false, error: error.message}));
  return true;
});
