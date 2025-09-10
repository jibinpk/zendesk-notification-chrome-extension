/**
 * content.js
 * Runs on every page (match <all_urls>) but early returns unless current URL starts with configured Zendesk view URL.
 * Strategy:
 *  - Fetch config from storage, watch DOM if page matches.
 *  - Use both polling (interval) and MutationObserver for resilience.
 *  - Extract ticket rows, derive stable IDs (ticket number from link href or row text hash).
 *  - Filter tickets by statuses (New/Open default).
 *  - Send newly found candidate tickets to background; background filters duplicates globally.
 */

const STATE = {
  config: null,
  observing: false,
  knownIds: new Set() // Session-scoped to reduce message noise; global duplicate filtering is in background.
};

const POLL_INTERVAL_MS = 10000; // Light secondary polling
let pollTimer = null;
let mutationObserver = null;

// Simple hash fallback for row text if id not found.
function hashString(str) {
  let h = 0, i, chr;
  for (i = 0; i < str.length; i++) {
    chr = str.charCodeAt(i);
    h = (h << 5) - h + chr;
    h |= 0;
  }
  return "h" + Math.abs(h);
}

async function loadConfig() {
  const { config } = await chrome.storage.sync.get(["config"]);
  STATE.config = {
    viewUrl: "",
    scanIntervalSec: 30,
    ticketRowSelector: "table tbody tr",
    linkSelector: "a[href*='/agent/tickets/']",
    statusCellSelector: "td",
    statusKeywords: ["New", "Open"],
    ...config
  };
}

function pageMatches() {
  return STATE.config.viewUrl && window.location.href.startsWith(STATE.config.viewUrl);
}

async function init() {
  await loadConfig();
  if (!pageMatches()) {
    return;
  }
  if (STATE.observing) return;
  STATE.observing = true;

  setupObserver();
  schedulePoll();
  // Initial scan
  scanTickets();
}

function schedulePoll() {
  clearInterval(pollTimer);
  pollTimer = setInterval(scanTickets, POLL_INTERVAL_MS);
}

function setupObserver() {
  if (mutationObserver) {
    mutationObserver.disconnect();
  }
  mutationObserver = new MutationObserver((mutList) => {
    for (const m of mutList) {
      if (m.addedNodes && m.addedNodes.length) {
        // Debounce slightly
        debounceScan();
        break;
      }
    }
  });
  mutationObserver.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
}

let debounceTimer;
function debounceScan() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(scanTickets, 500);
}

function extractTickets() {
  const {
    ticketRowSelector,
    linkSelector,
    statusCellSelector,
    statusKeywords
  } = STATE.config;

  const rows = Array.from(document.querySelectorAll(ticketRowSelector));
  const normKeywords = statusKeywords.map(k => k.toLowerCase());
  const tickets = [];

  for (const row of rows) {
    try {
      const link = row.querySelector(linkSelector);
      let id = null;
      let title = "";
      if (link) {
        title = link.textContent.trim();
        const match = link.href.match(/\/tickets\/(\d+)/);
        if (match) id = match[1];
      }
      const cells = Array.from(row.querySelectorAll(statusCellSelector));
      let status = "";
      for (const c of cells) {
        const txt = c.textContent.trim();
        if (!txt) continue;
        if (normKeywords.some(k => txt.toLowerCase().includes(k))) {
            status = txt;
            break;
        }
      }
      // Only consider rows that match one of the status keywords
      if (!status) continue;

      if (!id) {
        id = hashString(row.textContent.trim().slice(0, 200));
      }

      if (!STATE.knownIds.has(id)) {
        tickets.push({
          id,
            status,
          title,
          url: link ? link.href : window.location.href
        });
      }
    } catch (e) {
      // ignore row
    }
  }
  return tickets;
}

function scanTickets() {
  if (!pageMatches()) return;
  const tickets = extractTickets();
  if (tickets.length) {
    tickets.forEach(t => STATE.knownIds.add(t.id));
    chrome.runtime.sendMessage({ type: "ticketsDetected", tickets }).catch(() => {});
  }
}

// Respond to background scan requests
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "scanNow") {
    scanTickets();
    sendResponse && sendResponse({ ok: true });
  }
});

// Re-init when config changes
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.config) {
    loadConfig().then(() => {
      if (pageMatches()) {
        scanTickets();
      }
    });
  }
});

init();