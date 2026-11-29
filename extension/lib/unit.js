// Unit price: read a pack size from the product title ("Coffee 12 oz, Pack of 6") and work out the price per unit,
// or read the page's own unit price ("($0.27 / Ounce)", "12.5 ¢/oz"). Pure functions; page text is hostile, so inputs
// are cut short and only fixed regular expressions are used.

const WEIGHT = { oz: 1, ounce: 1, ounces: 1, lb: 16, lbs: 16, pound: 16, pounds: 16, g: 1 / 28.3495, gram: 1 / 28.3495, grams: 1 / 28.3495, kg: 35.274, kilogram: 35.274, kilograms: 35.274 };
const VOLUME = { 'fl oz': 1, 'fluid ounce': 1, 'fluid ounces': 1, ml: 0.033814, milliliter: 0.033814, milliliters: 0.033814, l: 33.814, liter: 33.814, liters: 33.814, litre: 33.814, litres: 33.814, gal: 128, gallon: 128, gallons: 128, qt: 32, quart: 32, quarts: 32, pt: 16, pint: 16, pints: 16 };
const COUNT_WORDS = 'count|ct|pack|pk|pcs|pieces|piece|rolls|roll|sheets|bags|pods|capsules|caps|tablets|tabs|k-cups|wipes|diapers|bars|cans|bottles|servings|sachets';

const NUM = '(\\d+(?:\\.\\d+)?)';
const RE_FLOZ = new RegExp(NUM + '\\s*-?\\s*(fl\\.?\\s*oz\\.?|fluid\\s+ounces?)(?![a-z])', 'i');
const RE_VOL = new RegExp(NUM + '\\s*-?\\s*(ml|milliliters?|liters?|litres?|l|gal|gallons?|qt|quarts?|pt|pints?)(?![a-z])', 'i');
const RE_WT = new RegExp(NUM + '\\s*-?\\s*(oz|ounces?|lbs?|pounds?|kg|kilograms?|grams?|g)(?![a-z0-9])', 'i');
const RE_PACK_OF = /(?:pack|case|box|set)\s+of\s+(\d{1,4})(?!\d)/i;
const RE_N_PACK = /(?<![\d.])(\d{1,4})\s*-?\s*(?:pack|pk|ct|count)(?![a-z])/i;
const RE_TIMES = new RegExp('(?<![\\d.])(\\d{1,3})\\s*[x×]\\s*' + NUM + '\\s*-?\\s*(fl\\.?\\s*oz|oz|ounces?|lbs?|g|grams?|ml|l|kg)(?![a-z])', 'i');
const RE_COUNT = new RegExp('(?<![\\d.])(\\d{1,5})\\s*-?\\s*(' + COUNT_WORDS + ')(?![a-z])', 'i');

function sizeFrom(num, unitRaw) {
  const u = unitRaw.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  const n = Number(num);
  if (!(n > 0)) return null;
  if (/^fl ?oz$|^fluid ounces?$/.test(u)) return { amount: n, unit: 'fl oz' };
  if (u in VOLUME) return { amount: n * VOLUME[u], unit: 'fl oz' };
  if (u in WEIGHT) {
    // "5G" on a phone is a network, not five grams: grams only from 25 g up
    if ((u === 'g') && n < 25) return null;
    return { amount: n * WEIGHT[u], unit: 'oz' };
  }
  return null;
}

/**
 * Pack size from a product title. Returns { amount, unit: 'oz'|'fl oz'|'count', from } or null.
 * "Pack of 6" with "12 oz" -> 72 oz. Only a count -> per item.
 */
export function parseQuantity(title) {
  const t = String(title || '').slice(0, 400);
  if (!t) return null;
  const times = t.match(RE_TIMES);
  if (times) {
    const one = sizeFrom(times[2], times[3]);
    if (one) return { amount: Number(times[1]) * one.amount, unit: one.unit, from: times[0].trim() };
  }
  const fl = t.match(RE_FLOZ);
  const vol = fl ? null : t.match(RE_VOL);
  const wt = fl || vol ? null : t.match(RE_WT);
  const sizeM = fl || vol || wt;
  const size = sizeM ? sizeFrom(sizeM[1], sizeM[2]) : null;
  const packM = t.match(RE_PACK_OF) || t.match(RE_N_PACK);
  const pack = packM ? Number(packM[1]) : 0;
  if (size) {
    if (pack > 1 && pack <= 500) return { amount: size.amount * pack, unit: size.unit, from: `${sizeM[0].trim()} × ${pack}` };
    return { amount: size.amount, unit: size.unit, from: sizeM[0].trim() };
  }
  const countM = t.match(RE_COUNT);
  const count = countM ? Number(countM[1]) : pack;
  if (count > 1 && count <= 100000) return { amount: count, unit: 'count', from: countM ? countM[0].trim() : packM[0].trim() };
  return null;
}

/** Price per unit from price and quantity. */
export function unitPrice(price, qty) {
  if (!(price > 0) || !qty || !(qty.amount > 0)) return null;
  const per = price / qty.amount;
  const unit = qty.unit === 'count' ? 'item' : qty.unit;
  return { value: per, unit, from: qty.from || '' };
}

const PAGE_UNIT_MAP = [
  [/^(fl\.?\s*oz|fluid\s*ounces?)$/i, 'fl oz'],
  [/^(oz|ounces?)$/i, 'oz'],
  [/^(lbs?|pounds?)$/i, 'lb'],
  [/^(count|ct|each|ea|item|unit|piece|pc)$/i, 'item'],
  [/^(sq\.?\s*ft)$/i, 'sq ft'],
  [/^(load|loads)$/i, 'load'],
  [/^(sheet|sheets)$/i, 'sheet'],
  [/^(roll|rolls)$/i, 'roll'],
  [/^(100\s*sheets)$/i, '100 sheets'],
  [/^(gram|grams|g)$/i, 'g'],
  [/^(kg|kilogram)$/i, 'kg'],
  [/^(ml)$/i, 'ml'],
  [/^(l|liter|litre)$/i, 'l'],
];

/** The page's own unit price: "($0.27 / Ounce)", "$0.27/oz", "12.5 ¢/oz", "$1.05/count". */
export function parsePageUnit(text) {
  const s = String(text || '').replace(/ /g, ' ').slice(0, 120);
  let m = s.match(/\$\s?(\d+(?:\.\d+)?)(?:\s*\$\s?\d+(?:\.\d+)?)?\s*(?:\/|per)\s*([a-z][a-z .]{0,14})/i);
  let value = null;
  if (m) value = Number(m[1]);
  else {
    m = s.match(/(\d+(?:\.\d+)?)\s*(?:¢|cents?)\s*(?:\/|per)\s*([a-z][a-z .]{0,14})/i);
    if (m) value = Number(m[1]) / 100;
  }
  if (!m || !(value > 0) || value > 100000) return null;
  const raw = m[2].trim().replace(/[).\s]+$/, '');
  const hit = PAGE_UNIT_MAP.find(([re]) => re.test(raw));
  if (!hit) return null;
  return { value, unit: hit[1] };
}

/** "$0.31 / oz", using enough decimals for small numbers. */
export function fmtUnit(u, currency = 'USD') {
  if (!u || !(u.value > 0)) return '';
  const sym = currency === 'USD' || !currency ? '$' : '';
  const digits = u.value < 0.1 ? 3 : 2;
  const num = u.value.toFixed(digits);
  return `${sym}${num}${sym ? '' : ' ' + currency} / ${u.unit}`;
}
