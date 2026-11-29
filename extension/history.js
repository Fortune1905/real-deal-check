import { listItems } from './lib/history.js';
import { fmtMoney } from './lib/money.js';
import { safeLink, STORES } from './lib/product.js';

// Titles and links in storage came from shop pages: shown with textContent, links only if http(s).

const $ = (id) => document.getElementById(id);
const storeName = (id) => (STORES.find((s) => s.id === id) || { name: id === 'web' ? 'Other shop' : id }).name;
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

let all = [];

function draw() {
  const f = $('filter').value.trim().toLowerCase();
  const rows = f ? all.filter((r) => (r.t || '').toLowerCase().includes(f) || storeName(r.s).toLowerCase().includes(f)) : all;
  $('summary').textContent = all.length ? `${all.length} item${all.length > 1 ? 's' : ''} · most recently seen first` : '';
  $('empty').hidden = all.length > 0;
  $('items').replaceChildren(...rows.map((r) => {
    const li = el('li', 'item');
    const t = el('div', 't');
    const link = safeLink(r.l);
    const name = link ? el('a', '', r.t || 'Untitled item') : el('span', 'name', r.t || 'Untitled item');
    if (link) { name.href = link; name.target = '_blank'; name.rel = 'noopener noreferrer'; }
    const meta = el('div', 'meta');
    meta.append(el('b', '', storeName(r.s)), document.createTextNode(`seen on ${r.d.length} day${r.d.length > 1 ? 's' : ''} · last ${shortDay(r.lastDay)} · since ${shortDay(r.d[0][0])}`));
    t.append(name, meta);
    const nums = el('div', 'nums');
    const rng = el('div', 'rng');
    rng.append(el('span', 'lo', `low ${fmtMoney(r.low, r.c)}`), document.createTextNode(` · high ${fmtMoney(r.high, r.c)}`));
    nums.append(el('div', 'now', fmtMoney(typeof r.last === 'number' ? r.last : r.d[r.d.length - 1][2], r.c)), rng);
    const del = el('button', '', 'Remove');
    del.type = 'button';
    del.addEventListener('click', async () => {
      await chrome.runtime.sendMessage({ type: 'remove', key: r.key });
      await load();
    });
    li.append(t, nums, del);
    return li;
  }));
}

async function load() {
  const { items } = await chrome.storage.local.get('items');
  all = listItems(items || {});
  draw();
}

$('filter').addEventListener('input', draw);
let armed = 0;
$('clear').addEventListener('click', async () => {
  const b = $('clear');
  if (!armed) {
    b.classList.add('armed');
    b.textContent = 'Click again to delete everything';
    armed = setTimeout(() => { armed = 0; b.classList.remove('armed'); b.textContent = 'Delete all saved prices'; }, 4000);
    return;
  }
  clearTimeout(armed);
  armed = 0;
  await chrome.runtime.sendMessage({ type: 'clear' });
  b.classList.remove('armed');
  b.textContent = 'Delete all saved prices';
  $('clearNote').textContent = 'All saved prices were deleted.';
  await load();
});
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.items) load(); });
load();
