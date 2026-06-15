chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    llmProvider: "ollama",
    llmModel: "gemma4:latest",
    ttsProvider: "edge-tts",
    lastMode: "summary",
  });
});
