// node scripts/vtt-to-txt.js <in.vtt> <out.txt>  — collapses YouTube auto-caption VTT into plain text
const fs = require('fs');
const [i, o] = process.argv.slice(2);
const seen = new Set(); const out = [];
for (const line of fs.readFileSync(i, 'utf8').split(/\r?\n/)) {
  if (!line.trim() || /^(WEBVTT|Kind:|Language:|NOTE)/.test(line) || /-->/.test(line)) continue;
  const t = line.replace(/<[^>]+>/g, '').trim();
  if (t && !seen.has(t)) { seen.add(t); out.push(t); }
}
fs.writeFileSync(o, out.join(' '));
