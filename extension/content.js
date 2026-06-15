const MAX_CONTENT_LENGTH = 12000;

function normalizeContent(raw) {
  return (raw || "").replace(/\s{3,}/g, "\n\n").trim().slice(0, MAX_CONTENT_LENGTH);
}

function buildResult(content, title) {
  return {
    content: normalizeContent(content),
    title: (title || document.title || "").trim(),
    url: location.href,
  };
}

function getSelectedPageText() {
  const activeEl = document.activeElement;
  if (
    activeEl &&
    typeof activeEl.selectionStart === "number" &&
    typeof activeEl.selectionEnd === "number"
  ) {
    const selectedValue = activeEl.value?.slice(activeEl.selectionStart, activeEl.selectionEnd);
    if (selectedValue?.trim()) {
      return selectedValue;
    }
  }

  return window.getSelection()?.toString() || "";
}

function extractSelectedContent() {
  return buildResult(getSelectedPageText(), document.title);
}

function extractPageContent() {
  try {
    if (typeof Readability !== "undefined") {
      const docClone = document.cloneNode(true);
      const article = new Readability(docClone).parse();
      if (article?.textContent?.trim()) {
        return buildResult(article.textContent, article.title);
      }
    }
  } catch {
    // fall through to basic extraction
  }

  // Readability returned null or unusable output
  const bodyText = document.body?.innerText;
  if (bodyText?.trim()) {
    return buildResult(bodyText, document.title);
  }

  const selectors = [
    "article",
    "main",
    '[role="main"]',
    ".content",
    "#content",
    ".post-body",
    ".entry-content",
  ];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el?.innerText?.trim().length > 200) {
      return buildResult(el.innerText, document.title);
    }
  }

  return buildResult("", document.title);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!["extractContent", "extractSelection"].includes(message?.action)) {
    return;
  }

  try {
    const data =
      message.action === "extractSelection" ? extractSelectedContent() : extractPageContent();
    sendResponse({ ok: true, data });
  } catch (err) {
    sendResponse({
      ok: false,
      error: err?.message || "Content extraction failed",
    });
  }

  return true;
});
