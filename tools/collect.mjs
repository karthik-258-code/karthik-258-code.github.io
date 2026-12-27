// Writes stats.json with today's numbers from LeetCode, CodeChef and the GitHub calendar.
// A browser is not allowed to read those three, so a scheduled job does (see .github/workflows/numbers.yml).
// A profile that does not answer keeps the numbers it had.
import fs from 'node:fs';
import profiles from './profiles.mjs';

const FILE = new URL('../stats.json', import.meta.url);
const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const res = await profiles.fetch(new Request('http://local/stats'), {}, { waitUntil() {} });
const got = await res.json();
// an answer with a hole in it is worse than an old one
const whole = v => Object.values(v).every(x => x !== null && x !== undefined && !Number.isNaN(x));
const next = { ...old };
for (const k of ['lc', 'cc', 'gh']) {
  if (got[k] && whole(got[k])) next[k] = got[k];
  else console.log(`::warning::${k} did not answer, kept the old numbers`);
}
fs.writeFileSync(FILE, JSON.stringify(next, null, 1) + '\n');
console.log('read:', Object.keys(got).join(' ') || 'nothing');
if (!Object.keys(got).length) process.exit(1);
