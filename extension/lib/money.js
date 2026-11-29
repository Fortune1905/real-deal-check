// Money strings from shop pages -> numbers. Pure functions, no DOM. Every input is page text, so treat it as hostile:
// short inputs only, no RegExp built from page text, finite positive numbers out or null.

const SYMBOLS = [
  ['US$', 'USD'], ['CA$', 'CAD'], ['C$', 'CAD'], ['A$', 'AUD'], ['$', 'USD'], ['€', 'EUR'], ['£', 'GBP'], ['¥', 'JPY'],
];
const CODES = ['USD', 'CAD', 'AUD', 'EUR', 'GBP', 'JPY'];
const MAX = 1e7;

/** "$1,299.99" -> { value: 1299.99, currency: 'USD' }; ranges, "Free" and garbage -> null. */
export function parseMoney(input, fallbackCurrency = null) {
  if (input == null) return null;
  if (typeof input === 'number') return input > 0 && input < MAX && Number.isFinite(input) ? { value: round2(input), currency: fallbackCurrency } : null;
  const s = String(input).replace(/ | /g, ' ').trim().slice(0, 80);
  if (!s) return null;
  // two amounts with a dash or "to" between them is a price range: we will not guess which one applies
  const amounts = s.match(/\d[\d.,\s]*\d|\d/g) || [];
  if (amounts.length > 1 && /\d\s*(-|–|—|to)\s*[^\d]{0,4}\d/i.test(s)) return null;
  let currency = null;
  for (const [sym, code] of SYMBOLS) if (s.includes(sym)) { currency = code; break; }
  if (!currency) {
    const up = s.toUpperCase();
    currency = CODES.find((c) => up.includes(c)) || fallbackCurrency;
  }
  const m = s.match(/\d{1,3}(?:[,.\s]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/);
  if (!m) return null;
  const value = toNumber(m[0]);
  if (value == null || value <= 0 || value >= MAX) return null;
  return { value, currency };
}

/** Turn "1,299.99", "1.299,99", "12,99", "1 299,99" into a number. */
export function toNumber(raw) {
  let t = String(raw).replace(/\s/g, '');
  if (!/^[\d.,]+$/.test(t)) return null;
  const lastDot = t.lastIndexOf('.');
  const lastComma = t.lastIndexOf(',');
  const decSep = (() => {
    if (lastDot === -1 && lastComma === -1) return null;
    const last = Math.max(lastDot, lastComma);
    const after = t.length - last - 1;
    // "1,299" / "1.299" (three digits after the only separator) is a thousands group, not cents
    if (after === 3 && (lastDot === -1 || lastComma === -1)) return null;
    return last === lastDot ? '.' : ',';
  })();
  if (decSep) {
    const [int, dec] = [t.slice(0, t.lastIndexOf(decSep)), t.slice(t.lastIndexOf(decSep) + 1)];
    t = int.replace(/[.,]/g, '') + '.' + dec;
  } else {
    t = t.replace(/[.,]/g, '');
  }
  const n = Number(t);
  return Number.isFinite(n) ? round2(n) : null;
}

export const round2 = (n) => Math.round(n * 100) / 100;

/** "$12.99" style display. Unknown currency shows the bare number with 2 decimals. */
export function fmtMoney(value, currency = 'USD') {
  if (!Number.isFinite(value)) return '';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 2 }).format(value);
  } catch {
    return value.toFixed(2);
  }
}

/** Percent off from ref to price, whole number; null if not a discount. */
export function pctOff(price, ref) {
  if (!(price > 0) || !(ref > price)) return null;
  return Math.round(((ref - price) / ref) * 100);
}
