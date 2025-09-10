/* 
  background.js (Service Worker)
  Responsibilities:
  - Load and cache user configuration (Zendesk view URL, interval, selectors).
  - Maintain last seen ticket IDs (persist minimal state to storage.local).
  - Show desktop notifications when receiving messages from content scripts about new tickets.
  - Periodically (via chrome.alarms) prompt re-scanning by pinging content scripts.
  - Attempt to locate the monitored tab; optionally reopen if feature is enabled.
*/

const DEFAULT_CONFIG = {
  viewUrl: "",
  scanIntervalSec: 30,
  ticketRowSelector: "table tbody tr",
  linkSelector: "a[href*='/agent/tickets/']",
  statusCellSelector: "td", // Evaluate all cells for status keywords
  statusKeywords: ["New", "Open"],
  autoOpenTab: false
};

let cachedConfig = { ...DEFAULT_CONFIG };
let lastTicketIds = new Set(); // In-memory for fast lookup; also persisted occasionally.

/**
 * Load configuration + last known tickets from storage.
 */
async function initialize() {
  const [{ config }, { lastTickets }] = await Promise.all([
    chrome.storage.sync.get(["config"]),
    chrome.storage.local.get(["lastTickets"])
  ]);
  if (config) cachedConfig = { ...DEFAULT_CONFIG, ...config };
  if (lastTickets && Array.isArray(lastTickets)) {
    lastTicketIds = new Set(lastTickets);
  }
  ensureAlarm();
}

initialize();

/**
 * Ensure an alarm exists for periodic scan triggers.
 */
function ensureAlarm() {
  chrome.alarms.clear("zendesk-view-scan");
  chrome.alarms.create("zendesk-view-scan", {
    periodInMinutes: Math.max(0.5, (cachedConfig.scanIntervalSec || 30) / 60)
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.config) {
    cachedConfig = { ...DEFAULT_CONFIG, ...changes.config.newValue };
    ensureAlarm();
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "zendesk-view-scan") return;
  if (!cachedConfig.viewUrl) return;

  // Find a tab whose URL starts with the configured view URL.
  const tabs = await chrome.tabs.query({});
  let targetTab = tabs.find(t => t.url && t.url.startsWith(cachedConfig.viewUrl));
  if (!targetTab && cachedConfig.autoOpenTab) {
    targetTab = await chrome.tabs.create({ url: cachedConfig.viewUrl, active: false });
  }
  if (targetTab) {
    // Ping content script to (re)scan.
    try {
      await chrome.tabs.sendMessage(targetTab.id, { type: "scanNow" });
    } catch (e) {
      // Content script may not be ready; attempt injection (MV3 content scripts declared already, so ignore).
    }
  }
});

/**
 * Handle messages from content script.
 * - newTickets: array of ticket objects { id, status, title, url }
 */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "ticketsDetected") {
    handleTickets(msg.tickets);
    sendResponse({ ok: true });
    return true;
  }
});

/**
 * Process tickets, notify for newly added IDs.
 */
function handleTickets(tickets) {
  let newOnes = [];
  for (const t of tickets) {
    if (!lastTicketIds.has(t.id)) {
      lastTicketIds.add(t.id);
      newOnes.push(t);
    }
  }
  if (newOnes.length) {
    persistLastTickets();
    showNotification(newOnes);
  }
}

let persistDebounceTimer;
function persistLastTickets() {
  clearTimeout(persistDebounceTimer);
  persistDebounceTimer = setTimeout(() => {
    chrome.storage.local.set({ lastTickets: Array.from(lastTicketIds) });
  }, 1000);
}

/**
 * Create a desktop notification summarizing new tickets.
 */
function showNotification(tickets) {
  if (!tickets.length) return;
  const single = tickets.length === 1;
  const title = single
    ? `New/Open Ticket: #${tickets[0].id}`
    : `${tickets.length} New/Open Tickets`;
  const message = single
    ? `${tickets[0].title || "Untitled"} (${tickets[0].status || "Status Unknown"})`
    : tickets.slice(0, 5).map(t => `#${t.id} ${t.status || ""}`).join("\n");

  chrome.notifications.create("", {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title,
    message,
    priority: 2
  });
}