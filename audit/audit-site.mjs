// audit-site.mjs — crawl potatotech.in, triage every post, write posts-triage.csv
// usage: node audit/audit-site.mjs [https://potatotech.in]
import { writeFileSync } from 'node:fs';
import { evaluate } from './content-gate.mjs';

const BASE = (process.argv[2] || 'https://potatotech.in').replace(/\/$/, '');
const get = async (u) => { const r = await fetch(u, { headers: { 'user-agent': 'potatotech-audit/1.0' } }); return { ok: r.ok, status: r.status, text: r.ok ? await r.text() : '' }; };
const decode = (s) => s.replace(/&#8217;|&rsquo;/g, "'").replace(/&#8211;|&ndash;/g, '-').replace(/&amp;/g, '&').replace(/&#\d+;/g, '').trim();

// 1) collect post URLs from paginated archive
const posts = new Map();
for (let p = 1; p < 200; p++) {
  const r = await get(p === 1 ? BASE + '/' : `${BASE}/page/${p}/`);
  if (!r.ok) break;
  const re = /<h[23][^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m, found = 0;
  while ((m = re.exec(r.text))) {
    const url = m[1];
    if (!url.startsWith(BASE) || /\/page\/|\/category\/|\/tag\//.test(url)) continue;
    if (!posts.has(url)) { posts.set(url, { url, title: decode(m[2].replace(/<[^>]+>/g, '')) }); found++; }
  }
  if (!found && p > 1) break;
}

// 2) evaluate each post
const rows = [];
const list = [...posts.values()];
for (let i = 0; i < list.length; i += 6) {
  await Promise.all(list.slice(i, i + 6).map(async (p) => {
    const r = await get(p.url);
    if (!r.ok) return;
    const body = (r.text.match(/<div[^>]+class="[^"]*entry-content[^"]*"[\s\S]*?<\/article>/i) || [r.text])[0];
    const date = (r.text.match(/<meta property="article:published_time" content="([^"]+)"/) || [])[1] || '';
    const ev = evaluate({ title: p.title, html: body, publishedAt: date });
    const um = p.url.match(/\/(\d{4})\/(\d{2})\/(\d{2})\//);
    rows.push({ ...p, date: date.slice(0, 10) || (um ? `${um[1]}-${um[2]}-${um[3]}` : ''), ...ev });
  }));
}
rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
const csv = ['no,date,verdict,reason,words,spec_per_1000,inr,tables,outlet_mentions,title,url',
  ...rows.map((r, i) => [i + 1, r.date, r.verdict, q(r.reasons.join('; ')), r.m.words, r.m.speculationPer1000, r.m.inrMentions, r.m.tables, r.m.outletMentions, q(r.title), r.url].join(','))].join('\n');
writeFileSync('posts-triage.csv', csv);

const c = rows.reduce((a, r) => (a[r.verdict] = (a[r.verdict] || 0) + 1, a), {});
console.log(`posts: ${rows.length}`, c);

// 3) site-level checks
const checks = {};
for (const path of ['/about/', '/contact/', '/privacy-policy/', '/disclaimer/', '/editorial-policy/', '/affiliate-disclosure/', '/ads.txt', '/robots.txt', '/sitemap.xml']) {
  const r = await fetch(BASE + path, { redirect: 'follow' }); checks[path] = r.status;
}
const home = (await get(BASE + '/')).text;
checks.navMenu = /<nav[\s\S]*?<a[^>]+href="[^"]*(about|contact|privacy)/i.test(home);
checks.footerLinksTrustPages = /<footer[\s\S]*?(privacy|about|contact)/i.test(home);
console.log('site checks', checks);
