const API_BASE = "http://localhost:8000";

const llmProvider = document.getElementById("llmProvider");
const ollamaUrl = document.getElementById("ollamaUrl");
const ollamaUrlField = document.getElementById("ollamaUrlField");
const llmModel = document.getElementById("llmModel");
const openaiKey = document.getElementById("openaiKey");
const openaiModel = document.getElementById("openaiModel");
const ttsProvider = document.getElementById("ttsProvider");
const ttsVoice = document.getElementById("ttsVoice");
const kokoroUrl = document.getElementById("kokoroUrl");
const kokoroUrlField = document.getElementById("kokoroUrlField");
const saveBtn = document.getElementById("saveBtn");
const statusEl = document.getElementById("status");

function setStatus(msg, type = "") {
  statusEl.textContent = msg;
  statusEl.className = "status" + (type ? " " + type : "");
}

llmProvider.addEventListener("change", () => {
  ollamaUrlField.style.display = llmProvider.value === "ollama" ? "" : "none";
});

ttsProvider.addEventListener("change", () => {
  kokoroUrlField.style.display = ttsProvider.value === "kokoro" ? "" : "none";
});

async function loadSettings() {
  try {
    const res = await fetch(`${API_BASE}/api/settings`);
    if (!res.ok) throw new Error();
    const data = await res.json();

    llmProvider.value = data.llm_provider || "ollama";
    ollamaUrl.value = data.ollama_url || "http://localhost:11434";
    llmModel.value = data.llm_model || "gemma4:latest";
    openaiKey.value = data.openai_api_key === "***" ? "" : (data.openai_api_key || "");
    openaiModel.value = data.openai_model || "gpt-4o-mini";
    ttsProvider.value = data.tts_provider || "edge-tts";
    ttsVoice.value = data.tts_voice || "";
    kokoroUrl.value = data.kokoro_url || "http://localhost:8880";

    ollamaUrlField.style.display = llmProvider.value === "ollama" ? "" : "none";
    kokoroUrlField.style.display = ttsProvider.value === "kokoro" ? "" : "none";

    // Also sync to chrome storage for popup use
    chrome.storage.local.set({
      llmProvider: data.llm_provider || "ollama",
      llmModel: data.llm_model || "gemma4:latest",
      ttsProvider: data.tts_provider || "edge-tts",
    });
  } catch {
    setStatus("Could not load settings from backend.", "error");
  }
}

saveBtn.addEventListener("click", async () => {
  const payload = {
    llm_provider: llmProvider.value,
    llm_model: llmModel.value || "gemma4:latest",
    ollama_url: ollamaUrl.value || "http://localhost:11434",
    openai_api_key: openaiKey.value || null,
    openai_model: openaiModel.value || "gpt-4o-mini",
    tts_provider: ttsProvider.value,
    tts_voice: ttsVoice.value || null,
    openai_tts_voice: "alloy",
    kokoro_url: kokoroUrl.value || "http://localhost:8880",
  };

  try {
    const res = await fetch(`${API_BASE}/api/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error();

    chrome.storage.local.set({
      llmProvider: payload.llm_provider,
      llmModel: payload.llm_model,
      ttsProvider: payload.tts_provider,
    });

    setStatus("Settings saved!", "");
    setTimeout(() => setStatus(""), 3000);
  } catch {
    setStatus("Failed to save settings.", "error");
  }
});

loadSettings();
