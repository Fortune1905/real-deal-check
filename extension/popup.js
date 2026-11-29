import { judge, LEVELS } from './lib/verdict.js';
import { stats } from './lib/history.js';
import { fmtMoney } from './lib/money.js';
import { fmtUnit } from './lib/unit.js';
import { identify, storeOf, STORE_ORIGINS } from './lib/product.js';
import { drawSpark } from './lib/spark.js';

// Everything that came from the web page is shown with textContent only (never innerHTML).

const $ = (id) => document.getElementById(id);
const ICON = { good: '✓', maybe: '?', doubt: '!', none: '–' };
const shortDay = (day) => {
  const [y, m, d] = String(day).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

async function targetTab() {
  // `?tab=<id>` lets the screenshot and test scripts point the popup at a tab. In normal use the popup reads the
  // active tab, which Chrome allows only because the user clicked the toolbar icon (activeTab).
  const fromQuery = Number(new URLSearchParams(location.search).get('tab'));
  if (fromQuery) return chrome.tabs.get(fromQuery);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function show(id) {
  for (const s of ['blocked', 'noprice', 'result']) $(s).hidden = s !== id;
}

function render(product, item, url) {
  const id = identify(url);
  const st = item ? stats(item, Date.now()) : { prevDays: 0, prevSpan: 0, days: 0, series: [] };
  const v = judge({ price: product.price, currency: product.currency, ref: product.ref, st });
  const $$ = (x) => fmtMoney(x, product.currency);

  $('store').textContent = id ? id.storeName : '';
  $('ptitle').textContent = product.title || 'This product';
  $('price').textContent = $$(product.price);
  $('priceNote').hidden = product.priceFrom !== 'guess';
  if (v.claimed) {
    $('claim').hidden = false;
    $('claimRef').textContent = $$(v.claimed.value);
    $('claimPct').textContent = `−${v.claimed.pct}%`;
    $('claimName').hidden = false;
    $('claimName').textContent = `The page compares with its ${v.claimed.name.toLowerCase()}.`;
  } else {
    $('claim').hidden = true;
    $('claimName').hidden = true;
  }

  $('verdict').className = `verdict ${v.level}`;
  $('vicon').textContent = ICON[v.level];
  $('vword').textContent = LEVELS[v.level].word;
  $('headline').textContent = v.headline;
  const ul = $('reasons');
  ul.replaceChildren(...v.reasons.map((r) => el('li', r.tone, r.text)));

  if (product.unit) {
    $('unitCard').hidden = false;
    $('unit').textContent = fmtUnit(product.unit, product.currency);
    $('unitFrom').textContent = product.unit.source === 'page'
      ? 'As shown on the page. Compare it with other sizes.'
      : `Worked out from "${product.unit.from}" in the title. Check the size before you compare.`;
  } else {
    $('unitCard').hidden = true;
  }

  const days = st.days || 0;
  $('histCount').textContent = days ? `${days} day${days > 1 ? 's' : ''}` : '';
  drawSpark($('spark'), days > 1 ? st.series : [], product.currency); // one point is not a chart
  $('histNote').textContent = days <= 1
    ? 'Only today so far. The chart starts when you check this item on another day.'
    : `Lowest ${$$(st.low)} · highest ${$$(st.high)} since ${shortDay(st.firstDay)}. Only days you looked at this item count.`;
  show('result');
}

async function setupAuto() {
  const box = $('auto');
  const anyGranted = async () => {
    for (const o of STORE_ORIGINS) if (await chrome.permissions.contains({ origins: [o] })) return true;
    return false;
  };
  const note = () => {
    $('autoNote').textContent = box.checked
      ? 'On: product pages you open on these five sites are saved on this computer. Turn off any time.'
      : 'Off: prices are saved only when you click the icon. On: Chrome asks to let this extension read these five sites.';
  };
  box.checked = await anyGranted();
  note();
  box.addEventListener('change', async () => {
    try {
      if (box.checked) {
        const ok = await chrome.permissions.request({ origins: STORE_ORIGINS });
        box.checked = ok;
      } else {
        await chrome.permissions.remove({ origins: STORE_ORIGINS });
      }
      await chrome.runtime.sendMessage({ type: 'syncAuto' });
    } catch {
      box.checked = await anyGranted();
    }
    note();
  });
}

function setupMore() {
  const btn = $('moreBtn');
  btn.addEventListener('click', () => {
    const open = $('moreBox').hidden;
    $('moreBox').hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.innerHTML = open ? 'Less &#9652;' : 'More &#9662;';
  });
}

async function main() {
  setupMore();
  setupAuto();
  const tab = await targetTab().catch(() => null);
  if (!tab || !/^https?:/i.test(tab.url || '')) return show('blocked');
  let raw;
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['collect.js'] });
    raw = res && res.result;
  } catch {
    return show('blocked');
  }
  if (!raw) return show('blocked');
  const answer = await chrome.runtime.sendMessage({ type: 'observe', raw });
  const product = answer && answer.product;
  if (!product || !product.ok) {
    const s = storeOf(tab.url);
    $('nopriceWhere').textContent = s ? `This is ${s.name}, but not a single product's page, or the price is hidden.` : '';
    return show('noprice');
  }
  render(product, answer.item, raw.url || tab.url);
}

main();
