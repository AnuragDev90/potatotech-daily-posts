# Gemini migration spec — potatotech.in post pipeline

## Principle
Changing the model does not fix the AdSense problem. The old output failed because of *what* was generated (rewritten news, speculation, no original data, bulk volume), not which LLM wrote it. The migration is a chance to change the contract: **fewer, better, data-backed posts, gated before publish.**

## 0. Discovery (do first, report before editing)
Locate in the existing repo: (a) the LLM call, (b) prompt templates, (c) topic/news sourcing (RSS? scraper?), (d) the WordPress publish step, (e) scheduling. List file paths and current model/params. Keep the existing publish + scheduling code; replace only generation and add the gate.

## 1. Target flow
```
topic selection → data fetch (prices, specs) → Gemini draft (JSON) → prePublishChecks → 
   pass: publish (respect daily cap) | fail: retry once with failure reasons fed back → still fail: draft + log
```

## 2. Topic selection (biggest change)
Stop generating from "news items". Only generate these post types, in this priority:
1. **Dated India price/deal tracker** (phones, GPUs, laptops) — needs real ₹ data fetched at run time.
2. **Buyer's guides / "best under ₹X"** — evergreen, refreshed quarterly.
3. **Comparisons** — only with cited benchmark numbers + India prices; max 1 per GPU pair; check for existing post first (dedupe by slug/keywords).
4. **Launch coverage ONLY when official** (confirmed India launch date/price). Never rumours, leaks, "what to expect", "may rise".
Hard exclusions (match `offNicheRe` / `gamingNewsRe` / `rumourTitleRe` in the gate): AI-company news, Starlink/IPO/Aadhaar/UPI, BGMI/GTA/Xbox/Steam, leaks.

## 3. Data layer (so Gemini has original facts to write from)
- Provide Gemini a structured `facts` JSON per post: product, specs from official page, ₹ price + store + `checked_on` date (Amazon.in / Flipkart), previous price if tracked, 2 outlet URLs max for citation.
- Persist price history (even a CSV/SQLite) — a price-over-time table is the "original value" Google wants.
- If facts are missing, the prompt tells Gemini to say so; do not let it invent prices or benchmarks.
- Optional: Gemini Google Search grounding for fact lookup, but keep the ₹ prices from your own fetch, not model memory. Verify current model names/params in Google's docs; don't hardcode from this file.

## 4. Gemini call contract
- Use structured output (JSON schema) so the pipeline can run the gate on fields, not scrape prose.
- Schema: `{ title, slug, meta_description, sections:[{h2, html}], price_table:[{store,product,price_inr,checked_on,url}], our_take:{verdict,reasons[]}, sources:[{name,url}], last_updated, affiliate_disclosure:true }`.
- Render to HTML in code (template in `prompts/post-template.md`), not in the model — guarantees disclosure, "Last updated", table and "Our take" are always present.
- Low-to-moderate temperature; one retry with the gate's failure list appended to the prompt.
- Log: model, prompt version, token counts, gate result per post.

## 5. Gate integration (non-negotiable)
Port or import `audit/content-gate.mjs`. Call `prePublishChecks({title, html, publishedAt, postsToday})` on the rendered HTML. Non-empty array ⇒ never `publish`. Add fixtures/tests:
- Intel Arc B580 post → must FAIL
- Good dated-price-table post → must PASS
- Text "ends November 27" in a post dated Nov 28 → must FAIL
Keep thresholds in `CONFIG`; tune only with the owner's approval.

## 6. Rollout
1. Dry-run: generate 5 posts to `draft`, owner reviews.
2. Publish ≤ 3/day for week 1, ≤ 5/day after.
3. Sale/event posts carry `expires_on`; daily job drafts expired ones.
4. Weekly: `node audit/audit-site.mjs`; CI fails if any live post is DELETE/EXPIRED.

## 7. Guardrails
- No fabricated prices, benchmarks, or hands-on/"tested" claims. "We tested" wording is allowed only if a test record exists.
- No copying outlet text; cite ≤ 2 outlets with links and add own analysis.
- Reversible changes (draft before delete); show owner any bulk action first.
- Secrets in env vars only.
