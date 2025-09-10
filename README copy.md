# Zendesk View Monitor (Chrome Extension, No API)

Monitors a user-specified Zendesk *view* page in the browser and sends desktop notifications when new or open tickets appear. It does **not** use the Zendesk API or authentication; instead it observes the rendered DOM.

## Features
- User-configurable Zendesk view URL.
- DOM-based detection of new/open tickets (default status keywords: `New`, `Open`).
- MutationObserver + periodic polling for robustness.
- Desktop notifications for newly-detected tickets (deduplicated).
- Advanced selector customization in Options.

## Installation (Unpacked)
1. Clone or download this repository.
2. Open Chrome: `chrome://extensions`
3. Enable "Developer mode" (top-right).
4. Click "Load unpacked" and select the extension folder (containing `manifest.json`).
5. Open the Options page (Details -> "Extension options") and configure:
   - **Zendesk View URL** (e.g., `https://yourcompany.zendesk.com/agent/filters/123456`)
   - Adjust selectors only if defaults fail.

## Usage
1. After saving configuration, open the target view in a tab.
2. Optionally pin the tab; keep it open for continuous monitoring.
3. Grant notification permission when prompted (or test via the Options page).
4. When the view updates and new/open tickets appear, a Chrome notification will show summarizing them.

## Configuration Fields
| Field | Purpose | Example |
|-------|---------|---------|
| View URL | The exact Zendesk view page to monitor | `https://domain.zendesk.com/agent/filters/123456` |
| Scan Interval | Background alarm frequency (seconds) | `30` |
| Ticket Row Selector | Selects rows representing tickets | `table tbody tr` |
| Ticket Link Selector | Anchor to derive ticket ID & title | `a[href*='/agent/tickets/']` |
| Status Cell Selector | Cells scanned for status keywords | `td` |
| Status Keywords | Filter statuses of interest | `New,Open` |
| Auto-open Tab | Tries to reopen the tab when closed | (checkbox) |

## How Detection Works
1. The content script runs on all pages but **returns immediately** unless the URL starts with the saved View URL.
2. It gathers ticket rows via `ticketRowSelector`.
3. For each row:
   - Attempts to extract a numeric ID from `linkSelector` (matching `/tickets/{id}`).
   - If none, falls back to a hash of row text.
   - Scans cells (matching `statusCellSelector`) for any status keyword (case-insensitive).
4. Qualified tickets not previously seen (in the session + background global set) trigger a `ticketsDetected` message; the background service worker de-duplicates globally and shows a notification for new IDs.

## Modifying Selectors
Zendesk UI classes/selectors can change or be customized. Use Chrome DevTools on the view page:
- Inspect a ticket row; adjust `ticketRowSelector`.
- Ensure the anchor to the ticket ID is matched by `linkSelector`.
- If status is in a specific column with a unique class, refine `statusCellSelector` (e.g., `td.status-col`).

## Assumptions
- The Zendesk view page displays all relevant tickets (no pagination gating hidden rows).
- Ticket row anchor includes a URL like `/agent/tickets/123456`.
- Status text appears directly in one of the cells.
- User keeps the tab open for continuous monitoring (auto-open is optional and experimental).

## Manual Test Plan
1. Configure a test Zendesk view URL.
2. Open the view in a tab.
3. Click "Test Notification" in Options (should display).
4. Force a new ticket to appear (or duplicate a row via DevTools: copy an existing row, edit its anchor href to a new `/agent/tickets/999999` and insert into DOM) — should trigger a notification within:
   - On mutation: ~ < 1 second after change.
   - On interval: within next 10 seconds if mutation missed.
5. Refresh page: previously known tickets should **not** re-notify.
6. Change "Status Keywords" (e.g., remove `Open`) and save — open tickets should no longer trigger if only `Open` status exists.

## Minimal Programmatic (Dev) Test (Node)
You may write a quick Node script (not included in extension) to test hashing logic:

```js
// pseudo test
const textA = "Row content ticket 1";
const textB = "Row content ticket 1";
const textC = "Different";
const hash = s => {
  let h=0; for (let i=0;i<s.length;i++) h=((h<<5)-h)+s.charCodeAt(i)|0;
  return "h"+Math.abs(h);
};
console.assert(hash(textA) === hash(textB));
console.assert(hash(textA) !== hash(textC));
console.log("Hash tests passed");
```

## Privacy & Limitations
- No external network calls beyond normal page load.
- No Zendesk API usage or credential handling.
- Detection only as accurate as DOM exposure & selectors.

## Future Enhancements
- Per-status notification toggles.
- Badge count on extension icon.
- Retry/backoff logic for dynamic view loads.
- Option to log ticket detection history.

## Troubleshooting
| Issue | Possible Cause | Resolution |
|-------|----------------|-----------|
| No notifications | Wrong view URL or selectors | Verify URL prefix and adjust selectors |
| Duplicates not detected | Row text lacks stable link | Confirm link selector matches anchor with numeric ID |
| High CPU usage | Too-broad selectors causing large DOM scans | Tighten `ticketRowSelector` |
| Missed tickets | Lazy loading or infinite scroll | Scroll the view; consider manual refresh |

---

**End of README**