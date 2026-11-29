// Which store and which product a page is. Pure. The key is how the extension remembers an item: store + the store's
// own product number, so the same item matches across different links (tracking codes, colours in the address, ...).

export const STORES = [
  { id: 'amazon', name: 'Amazon', origin: 'https://www.amazon.com/*', host: /(^|\.)amazon\.com$/ },
  { id: 'walmart', name: 'Walmart', origin: 'https://www.walmart.com/*', host: /(^|\.)walmart\.com$/ },
  { id: 'target', name: 'Target', origin: 'https://www.target.com/*', host: /(^|\.)target\.com$/ },
  { id: 'bestbuy', name: 'Best Buy', origin: 'https://www.bestbuy.com/*', host: /(^|\.)bestbuy\.com$/ },
  { id: 'steam', name: 'Steam store', origin: 'https://store.steampowered.com/*', host: /^store\.steampowered\.com$/ },
];
export const STORE_ORIGINS = STORES.map((s) => s.origin);

function safeUrl(u) {
  try {
    const x = new URL(String(u));
    return x.protocol === 'https:' || x.protocol === 'http:' ? x : null;
  } catch {
    return null;
  }
}

export function storeOf(url) {
  const u = safeUrl(url);
  if (!u) return null;
  return STORES.find((s) => s.host.test(u.hostname.toLowerCase())) || null;
}

/** { store, id, key, storeName, link } or null. Unknown shops get a "web" key from host + path (no query). */
export function identify(url) {
  const u = safeUrl(url);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const path = u.pathname;
  const store = storeOf(u.href);
  const make = (id, link) => ({ store: store.id, id, key: `${store.id}:${id}`, storeName: store.name, link });
  if (store) {
    if (store.id === 'amazon') {
      const m = path.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin)\/([A-Z0-9]{10})(?:[/?]|$)/i);
      if (m) return make(m[1].toUpperCase(), `https://www.amazon.com/dp/${m[1].toUpperCase()}`);
    } else if (store.id === 'walmart') {
      const m = path.match(/\/ip\/(?:[^/]+\/)?(\d{5,14})(?:[/?]|$)/);
      if (m) return make(m[1], `https://www.walmart.com/ip/${m[1]}`);
    } else if (store.id === 'target') {
      const m = path.match(/\/A-(\d{6,10})(?:[/?#]|$)/);
      if (m) return make(m[1], `https://www.target.com/p/-/A-${m[1]}`);
    } else if (store.id === 'bestbuy') {
      // new style (seen 2026-11-25): /product/<slug>/<10-character id>; old style: /site/<slug>/<sku>.p?skuId=<sku>
      const neu = path.match(/^\/product\/([^/]{1,200})\/([A-Z0-9]{8,12})(?:[/?]|$)/i);
      if (neu) return make(neu[2].toUpperCase(), `https://www.bestbuy.com/product/${neu[1]}/${neu[2]}`);
      const sku = u.searchParams.get('skuId');
      const m = sku && /^\d{6,8}$/.test(sku) ? [null, sku] : path.match(/\/(\d{6,8})\.p(?:[/?]|$)/);
      if (m) return make(m[1], `https://www.bestbuy.com/site/${m[1]}.p?skuId=${m[1]}`);
    } else if (store.id === 'steam') {
      const m = path.match(/^\/(app|bundle|sub)\/(\d{1,9})(?:[/?]|$)/);
      if (m) return make(`${m[1]}/${m[2]}`, `https://store.steampowered.com/${m[1]}/${m[2]}/`);
    }
    return null; // a supported store, but not a product page
  }
  const cleanPath = path.replace(/\/+$/, '') || '/';
  if (cleanPath === '/') return null;
  const id = (host.replace(/^www\./, '') + cleanPath).slice(0, 300);
  return { store: 'web', id, key: `web:${id}`, storeName: host.replace(/^www\./, ''), link: `${u.protocol}//${host}${cleanPath}` };
}

/** Only https/http links built by identify() are ever opened from the history page. */
export function safeLink(link) {
  const u = safeUrl(link);
  return u ? u.href : null;
}
