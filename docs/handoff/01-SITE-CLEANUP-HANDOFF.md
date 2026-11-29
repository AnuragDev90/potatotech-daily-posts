# HANDOFF — potatotech.in AdSense "Low-value content" fix

Paste this file into Claude Code (VS Code) at the root of the site/pipeline repo.

## Situation
- AdSense rejected potatotech.in: **"Low-value content"** (site ownership verified OK).
- Crawl of the live site (10 archive pages): **235 unique posts**.
  - 62 posts were published on just two days (25 Oct: 32, 1 Nov: 30) — looks like bulk/automated publishing.
  - Average ~2,800 "words" per post, but most is padded retelling of TweakTown / VideoCardz / TechPowerUp / Tom's Hardware etc.
  - ~93% of posts have speculation words ("may", "expected", "reportedly", "leak"…) with no original data.
  - 10 near-identical GPU "X vs Y" comparisons; 2 duplicate "Best graphics cards 2026" posts; off-niche clusters (Claude/MCP "make money", OpenAI, Starlink, Aadhaar/UPI, BGMI/GTA/Xbox).
  - Expired sale posts (Diwali, Big Billion Days, Black Friday) still live; one says a sale "ends November 27" but is dated Nov 28.
  - Trust pages exist (`/about/ /contact/ /privacy-policy/ /disclaimer/ /editorial-policy/`) but are **not linked in the nav or footer**. No `/affiliate-disclosure/`, no `/ads.txt`.
- First-pass triage (rule-based, review before acting): **DELETE 174 · EXPIRED 20 · REWORK 41 · PASS 0**.

## Goal
Get to a **small, genuinely useful, India-focused site** (target ≈ 40-60 strong posts), stop the pipeline from producing thin posts again, then request AdSense review after 3-4 weeks of steady, quality publishing.

## Files delivered with this handoff
- `audit/content-gate.mjs` — shared rules: `evaluate()` (triage existing posts) and `prePublishChecks()` (hard gate for NEW posts).
- `audit/audit-site.mjs` — crawls the live site, writes `posts-triage.csv`, prints site-level checks. Run: `node audit/audit-site.mjs`.
- `posts-triage.csv` — output of the run (verdict + reason + metrics + URL per post).

## Tasks for Claude Code (in order)

### 1. Find how posts are produced
Search the repo for the thing that creates/publishes posts (WordPress REST API calls, `wp post create`, n8n/cron script, LLM prompt templates, etc.). Report the file paths before changing anything. If posts are made by hand in wp-admin, skip to task 4 and instead add the gate as a WP plugin / `save_post` hook (see 3b).

### 2. Wire the pre-publish gate (the "checks")
- Copy `audit/content-gate.mjs` next to the pipeline (or port to its language — keep thresholds in one `CONFIG`).
- Before every publish call `prePublishChecks({title, html, publishedAt, postsToday})`.
  - If the array is non-empty → **do not publish live**; save as `draft` and log the reasons.
- Cap publishing at `CONFIG.maxPostsPerDay` (5); never batch-publish backlog.
- 3a. Update the LLM prompt/template so every price/deal/comparison post must contain: a dated INR price table (Amazon.in / Flipkart, with "checked on <date>"), an **"Our take"** section with a concrete recommendation for Indian buyers, max 2 named outlet citations with links, a "Last updated" line, and the affiliate disclosure. **Remove any wording that implies hands-on testing unless we actually tested** (e.g. "Hands-On Honest Review").
- 3b. If publishing is manual/WordPress: add a small must-use plugin that hooks `wp_insert_post_data` / `transition_post_status`, runs the same rules (port to PHP) and forces `draft` on failure.
- Sale/event posts: store an `expires_on` meta; add a daily job that unpublishes/`noindex`es expired ones.

### 3. Apply the triage to existing content (DRY RUN first)
Read `posts-triage.csv`. Produce a dry-run plan; **do not delete anything without my confirmation**.
- `DELETE` (174): off-niche or pure rumour/launch rewrites. Prefer: set status `draft` (reversible), then after review `410`/redirect to the relevant category. Do not leave thin pages `noindex`-only for long; AdSense reviews the whole site.
- `EXPIRED` (20): refresh with live prices or draft them.
- `REWORK` (41): keep. Merge the 10 GPU comparisons into ~3 strong ones with real benchmark sources + India prices; merge the two "Best graphics cards 2026"; rework price posts with a dated table. Queue these as a work list, ~5 per day.
- Keep 301 redirects for anything unpublished that has inbound links/impressions (check Search Console if available).

### 4. Site-level fixes
- Add a real **main menu** (Phones, PC & GPUs, Deals, Guides) and **footer links** to About, Contact, Privacy, Disclaimer, Editorial Policy.
- Create `/affiliate-disclosure/`; link it from posts that have affiliate links.
- About page: real author name, photo, bio, how prices are checked. Contact page: working email.
- Add `ads.txt` only AFTER approval (publisher ID from AdSense) — not needed now.
- Ensure sitemap contains only kept posts; remove drafts/noindexed.

### 5. Verify
- `node audit/audit-site.mjs` → expect: `DELETE`/`EXPIRED` ≈ 0 live, `navMenu: true`, `footerLinksTrustPages: true`, `/affiliate-disclosure/ 200`.
- Add `audit/audit-site.mjs` to CI (or a weekly cron) and **fail the build if any live post is `DELETE`/`EXPIRED`**.
- Add unit tests for `prePublishChecks` using 3 fixtures: (a) the Intel Arc B580 post (must FAIL: speculation + outlet retelling), (b) a good dated-price-table post (must PASS), (c) a post with "ends November 27" published Nov 28 (must FAIL stale date).

## Rules / guardrails
- Never mass-delete or mass-publish without showing me the list first.
- Keep changes reversible (draft before delete).
- Do not fabricate benchmarks, prices, or "hands-on" claims. If data is missing, say so in the post.
- Do not request the AdSense review yourself; I do that after the site passes the checks and ~3-4 weeks of steady publishing.

## Known limits of the triage
It is keyword/metric based. It cannot judge whether a post has original value — expect to manually move some `DELETE` posts (e.g. Pixel 10a price, AirPods Pro 3 price, Galaxy S26 Ultra price) to `REWORK`, and to downgrade some `REWORK` ones.
