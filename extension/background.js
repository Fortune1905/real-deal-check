// Service worker: the only place that writes the price history (one write at a time, so the popup and the
// auto-remember script never overwrite each other), and the switch for the optional auto-remember script.
// It makes no network requests. Messages are accepted only from this extension (no externally_connectable);
// data that came from a web page is checked again here before anything is stored.

import { extractProduct } from './lib/extract.js';
import { identify, storeOf, STORE_ORIGINS } from './lib/product.js';
import { addObservation } from './lib/history.js';

const SCRIPT_ID = 'rdc-auto';
const OWN = chrome.runtime.getURL('');

let chain = Promise.resolve();
const serial = (fn) => (chain = chain.then(fn, fn));

async function loadItems() {
  const { items } = await chrome.storage.local.get('items');
  return items && typeof items === 'object' ? items : {};
}

function save(observation) {
  return serial(async () => {
    const items = await loadItems();
    const { items: next, item } = addObservation(items, observation, Date.now());
    if (item) await chrome.storage.local.set({ items: next });
    return item;
  });
}

function toObservation(product, url) {
  const id = identify(url);
  if (!id || !product || !product.ok) return null;
  return {
    key: id.key, store: id.store, id: id.id, title: product.title, currency: product.currency, price: product.price,
    ref: product.ref ? { kind: product.ref.kind, value: product.ref.value } : null, link: id.link,
  };
}

/** Register the auto-remember script for exactly the store sites the user allowed (none = unregistered). */
async function syncAuto() {
  const granted = [];
  for (const o of STORE_ORIGINS) if (await chrome.permissions.contains({ origins: [o] })) granted.push(o);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  if (granted.length) {
    await chrome.scripting.registerContentScripts([{
      id: SCRIPT_ID, matches: granted, js: ['collect.js', 'auto.js'], runAt: 'document_idle', allFrames: false, persistAcrossSessions: true,
    }]);
  }
  return { granted };
}

chrome.runtime.onInstalled.addListener(() => { syncAuto().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { syncAuto().catch(() => {}); });
chrome.permissions.onAdded.addListener(() => { syncAuto().catch(() => {}); });
chrome.permissions.onRemoved.addListener(() => { syncAuto().catch(() => {}); });

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg !== 'object') return false;
  const fromOwnPage = typeof sender.url === 'string' && sender.url.startsWith(OWN); // popup or the saved-items page
  const fromStoreTab = !!sender.tab && typeof sender.url === 'string' && !!storeOf(sender.url);
  const run = async () => {
    if (msg.type === 'observe' && fromOwnPage) {
      // the popup already read the page the user clicked on; check it again and store it
      const product = extractProduct(msg.raw);
      const obs = toObservation(product, msg.raw && msg.raw.url);
      return { product, item: obs ? await save(obs) : null, key: obs ? obs.key : null };
    }
    if (msg.type === 'auto' && fromStoreTab) {
      // only for the five store sites, and only when the page's own address is on the same site as the tab
      const raw = msg.raw;
      let same = false;
      try { same = new URL(raw.url).hostname === new URL(sender.url).hostname; } catch { same = false; }
      if (!same || !storeOf(raw.url)) return { saved: false };
      const obs = toObservation(extractProduct(raw), raw.url);
      if (!obs || obs.store === 'web') return { saved: false };
      await save(obs);
      return { saved: true };
    }
    if (msg.type === 'syncAuto' && fromOwnPage) return syncAuto();
    if (msg.type === 'remove' && fromOwnPage && typeof msg.key === 'string') {
      return serial(async () => {
        const items = await loadItems();
        delete items[msg.key];
        await chrome.storage.local.set({ items });
        return { ok: true };
      });
    }
    if (msg.type === 'clear' && fromOwnPage) {
      return serial(async () => { await chrome.storage.local.set({ items: {} }); return { ok: true }; });
    }
    return { error: 'unknown' };
  };
  run().then(reply, (e) => reply({ error: String(e && e.message || e) }));
  return true;
});
