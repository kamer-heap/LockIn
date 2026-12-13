importScripts("lib.js");

const SERVER = "http://127.0.0.1:8000";

chrome.alarms.create("lockin-usage", {periodInMinutes: 0.5});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "lockin-usage") return;
  chrome.idle.queryState(60, async (idleState) => {
    if (idleState === "locked" || idleState === "idle") return;
    chrome.tabs.query({active: true, currentWindow: true}, async (tabs) => {
      const tab = tabs[0];
      if (!tab || !tab.url || !/^https?:\/\/(www\.|m\.)?youtube\.com\//.test(tab.url)) return;
      try {
        const state = await serverRequest("/state");
        const usageState = state.phase === "break"
          ? "break"
          : state.phase === "study"
            ? "session"
            : state.measure_mode
              ? "measure"
              : null;
        if (!usageState) return;
        const videoId = new URL(tab.url).searchParams.get("v");
        await serverRequest("/usage", {
          method: "POST",
          body: JSON.stringify({
            at: Math.floor(Date.now() / 1000),
            video_id: videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null,
            state: usageState
          })
        });
      } catch (_) {}
    });
  });
});

async function getToken() {
  const stored = await chrome.storage.local.get(["lockinToken"]);
  return stored.lockinToken || "";
}

async function serverRequest(path, options = {}) {
  const token = await getToken();
  const response = await fetch(SERVER + path, {
    ...options,
    signal: AbortSignal.timeout(60000),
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
    } else if (message.type === "lockin_report") {
      sendResponse({ok: true, result: await serverRequest("/report")});
    } else if (message.type === "lockin_review") {
      sendResponse({ok: true, result: await serverRequest("/review")});
    } else if (message.type === "lockin_override") {
      sendResponse({ok: true, result: await serverRequest("/review/override", {
        method: "POST",
        body: JSON.stringify({kind: message.kind, key: message.key})
      })});
    } else {
      sendResponse({ok: false, error: "Unknown request"});
    }
  })().catch((error) => sendResponse({ok: false, error: error.message}));
  return true;
});
