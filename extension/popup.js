const API_BASE = "http://localhost:8000";

const modeSelect = document.getElementById("modeSelect");
const modeDesc = document.getElementById("modeDesc");
const listenBtn = document.getElementById("listenBtn");
const listenIcon = document.getElementById("listenIcon");
const listenText = document.getElementById("listenText");
const progressBar = document.getElementById("progressBar");
const player = document.getElementById("player");
const audioPlayer = document.getElementById("audioPlayer");
const statusEl = document.getElementById("status");
const settingsBtn = document.getElementById("settingsBtn");

const MODE_DESCRIPTIONS = {};
let currentAudioUrl = null;

async function loadModes() {
  try {
    const res = await fetch(`${API_BASE}/api/modes`);
    const data = await res.json();
    data.modes.forEach((m) => {
      MODE_DESCRIPTIONS[m.id] = m.description;
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.name;
      modeSelect.appendChild(opt);
    });

    const saved = await chrome.storage.local.get("lastMode");
    if (saved.lastMode && MODE_DESCRIPTIONS[saved.lastMode]) {
      modeSelect.value = saved.lastMode;
    }
    updateModeDesc();
  } catch {
    setStatus("Backend not reachable. Is the server running?", "error");
  }
}

function updateModeDesc() {
  modeDesc.textContent = MODE_DESCRIPTIONS[modeSelect.value] || "";
}

modeSelect.addEventListener("change", () => {
  chrome.storage.local.set({ lastMode: modeSelect.value });
  updateModeDesc();
});

settingsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

function setStatus(msg, type = "") {
  statusEl.textContent = msg;
  statusEl.className = "status" + (type ? " " + type : "");
}

function setLoading(loading) {
  listenBtn.disabled = loading;
  progressBar.classList.toggle("visible", loading);
  if (loading) {
    listenIcon.textContent = "⏳";
    listenText.textContent = "Processing…";
  } else {
    listenIcon.textContent = "▶";
    listenText.textContent = "Listen";
  }
}

function isRestrictedTabUrl(url) {
  if (!url) return true;
  return (
    url.startsWith("chrome://") ||
    url.startsWith("chrome-extension://") ||
    url.startsWith("edge://") ||
    url.startsWith("about:")
  );
}

async function extractSelectedContentFromTab(tabId) {
  const requestExtract = () =>
    chrome.tabs.sendMessage(tabId, { action: "extractSelection" });

  let response;
  try {
    response = await requestExtract();
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["lib/Readability.js", "content.js"],
      });
      response = await requestExtract();
    } catch {
      throw new Error("Could not access this page. Refresh the tab and try again.");
    }
  }

  if (!response?.ok) {
    throw new Error(response?.error || "Could not read the selected text from this page.");
  }

  const data = response.data;
  if (!data || typeof data !== "object") {
    throw new Error("Content extraction returned an invalid response.");
  }

  const content = typeof data.content === "string" ? data.content : "";
  const url = typeof data.url === "string" ? data.url : "";

  if (!content) {
    throw new Error("Select some text on the page first, then click Listen.");
  }

  if (content.length < 10) {
    throw new Error("Please select a little more text before clicking Listen.");
  }

  return { content, url };
}

listenBtn.addEventListener("click", async () => {
  setLoading(true);
  setStatus("Reading selected text…");
  player.classList.remove("visible");

  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab?.id) {
      throw new Error("No active tab found.");
    }

    if (isRestrictedTabUrl(tab.url)) {
      throw new Error("Audiosco cannot read this type of page. Open a regular website and try again.");
    }

    const { content, url } = await extractSelectedContentFromTab(tab.id);

    setStatus("Generating audio script from selection…");

    const settings = await chrome.storage.local.get(["llmProvider", "llmModel", "ttsProvider"]);

    const processRes = await fetch(`${API_BASE}/api/process`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        content: content.slice(0, 12000),
        mode: modeSelect.value,
        llm_provider: settings.llmProvider || "ollama",
        llm_model: settings.llmModel || "gemma4:latest",
      }),
    });

    if (!processRes.ok) {
      const err = await processRes.json();
      throw new Error(err.detail || "Processing failed");
    }

    const { script, word_count } = await processRes.json();
    setStatus(`Synthesizing speech (~${word_count} words)…`);

    const synthRes = await fetch(`${API_BASE}/api/synthesize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: script,
        tts_provider: settings.ttsProvider || "edge-tts",
      }),
    });

    if (!synthRes.ok) {
      const err = await synthRes.json();
      throw new Error(err.detail || "Synthesis failed");
    }

    const audioBlob = await synthRes.blob();
    currentAudioUrl = URL.createObjectURL(audioBlob);
    audioPlayer.src = currentAudioUrl;
    player.classList.add("visible");
    audioPlayer.play();
    setStatus("Playing", "success");
  } catch (err) {
    setStatus(err?.message || "Something went wrong. Please try again.", "error");
  } finally {
    setLoading(false);
  }
});

loadModes();
