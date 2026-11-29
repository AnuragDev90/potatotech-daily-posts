// Turns Anurag's own YouTube videos (transcripts in data/transcripts/<id>.txt) into 1,200+ word posts.
// Queue: data/video-queue.json. Done list: data/video-posts-done.json. Every post must pass audit/content-gate.mjs.
// Usage: node src/video-posts.js [--count 5] [--dry]
require('dotenv').config({ quiet: true });
const fs = require('fs'), path = require('path'), axios = require('axios'), FormData = require('form-data');
const { pathToFileURL } = require('url');
const ai = require('./ai-client');
const { findCommonsPhotos } = require('./commons-images');

const ROOT = path.join(__dirname, '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) : d; };
const COUNT = parseInt(arg('count', process.env.POSTS_PER_DAY || '5'));
const DRY = !!arg('dry', false);
const MIN_WORDS = 1200;
const S = process.env.WORDPRESS_SITE, WP = S + '/wp-json/wp/v2/', AUTH = { username: process.env.WORDPRESS_USERNAME, password: process.env.WORDPRESS_PASSWORD };
const TAG = process.env.AMAZON_AFFILIATE_TAG || process.env.AMAZON_ASSOCIATE_TAG || '';
const AUTHOR_IMG = S + '/wp-content/uploads/2026/11/anurag-founder-potato-tech.png';
const SLOTS_IST = ['09:00', '11:30', '14:00', '16:30', '19:00'];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return d; } };

const amazon = (q, label) => `<p><a href="https://www.amazon.in/s?k=${encodeURIComponent(q)}${TAG ? '&tag=' + TAG : ''}" target="_blank" rel="sponsored nofollow noopener">${label}</a> (prices and offers change often, so check before you buy).</p>`;
const yt = id => `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;margin:24px 0"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="Potato Tech video" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div><p>Watch it on <a href="https://www.youtube.com/watch?v=${id}" rel="noopener">YouTube</a> and subscribe to <a href="https://www.youtube.com/@potatotechi" rel="me noopener">@potatotechi</a> for more.</p>`;
const authorBox = `<div class="author-box" style="display:flex;gap:16px;align-items:center;margin:32px 0;padding:16px;border:1px solid rgba(128,128,128,.3);border-radius:12px"><img src="${AUTHOR_IMG}" alt="Anurag, founder of Potato Tech" width="88" height="88" loading="lazy" style="width:88px;height:88px;border-radius:50%;object-fit:cover;flex:none"/><p style="margin:0">Written by <a href="${S}/about-anurag/"><strong>Anurag</strong></a>, founder of Potato Tech. He makes tech videos in India on the <a href="https://www.youtube.com/@potatotechi" rel="me noopener">@potatotechi YouTube channel</a>. <a href="${S}/about-anurag/">About Anurag</a></p></div>`;

const istDate = d => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);

async function takenSlots() {
  // existing published/scheduled posts per IST date, so the 5/day cap is respected together with the news desk
  const r = await axios.get(WP + 'posts', { auth: AUTH, params: { status: 'publish,future', per_page: 100, orderby: 'date', order: 'desc', _fields: 'date_gmt' } });
  const per = {};
  for (const p of r.data) { const d = istDate(new Date(p.date_gmt + 'Z')); per[d] = (per[d] || 0) + 1; }
  return per;
}
function nextSlots(per, n, cap) {
  const out = []; const now = Date.now() + 20 * 60e3;
  for (let day = 0; day < 10 && out.length < n; day++) {
    const base = new Date(Date.now() + day * 86400e3); const d = istDate(base);
    let used = per[d] || 0;
    for (const t of SLOTS_IST) {
      if (out.length >= n || used >= cap) break;
      const at = new Date(`${d}T${t}:00+05:30`);
      if (at.getTime() < now) continue;
      out.push(at); used++;
    }
  }
  return out;
}

