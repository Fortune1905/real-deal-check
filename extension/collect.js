// Runs inside the shop tab (chrome.scripting.executeScript with `files`, isolated world; or as the optional
// auto-remember content script on the five supported stores). It only READS the page and returns short strings;
// it changes nothing and sends nothing anywhere itself. The popup or the service worker turns the strings into
// numbers (lib/extract.js), so all parsing is unit-tested outside the page. Self-contained: no imports.
// The last expression is the value executeScript hands back.

function rdcCollect() {
  const cut = (s, n = 160) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
  const qa = (sel, n = 12, root = document) => {
    try { return Array.from(root.querySelectorAll(sel)).slice(0, n); } catch { return []; }
  };
  const q = (sel, root = document) => qa(sel, 1, root)[0] || null;
  const txt = (el, n) => (el ? cut(el.textContent, n) : '');
  const metas = qa('meta', 400);
  const meta = (attr, name) => {
    const m = metas.find((x) => String(x.getAttribute(attr) || '').toLowerCase() === name);
    return m ? cut(m.getAttribute('content'), 120) : '';
  };
  const host = String(location.hostname || '').toLowerCase();
  const out = {
    v: 1,
    url: String(location.href).slice(0, 2000),
    host,
    title: cut(document.title, 300),
    h1: txt(q('h1'), 300),
    ogTitle: meta('property', 'og:title'),
    meta: {
      amount: meta('property', 'product:price:amount') || meta('property', 'og:price:amount'),
      currency: meta('property', 'product:price:currency') || meta('property', 'og:price:currency'),
    },
    itemprop: (() => {
      const p = q('[itemprop="price"]');
      const c = q('[itemprop="priceCurrency"]');
      return {
        price: p ? cut(p.getAttribute('content') || p.textContent, 60) : '',
        currency: c ? cut(c.getAttribute('content') || c.textContent, 10) : '',
      };
    })(),
    jsonLd: qa('script[type="application/ld+json" i]', 20).map((s) => String(s.textContent || '').slice(0, 150000)),
    price: [], // main price texts, best first
    refs: [], // { label, value } reference ("was") prices from known places
    unit: [], // unit-price texts
    struck: [], // { text, label } struck-through money near the top of the page
    labeled: [], // text lines like "Was $39.99" / "List Price: $29.99"
  };
  const addPrice = (el) => { const t = txt(el, 60); if (t && /\d/.test(t)) out.price.push(t); };
  const addRef = (box, valueEl) => {
    if (!box) return;
    const label = txt(box, 120);
    if (/\bper\s+[a-z]|\d\s*\/\s*[a-z]/i.test(label) && !/typical|list|was|reg|compare/i.test(label)) return; // a unit price, not a "was" price
    const value = valueEl ? txt(valueEl, 60) : label;
    if (/\d/.test(value)) out.refs.push({ label, value });
  };

  // the product name: each store's own title element (the first <h1> is not always the product)
  const storeTitle = q('#productTitle') || q('h1[itemprop="name"]') || q('#main-title') || q('[data-test="product-title"]') || q('.sku-title h1');
  if (storeTitle) out.h1 = txt(storeTitle, 300);

  if (/(^|\.)amazon\.com$/.test(host)) {
    const core = q('#corePriceDisplay_desktop_feature_div') || q('#corePrice_desktop') || q('#corePrice_feature_div') || q('#apex_desktop');
    if (core) {
      addPrice(q('.priceToPay .a-offscreen', core) || q('.apexPriceToPay .a-offscreen', core) || q('.a-price .a-offscreen', core));
      for (const b of qa('.basisPrice, .a-text-price', 4, core)) {
        const box = b.closest('.a-section, span.a-size-small, td, tr') || b;
        addRef(box, q('.a-offscreen', b));
      }
      for (const u of qa('.pricePerUnit, [class*="pricePerUnit"], .a-size-mini, .a-size-base.a-color-secondary', 8, core)) {
        const t = txt(u, 80);
        if (/\//.test(t) && /\d/.test(t)) out.unit.push(t);
      }
    }
    for (const sel of ['#priceblock_dealprice', '#priceblock_ourprice', '#price_inside_buybox', '#newBuyBoxPrice', '#tp_price_block_total_price_ww .a-offscreen']) addPrice(q(sel));
  } else if (/(^|\.)walmart\.com$/.test(host)) {
    // checked on a live page 2026-11-25: hero price span inside a <section> that also holds the struck "was" price
    // and the unit price ("$1.59/oz"); variant tiles with their own prices sit outside that section
    const hero = q('[data-seo-id="hero-price"]') || q('[itemprop="price"]');
    addPrice(hero);
    const box = hero ? hero.closest('section') || (hero.parentElement && hero.parentElement.parentElement) : null;
    if (box) {
      for (const s of qa('[data-seo-id="strikethrough-price"], .strike, [class*="strike"], s, del', 2, box)) {
        const v = txt(s, 40);
        if (/\d/.test(v)) out.refs.push({ label: 'Was ' + v, value: v });
      }
      for (const s of qa('span, div', 60, box)) {
        const t = txt(s, 40);
        if (/^\$?\s*\d[\d.,]*\s*(¢\s*)?\/\s*[a-z. ]{1,12}$/i.test(t)) { out.unit.push(t); break; }
      }
    }
  } else if (/(^|\.)target\.com$/.test(host)) {
    addPrice(q('[data-test="product-price"]'));
    for (const r of qa('[data-test="product-regular-price"], [data-test="product-price-reg"]', 2)) addRef(r, r);
    for (const u of qa('[data-test="product-price-per-unit"], [data-test="unit-price"]', 2)) out.unit.push(txt(u, 80));
  } else if (/(^|\.)bestbuy\.com$/.test(host)) {
    // checked on a live page 2026-11-25: price-block-customer-price reads "$199.00$19900" (visible + spoken copy);
    // the reference is a sentence in price-block-content: "The comparable value is Comp. Value: $359.00" (or "Was $...")
    addPrice(q('[data-testid="price-block-customer-price"]') || q('[data-testid="customer-price"] span') || q('.priceView-customer-price span'));
    const content = q('[data-testid="price-block-content"]') || q('[data-testid="price-block"]');
    const m = content ? txt(content, 300).match(/(Comp\.? Value|Was)\s*:?\s*(\$\s?\d[\d,]*(?:\.\d{2})?)/i) : null;
    if (m) out.refs.push({ label: m[1] + ' ' + m[2], value: m[2] });
    for (const r of qa('[data-testid="regular-price"], .pricing-price__regular-price', 2)) addRef(r.parentElement || r, r);
  } else if (/^store\.steampowered\.com$/.test(host)) {
    const name = txt(q('#appHubAppName') || q('.apphub_AppName'), 200);
    if (name) out.h1 = name;
    const box = q('.game_area_purchase_game .game_purchase_action') || q('.game_purchase_action');
    if (box) {
      const fin = q('.discount_final_price', box);
      const orig = q('.discount_original_price', box);
      if (fin) addPrice(fin); else addPrice(q('.game_purchase_price', box));
      if (orig) out.refs.push({ label: 'Steam base price ' + txt(orig, 40), value: txt(orig, 40) });
    }
  }

  // Any shop: struck-through money in the top part of the page (s/del/strike tags, line-through styles, "was"-type classes)
  const STRUCK = 's, del, strike, [style*="line-through"], [class*="strike" i], [class*="was-price" i], [class*="compare-at" i], [class*="compare_at" i], [class*="old-price" i], [class*="regular-price" i], [class*="list-price" i], [class*="original-price" i]';
  for (const el of qa(STRUCK, 60)) {
    const t = txt(el, 50);
    if (!/[$€£]\s?\d|\d\s?[$€£]|\d[.,]\d{2}/.test(t)) continue;
    let r;
    try { r = el.getBoundingClientRect(); } catch { r = null; }
    if (r && (r.width === 0 || r.top > 1600)) continue; // hidden, or far down the page (other products, carousels)
    out.struck.push({ text: t, label: txt(el.parentElement, 90) });
    if (out.struck.length >= 8) break;
  }

  // Labelled reference prices in the visible text near the top
  const top = (document.body ? String(document.body.innerText || '') : '').slice(0, 25000);
  const LABEL = /(typical price|list price|was|reg\.?|regular|compare at|comp\.? value|original price|msrp|retail)\s*:?\s*\$\s?\d[\d,]*(?:\.\d{2})?/i;
  for (const line of top.split('\n')) {
    if (line.length > 140) continue;
    if (LABEL.test(line)) out.labeled.push(cut(line, 140));
    if (out.labeled.length >= 10) break;
  }
  // Last resort for small shops with no product data: short money texts in "price" boxes near the top that are not
  // crossed out. extract.js uses these only when nothing better exists, and the popup says the price was a guess.
  // The product's own price is usually the biggest one near the top (banners and "sponsored" rows use small type),
  // so candidates are ranked by font size.
  const cands = [];
  for (const el of qa('[class*="price" i], [id*="price" i]', 80)) {
    if (el.closest('s, del, strike')) continue;
    const cls = String(el.className && el.className.baseVal != null ? el.className.baseVal : el.className || '') + ' ' + (el.id || '');
    if (/was|old|compare|regular|list|strike|original|save|range/i.test(cls)) continue;
    const t = txt(el, 40);
    if (!/^[^\d]{0,6}\d[\d.,]*[^\d]{0,4}$/.test(t) || !/[$€£]/.test(t)) continue;
    let r;
    try { r = el.getBoundingClientRect(); } catch { continue; }
    if (!r || r.width === 0 || r.top > 1200) continue;
    let deco = '';
    try { deco = getComputedStyle(el).textDecorationLine || ''; } catch { deco = ''; }
    if (/line-through/.test(deco)) continue;
    let fs = 0;
    for (const n of [el, ...Array.from(el.children).slice(0, 4)]) {
      try { fs = Math.max(fs, parseFloat(getComputedStyle(n).fontSize) || 0); } catch { /* ignore */ }
    }
    cands.push({ t, fs, i: cands.length });
    if (cands.length >= 12) break;
  }
  out.generic = cands.sort((a, b) => b.fs - a.fs || a.i - b.i).slice(0, 4).map((c) => c.t);
  out.price = out.price.slice(0, 6);
  out.refs = out.refs.slice(0, 6);
  out.unit = out.unit.slice(0, 4);
  return out;
}

rdcCollect();
