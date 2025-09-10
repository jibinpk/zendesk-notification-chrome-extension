/**
 * options.js
 * Handles loading/saving configuration and requesting notification permission.
 */

const form = document.getElementById("configForm");
const statusEl = document.getElementById("status");
const testBtn = document.getElementById("testNotification");

async function load() {
  const { config } = await chrome.storage.sync.get(["config"]);
  const defaults = {
    viewUrl: "",
    scanIntervalSec: 30,
    ticketRowSelector: "table tbody tr",
    linkSelector: "a[href*='/agent/tickets/']",
    statusCellSelector: "td",
    statusKeywords: ["New", "Open"],
    autoOpenTab: false
  };
  const cfg = { ...defaults, ...config };
  document.getElementById("viewUrl").value = cfg.viewUrl;
  document.getElementById("scanIntervalSec").value = cfg.scanIntervalSec;
  document.getElementById("ticketRowSelector").value = cfg.ticketRowSelector;
  document.getElementById("linkSelector").value = cfg.linkSelector;
  document.getElementById("statusCellSelector").value = cfg.statusCellSelector;
  document.getElementById("statusKeywords").value = cfg.statusKeywords.join(", ");
  document.getElementById("autoOpenTab").checked = cfg.autoOpenTab;
}

async function save(e) {
  e.preventDefault();
  const config = {
    viewUrl: document.getElementById("viewUrl").value.trim(),
    scanIntervalSec: parseInt(document.getElementById("scanIntervalSec").value, 10) || 30,
    ticketRowSelector: document.getElementById("ticketRowSelector").value.trim(),
    linkSelector: document.getElementById("linkSelector").value.trim(),
    statusCellSelector: document.getElementById("statusCellSelector").value.trim(),
    statusKeywords: document.getElementById("statusKeywords").value.split(",").map(s => s.trim()).filter(Boolean),
    autoOpenTab: document.getElementById("autoOpenTab").checked
  };
  await chrome.storage.sync.set({ config });
  statusEl.textContent = "Settings saved.";
  setTimeout(() => statusEl.textContent = "", 3000);

  // Request notification permission if not granted
  if (Notification && Notification.permission !== "granted") {
    Notification.requestPermission();
  }
}

async function testNotification() {
  // Use chrome.notifications
  chrome.notifications.create("", {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "Test Notification",
    message: "Zendesk View Monitor test successful.",
    priority: 1
  });
}

form.addEventListener("submit", save);
testBtn.addEventListener("click", testNotification);
load();