function buildPrompt(v, transcript, voice) {
  return [{
    role: 'system', content: `You write articles for potatotech.in in the voice of Anurag, an Indian tech YouTuber (@potatotechi). You turn one of his own videos into a useful written guide for Indian readers.
HARD RULES:
- Use ONLY facts that appear in the transcript or are general, well-known knowledge. Never invent prices, benchmarks, battery hours, specs, dates or test results. If the transcript says a number, say it came from the video and give the month/year of the video.
- Never claim hands-on use beyond what the transcript says Anurag did himself.
- No rumours or leak speculation. No "might", "could", "reportedly" padding. No filler words like exciting, game-changer, impressive.
- Write at least ${MIN_WORDS + 150} words of real substance: explain each point, give examples, steps, pros and cons, who it is for. Do not pad.
- First-person voice is fine for Anurag's own opinions from the video.
- Transcript is auto-captioned Hindi/English and may contain errors: fix obvious product-name mistakes, and drop anything you cannot make sense of.
${voice}
Return JSON only: {"title":"<=65 chars, no clickbait, no 'best'/'vs'/'price'/'deal' unless the video is a real comparison with prices","slug":"lowercase-hyphen","excerpt":"<=155 chars","body_html":"HTML using only <p>,<h2>,<h3>,<ul>,<li>,<strong>,<table>. Put the marker FIGURE after the first paragraph, AMAZON before the final <h2>Our take</h2> section only if the topic is a buyable product (otherwise omit AMAZON), and VIDEO at the very end. Include a short answer/verdict near the top, 5+ <h2> sections, a <h2>Frequently asked questions</h2> with 3 questions, and a closing <h2>Our take</h2> with a clear recommendation or next step in 3-4 sentences."}`
  }, { role: 'user', content: `Video title: ${v.title}\nVideo URL: https://www.youtube.com/watch?v=${v.id}\nPublished: ${v.published || 'unknown'}\nTopic type: ${v.kind || 'review'}\n\nTRANSCRIPT:\n${transcript.slice(0, 24000)}` }];
}

async function uploadPhoto(photo, slug, title) {
  const img = await axios.get(photo.url, { responseType: 'arraybuffer', headers: { 'User-Agent': 'PotatoTechBot/1.0 (https://potatotech.in)' } });
  const f = new FormData(); f.append('file', Buffer.from(img.data), { filename: slug + '.jpg', contentType: 'image/jpeg' });
  const media = (await axios.post(WP + 'media', f, { auth: AUTH, headers: f.getHeaders(), maxBodyLength: Infinity })).data;
  await axios.post(WP + 'media/' + media.id, { alt_text: photo.alt, title, caption: photo.credit_text }, { auth: AUTH });
  return media;
}

