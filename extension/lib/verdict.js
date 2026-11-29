// The verdict: is this sale price really lower than usual? Pure. Two kinds of evidence, never more than we have:
// 1) what the page itself claims (the reference price and what that label means), and
// 2) the prices this user saw for this item on earlier days (their own history on their computer).
// Levels: good (looks real) · maybe (not proven) · doubt (looks inflated / higher than usual) · none (no sale claimed).

import { pctOff, fmtMoney } from './money.js';
import { REF_KINDS } from './extract.js';

export const LEVELS = {
  good: { word: 'Looks real' },
  maybe: { word: 'Not proven' },
  doubt: { word: 'Be careful' },
  none: { word: 'No sale shown' },
};

const fmtDay = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/**
 * @param {{price:number, currency?:string, ref?:{kind:string,value:number}|null, st:object}} p
 * @returns {{level:string, headline:string, reasons:{tone:string,text:string}[], claimed:object|null, enough:boolean}}
 */
export function judge({ price, currency = 'USD', ref = null, st }) {
  const $ = (v) => fmtMoney(v, currency);
  const reasons = [];
  const kind = ref && REF_KINDS[ref.kind] ? ref.kind : null;
  const pct = kind ? pctOff(price, ref.value) : null;
  const claimed = kind && pct != null ? { kind, name: REF_KINDS[kind].name, value: ref.value, pct } : null;
  const s = st || { prevDays: 0, prevSpan: 0 };
  const enough = s.prevDays >= 2 && s.prevSpan >= 7;
  let level;
  let headline;

  if (enough) {
    const since = fmtDay(s.firstDay);
    if (price <= s.prevLow * 1.005) {
      level = 'good';
      headline = price < s.prevLow ? "Lowest price you've seen" : "Matches the lowest you've seen";
      reasons.push({ tone: 'good', text: `You saw this item on ${s.prevDays} earlier days since ${since}; it was never cheaper than ${$(s.prevLow)}.` });
    } else if (price >= s.prevTypical * 1.03) {
      level = 'doubt';
      headline = 'Higher than usual';
      reasons.push({ tone: 'bad', text: `You usually saw it at about ${$(s.prevTypical)} (since ${since}). The lowest was ${$(s.prevLow)}.` });
    } else {
      level = 'maybe';
      headline = 'About the usual price';
      reasons.push({ tone: 'info', text: `Close to the ${$(s.prevTypical)} you usually saw since ${since}. The lowest was ${$(s.prevLow)}.` });
    }
    // Amazon's typical price and Steam's base price are real store figures; only "was"-type claims are tested here
    if (claimed && kind !== 'typical' && kind !== 'base' && s.prevHigh != null && claimed.value > s.prevHigh * 1.05 && s.prevSpan >= 14) {
      reasons.push({ tone: 'bad', text: `The ${claimed.name.toLowerCase()} of ${$(claimed.value)} never showed up in your ${s.prevSpan} days of history. The highest you saw was ${$(s.prevHigh)}.` });
      if (level !== 'good') { level = 'doubt'; headline = 'The discount looks inflated'; }
    }
  } else if (!claimed) {
    level = 'none';
    headline = 'No sale price shown';
    reasons.push({ tone: 'info', text: 'This page shows no crossed-out or "was" price, so there is no discount claim to check.' });
  } else if (kind === 'typical') {
    level = pct >= 10 ? 'good' : 'maybe';
    headline = pct >= 10 ? "Below Amazon's typical price" : 'Small discount';
    reasons.push({ tone: pct >= 10 ? 'good' : 'info', text: `${pct}% below the price people usually paid on Amazon in the last 90 days.` });
  } else if (kind === 'base') {
    level = 'good';
    headline = 'Real discount from the base price';
    reasons.push({ tone: 'good', text: `${pct}% off the game's normal Steam price. Whether it is the lowest ever: your history here will tell after a few visits.` });
  } else if (pct >= 60) {
    level = 'doubt';
    headline = 'Big discount, not proven';
    reasons.push({ tone: 'bad', text: `${pct}% off a ${claimed.name.toLowerCase()} is the kind of discount that is often inflated. Nothing on the page shows the item really sold at ${$(claimed.value)}.` });
  } else {
    level = 'maybe';
    headline = 'Discount not proven';
    reasons.push({ tone: 'warn', text: `Many big US stores keep items "on sale" most weeks, so a ${claimed.name.toLowerCase()} alone proves little.` });
  }

  if (claimed) {
    reasons.push({ tone: 'info', text: `${claimed.name}: ${REF_KINDS[kind].means}` });
  }
  if (!enough) {
    if (s.prevDays >= 1) reasons.push({ tone: 'info', text: `Seen on ${s.prevDays} earlier day${s.prevDays > 1 ? 's' : ''} so far. After a week of visits this check also compares with your own history.` });
    else reasons.push({ tone: 'info', text: "First time you check this item. Today's price is now remembered on this computer, so next time you can compare." });
  }
  return { level, headline, reasons, claimed, enough };
}
