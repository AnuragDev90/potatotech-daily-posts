// Fixtures for the pre-publish gate (HANDOFF task 5). Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prePublishChecks } from '../audit/content-gate.mjs';

const fixture = f => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));

// A useful dated-price post: price table, many ₹ figures, own analysis, disclosure, last-updated, no speculation
const goodPost = () => {
  const filler = 'The phone has a 6.7 inch display, a 5,000 mAh battery and a 50 MP main camera according to the official product page. '.repeat(1);
  const para = `${filler}On Amazon.in the 8 GB variant is listed at ₹24,999 and on Flipkart at ₹25,499, both checked on 29 November 2026. The previous listed price was ₹26,999, so the drop is ₹2,000. `;
  const body = Array.from({ length: 22 }, (_, i) => `<p>${para}Section ${i + 1}: compared with the alternatives at ₹22,999 and ₹27,999, this model gives you more battery for the money, while the cheaper one has the better screen.</p>`).join('\n');
  return {
    title: 'Best phones under ₹25,000 in India: price table (November 2026)',
    publishedAt: '2026-11-29T10:00:00Z',
    html: `<p><em>Disclosure: this post contains affiliate links. As an Amazon Associate we earn from qualifying purchases.</em></p>
<p><em>Last updated: 29 November 2026</em></p>${body}
<h2>Price in India (checked 29 November 2026)</h2>
<table><tr><th>Store</th><th>Price</th></tr><tr><td>Amazon.in</td><td>₹24,999</td></tr><tr><td>Flipkart</td><td>₹25,499</td></tr></table>
<h2>Our take</h2><p>Buy it at ₹24,999, skip it above ₹26,000.</p>`
  };
};

test('(a) Intel Arc B580 post must FAIL (speculation, outlet retelling, no price table)', () => {
  const f = fixture('intel-arc-b580.json');
  const fails = prePublishChecks(f);
  assert.ok(fails.length > 0, 'expected the gate to reject it');
  console.log('   Arc B580 failures:', fails);
});

test('(b) a good dated-price-table post must PASS', () => {
  assert.deepEqual(prePublishChecks(goodPost()), []);
});

test('(c) "ends November 27" in a post published November 28 must FAIL (stale date)', () => {
  const p = goodPost();
  p.html = p.html.replace('<h2>Our take</h2>', '<p>The offer ends November 27 on Amazon.in.</p><h2>Our take</h2>');
  p.publishedAt = '2026-11-28T10:00:00Z';
  assert.ok(prePublishChecks(p).some(x => /stale date/.test(x)));
});

test('daily cap blocks the 6th post', () => {
  assert.ok(prePublishChecks({ ...goodPost(), postsToday: 5 }).some(x => /daily publish cap/.test(x)));
});