(async () => {
  const GATE = await import(pathToFileURL(path.join(ROOT, 'audit/content-gate.mjs')).href);
  let voice = ''; try { voice = require('./voice').voiceBlock(); } catch {}
  const queue = readJson('data/video-queue.json', []);
  const done = readJson('data/video-posts-done.json', {});
  const todo = queue.filter(v => !done[v.id] && fs.existsSync(path.join(ROOT, 'data/transcripts', v.id + '.txt')));
  log(`Queue ${queue.length}, done ${Object.keys(done).length}, ready ${todo.length}, want ${COUNT}`);
  if (!todo.length) { log('Nothing ready in the video queue.'); return; }

  const per = await takenSlots();
  const slots = nextSlots(per, COUNT, GATE.CONFIG.maxPostsPerDay);
  log('Free slots:', slots.map(s => s.toISOString()).join(', ') || 'none');
  let made = 0;
  for (const v of todo) {
    if (made >= slots.length) break;
    const transcript = fs.readFileSync(path.join(ROOT, 'data/transcripts', v.id + '.txt'), 'utf8');
    let j, html, fails = [], m, photo = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const messages = buildPrompt(v, transcript, voice);
        if (attempt > 1) messages.push({ role: 'user', content: `Your previous version failed these checks: ${fails.join('; ')}. Rewrite the whole article, longer and more useful (at least ${MIN_WORDS + 250} words), keeping the same JSON format.` });
        j = JSON.parse(await ai.chat(messages, { json: true, maxTokens: 6500, temperature: 0.5 }));
      } catch (e) { fails = ['AI error: ' + e.message]; log(v.id, fails[0]); if (/quota/i.test(e.message)) { log('Quota exhausted, stopping.'); return finish(); } continue; }
      const slug = (j.slug || v.id).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
      j.slug = slug;
      let media = null;
      if (!photo && v.photoQuery) { try { photo = (await findCommonsPhotos([v.photoQuery], [], 1))[0]; } catch {} }
      const published = slots[made];
      const schema = { '@context': 'https://schema.org', '@type': 'Article', headline: j.title, author: { '@type': 'Person', name: 'Anurag', url: S + '/about-anurag/', image: AUTHOR_IMG, sameAs: ['https://www.youtube.com/@potatotechi'] }, publisher: { '@type': 'Organization', name: 'Potato Tech', url: S + '/' }, datePublished: published.toISOString(), description: j.excerpt };
      const dateLabel = published.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
      const note = v.note || 'This article is based on my own video, linked below. Facts, prices and offers can change, so check current details before you act.';
      const body = String(j.body_html || '');
      const draftHtml = (fig) => `<p><em>Disclosure: this post contains affiliate links. As an Amazon Associate we earn from qualifying purchases, at no extra cost to you.</em></p>\n<p><em>Last updated: ${dateLabel}. ${note}</em></p>\n` + body.replace('FIGURE', fig).replace('AMAZON', v.amazonQ ? amazon(v.amazonQ, v.amazonLabel || 'Check current listings on Amazon.in') : '').replace('VIDEO', yt(v.id)) + '\n' + authorBox + `\n<script type="application/ld+json">${JSON.stringify(schema)}</script>`;
      html = draftHtml('');
      m = GATE.metrics({ title: j.title, html });
      fails = GATE.prePublishChecks({ title: j.title, html, publishedAt: published.toISOString(), postsToday: 0 });
      if (m.words < MIN_WORDS && !fails.some(f => /too short/.test(f))) fails.push(`too short (${m.words} < ${MIN_WORDS})`);
      log(`${v.id} attempt ${attempt}: ${m.words} words, gate ${fails.length ? fails.join(' | ') : 'PASS'}`);
      if (!fails.length) {
        if (DRY) { log('DRY run: not publishing', j.title); done[v.id] = { dry: true }; made++; break; }
        if (photo) { try { media = await uploadPhoto(photo, slug, j.title); } catch (e) { log('photo failed', e.message); } }
        const fig = media ? `<figure class="wp-block-image size-large"><img src="${esc(media.source_url)}" alt="${esc(photo.alt)}" loading="lazy"/><figcaption>${photo.credit_html}</figcaption></figure>` : '';
        const finalHtml = draftHtml(fig).replace('</script>', '</script>').replace(/("description":"[^"]*")/, `$1${media ? ',"image":' + JSON.stringify(media.source_url) : ''}`);
        const post = (await axios.post(WP + 'posts', { title: j.title, slug, status: 'future', date_gmt: published.toISOString().slice(0, 19), content: finalHtml, excerpt: j.excerpt, categories: [v.category || 142], ...(media ? { featured_media: media.id } : {}) }, { auth: AUTH })).data;
        log(`SCHEDULED ${post.id} ${published.toISOString()} ${j.title}`);
        done[v.id] = { post: post.id, at: published.toISOString(), title: j.title }; made++;
        break;
      }
    }
    if (!done[v.id]) log(`${v.id} not scheduled: ${fails.join(' | ')}`);
    fs.writeFileSync(path.join(ROOT, 'data/video-posts-done.json'), JSON.stringify(done, null, 1));
  }
  finish();
  function finish() { log(`Video posts scheduled: ${made}`); }
})().catch(e => { console.error('ERR', e.response?.status, JSON.stringify(e.response?.data || e.message).slice(0, 400)); process.exit(1); });
