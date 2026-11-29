# HTML render template (done in code, not by the model)

Render order for every post — this guarantees the gate's required elements always exist:

1. `<p><em>Disclosure: this post contains affiliate links. As an Amazon Associate we earn from qualifying purchases, at no extra cost to you.</em></p>`  (only if any affiliate link is present — but always safe to include)
2. `<p><em>Last updated: {last_updated}</em></p>`
3. Intro paragraph (first section of `sections`)
4. `<h2>Price in India (checked {checked_on})</h2>` + `<table>` built from `price_table` (store, product, ₹ price, checked date, link). Omit only for non-price post types.
5. Remaining `sections` as `<h2>` + html
6. `<h2>Our take</h2>` — `our_take.verdict` then `<ul>` of `our_take.reasons`
7. `<h2>Sources</h2>` — `sources` (max 2) as links
8. Author byline + link to `/editorial-policy/`

Required by `prePublishChecks`: ≥1 table and ≥5 `₹` mentions for price/deal/best/vs posts; "Last updated"; "Our take"; disclosure when affiliate links exist; no stale "ends <past date>" text.
