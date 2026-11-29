// content-gate.mjs — shared quality rules for potatotech.in
// Used by audit-site.mjs (existing posts) and must ALSO be called by the
// publishing pipeline BEFORE any post goes live (see HANDOFF.md).
// Zero dependencies. Node 18+.

export const CONFIG = {
  minWords: 1200,
  maxSpeculationPer1000: 6,      // may/could/expected/rumour/leak/reportedly... per 1000 words
  minInrMentionsForPriceArticle: 5,
  minTablesForPriceArticle: 1,
  maxPostsPerDay: 5,
  // topics that are outside the site's niche (India consumer tech: phones, PC hardware, deals)
  offNicheRe: /claude|mcp server|openai|chatgpt|gemini|grok|meta muse|spacex|wikimedia|starlink|ipo\b|aadhaar|upi\b|airtel|jiohotstar|epic games|robotic|exoskeleton|data center|jio satellite|apple pay|math results/i,
  gamingNewsRe: /bgmi|gta 6|xbox|nintendo|steam|playstation|ps5|co-op games/i,
  saleEventRe: /diwali|big billion|great indian festival|big bang|black friday|amazon sale|flipkart.*sale|festive/i,
  rumourTitleRe: /expected|\bmay\b|leak|rumou?r|what to expect|what we know|likely|set for|teaser|launch (date|details)|launch confirmed|confirmed (soon|for)|upcoming|delayed|preorder|pre-orders?|unlock|\bmod\b|hotfix|jailbreak|discontinued|surge|price hike|price increase/i,
  evergreenRe: /how to|guide|best |build under|price tracking|effective price|buyer|choose|review|\bvs\b/i,
  speculationRe: /\b(may|could|expected|rumou?rs?|reportedly|unconfirmed|leaks?|likely|might)\b/gi,
  // outlets whose reporting we must NOT just retell
  sourceOutletsRe: /TweakTown|VideoCardz|TechPowerUp|Tom.s Hardware|Engadget|NoobFeed|Wccftech|Notebookcheck|GSMArena|91mobiles|Gadgets 360|9to5\w*/gi,
};

const stripTags = (h) =>
  h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
   .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#\d+;|&amp;/g, ' ').replace(/\s+/g, ' ').trim();

export function metrics({ title, html }) {
  const text = stripTags(html);
  const words = text ? text.split(' ').length : 0;
  const spec = (text.match(CONFIG.speculationRe) || []).length;
  return {
    words,
    speculationPer1000: words ? +(spec * 1000 / words).toFixed(1) : 0,
    inrMentions: (text.match(/₹|Rs\.? ?\d/g) || []).length,
    tables: (html.match(/<table/gi) || []).length,
    outletMentions: (text.match(CONFIG.sourceOutletsRe) || []).length,
    hasDisclosure: /affiliate|associate/i.test(text),
    hasLastUpdated: /last updated/i.test(text),
    hasOurTake: /our (take|verdict|pick|test|analysis)|we (tested|checked|measured|tracked)/i.test(text),
    imgs: (html.match(/<img/gi) || []).length,
  };
}

/** returns { verdict: PASS|REWORK|EXPIRED|DELETE, reasons: string[], m } */
export function evaluate({ title, html, publishedAt, now = new Date() }) {
  const m = metrics({ title, html });
  const reasons = [];
  const t = title.toLowerCase();

  if (CONFIG.offNicheRe.test(t)) return { verdict: 'DELETE', reasons: ['off-niche general news rewrite'], m };
  if (CONFIG.gamingNewsRe.test(t)) return { verdict: 'DELETE', reasons: ['gaming news rewrite (off-niche)'], m };
  if (CONFIG.saleEventRe.test(t)) return { verdict: 'EXPIRED', reasons: ['sale/event post — update with live prices or delete'], m };

  if (/\bvs\b/.test(t)) {
    reasons.push('comparison: keep only with benchmarks + INR prices; merge overlapping ones');
    return { verdict: 'REWORK', reasons, m };
  }
  if (CONFIG.rumourTitleRe.test(t) || m.speculationPer1000 > CONFIG.maxSpeculationPer1000 * 4) {
    return { verdict: 'DELETE', reasons: ['speculation / rumour / launch-news rewrite'], m };
  }
  if (CONFIG.evergreenRe.test(t) || (/price in india|price drop|discount|deals/.test(t) && m.inrMentions >= 3)) {
    reasons.push('useful India/evergreen topic — add original data (price table with date, own picks)');
    return { verdict: 'REWORK', reasons, m };
  }
  return { verdict: 'DELETE', reasons: ['news/launch rewrite with no original data'], m };
}

/** Hard pre-publish checks for NEW posts. Returns list of failures; empty = ok to publish. */
export function prePublishChecks({ title, html, publishedAt, now = new Date(), postsToday = 0 }) {
  const m = metrics({ title, html });
  const fail = [];
  if (m.words < CONFIG.minWords) fail.push(`too short (${m.words} < ${CONFIG.minWords})`);
  if (m.speculationPer1000 > CONFIG.maxSpeculationPer1000) fail.push(`too speculative (${m.speculationPer1000}/1000 words)`);
  if (CONFIG.offNicheRe.test(title) || CONFIG.gamingNewsRe.test(title)) fail.push('off-niche topic');
  if (CONFIG.rumourTitleRe.test(title) && !/price in india|vs\b|guide|best /i.test(title)) fail.push('rumour/launch-news title with no buyer value');
  if (m.outletMentions > 3) fail.push(`retells other outlets (${m.outletMentions} outlet mentions) — cite max 2, link, add own analysis`);
  if (/price|deal|discount|best|vs\b/i.test(title)) {
    if (m.inrMentions < CONFIG.minInrMentionsForPriceArticle) fail.push('price/deal article without enough ₹ figures');
    if (m.tables < CONFIG.minTablesForPriceArticle) fail.push('price/deal article without a dated price table');
    if (!m.hasOurTake) fail.push('missing original-analysis section ("Our take / We checked ...")');
  }
  if (!m.hasLastUpdated) fail.push('missing "Last updated" line');
  if (/affiliate|amazon|flipkart/i.test(html) && !m.hasDisclosure) fail.push('affiliate links without disclosure');
  if (CONFIG.saleEventRe.test(title) && publishedAt) fail.push('sale-event post must carry an expiry date + auto-unpublish/refresh job');
  if (postsToday >= CONFIG.maxPostsPerDay) fail.push(`daily publish cap reached (${CONFIG.maxPostsPerDay})`);
  // stale date check: any "ends November 27" style date earlier than publish date
  const mo = 'January|February|March|April|May|June|July|August|September|October|November|December';
  const re = new RegExp(`(?:ends?|until|till|on)\\s+(${mo})\\s+(\\d{1,2})`, 'gi');
  let x; const base = publishedAt ? new Date(publishedAt) : now;
  while ((x = re.exec(stripTags(html)))) {
    const d = new Date(`${x[1]} ${x[2]}, ${base.getFullYear()}`);
    if (d < base && /ends?|until|till/i.test(x[0])) fail.push(`stale date in text: "${x[0]}" is before publish date`);
  }
  return fail;
}
