# Real Deal Check: permissions

Single purpose (for the Web Store form): **show whether a sale price on a shopping page is really lower than usual, from what the page itself claims and the prices this user saw before, plus the unit price.**

| Permission | Why it is needed | Install warning |
|---|---|---|
| `activeTab` | Lets the popup read the product page in the current tab, only after the user clicks the toolbar icon. No access to other tabs, none in the background. | none |
| `scripting` | Runs one read-only file (`collect.js`) in that tab to read the title, price, "was"/list/typical price, unit price and product data (JSON-LD). It changes nothing on the page. Also registers the optional auto-remember script (below) when the user turns it on. | none |
| `storage` | Keeps the user's own price history in `chrome.storage.local` on this computer: store, store product number, title, lowest and highest price per day. | none |
| `optional_host_permissions`: `https://www.amazon.com/*`, `https://www.walmart.com/*`, `https://www.target.com/*`, `https://www.bestbuy.com/*`, `https://store.steampowered.com/*` | **Not granted at install.** Only if the user turns on "Remember prices automatically" in the popup, Chrome asks for these five sites. Then `collect.js` + `auto.js` run on those sites' pages so each product page the user opens is remembered without clicking. Turning the switch off removes the permission and the script. | Only when the user turns it on: "Read and change your data on www.amazon.com, ..." |

Not requested, on purpose:
- No `<all_urls>`, no `tabs`, `history`, `cookies`, `webRequest`, `declarativeNetRequest`, `identity`, `notifications`.
- No network requests at all: the extension never fetches store pages, never crawls, never calls a price API, has no server. The pages' policy is `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; connect-src 'none'; frame-ancestors 'none'; form-action 'none'` (plus inline styles and local images).
- No affiliate links, codes or cookies of any kind, and no ads. (Amazon's Associates rules forbid affiliate links in browser extensions, and the Chrome Web Store allows them only with a real user benefit; we use none.)
- No `web_accessible_resources` (web pages cannot load or detect the extension's files), no `externally_connectable` (pages cannot message it).
- Page data is hostile: everything read from a shop page is cut to short strings, parsed with fixed regular expressions (never built from page text), checked again in the service worker before it is stored, and shown only with `textContent` (no `innerHTML`); the chart is built with `createElementNS` from numbers. Covered by hostile-input tests.
- Messages to the service worker are accepted only from the extension itself; "auto" messages only from tabs on the five store sites, and only when the page address is on the same site as the tab.

Text for the dashboard's "Permission justification" boxes:
- activeTab: "Reads the product page the user is looking at, only after they click the toolbar icon, to show the price, the page's 'was' price and the unit price."
- scripting: "Injects one read-only script into the active tab after the user's click to read price information, and (only if the user turns on automatic remembering) registers the same read-only script for the five store sites the user allowed."
- storage: "Stores the user's own price history (store, product number, title, lowest/highest price per day) locally, so a later visit can compare."
- Optional host permissions: "Requested only when the user turns on 'Remember prices automatically' in the popup, for Amazon, Walmart, Target, Best Buy and the Steam store only, so product prices are remembered on each visit without clicking. Nothing is sent anywhere."

