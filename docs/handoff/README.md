# potatotech.in — Gemini pipeline migration handover

**Why this exists:** Google AdSense rejected potatotech.in for "Low-value content". The current pipeline mass-produced rewritten news (235 posts, 62 of them in two days). We are migrating the post-generation pipeline to Gemini, and the migration must NOT reproduce the same output. The quality gate and prompts in this folder are the contract the new pipeline has to satisfy.

## Read in this order
1. `02-GEMINI-MIGRATION.md` — what to build/change in the pipeline (start here)
2. `01-SITE-CLEANUP-HANDOFF.md` — cleanup of the existing 235 posts + site-level fixes
3. `prompts/system-prompt.md` and `prompts/post-template.md` — drop-in prompt contract for Gemini
4. `audit/content-gate.mjs` — the rules (`prePublishChecks` = hard gate for new posts)
5. `audit/audit-site.mjs` — crawler: `node audit/audit-site.mjs` → `posts-triage.csv`
6. `data/posts-triage.csv` — triage of all 235 existing posts as of 29 Nov 2026 (DELETE 174 · EXPIRED 20 · REWORK 41)

## Definition of done
- New posts only reach `publish` if `prePublishChecks()` returns `[]`; otherwise saved as `draft` with reasons logged.
- Max 5 posts/day; no backlog bulk-publish.
- `node audit/audit-site.mjs` shows 0 live DELETE/EXPIRED posts, nav + footer link the trust pages, `/affiliate-disclosure/` returns 200.
- 3-4 weeks of steady quality publishing, then the owner requests the AdSense review (nobody else does).

## Not in this folder (you must supply)
API keys, WordPress credentials, the existing pipeline source. Never commit secrets.
