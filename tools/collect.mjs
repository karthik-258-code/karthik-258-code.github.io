// Writes stats.json with today's numbers from LeetCode, CodeChef and the GitHub calendar.
// A browser is not allowed to read those three, so a scheduled job does (see .github/workflows/numbers.yml).
// It also keeps the repositories and pull requests: the page asks GitHub itself, but GitHub answers only 60 times an hour per address.
// A profile that does not answer keeps the numbers it had.
import fs from 'node:fs';
import profiles from './profiles.mjs';

const FILE = process.argv[2] || 'stats.json';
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
const pick = (o, ...k) => Object.fromEntries(k.map(x => [x, o[x]]));
const ask = async path => {
  const r = await fetch('https://api.github.com/' + path, { headers: process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  return r.json();
};
try {
  const [repos, prs] = await Promise.all([ask('users/karthik-258-code/repos?per_page=100&sort=pushed'), ask('search/issues?q=type:pr+author:karthik-258-code&per_page=100')]);
  next.hub = {
    repos: repos.filter(r => !r.fork && !r.private && !/\.github\.io$/i.test(r.name)).map(r => pick(r, 'name', 'fork', 'description', 'language', 'pushed_at', 'homepage', 'topics')),
    prs: prs.items.filter(p => !p.repository_url.includes('/karthik-258-code/')).map(p => ({ ...pick(p, 'html_url', 'number', 'repository_url', 'state'), pull_request: pick(p.pull_request, 'merged_at') })),
  };
} catch (e) { console.log(`::warning::${e.message}, kept the old projects`); }
// a free database falls asleep after a week without visitors: one small read keeps the visitor book awake
if (process.env.BOOK_URL) {
  try {
    const r = await fetch(`${process.env.BOOK_URL}/rest/v1/cards?select=id&limit=1`, { headers: { apikey: process.env.BOOK_KEY }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`answered ${r.status}`);
    console.log('visitor book: awake');
  } catch (e) { console.log(`::warning::visitor book ${e.message}`); }
}
fs.writeFileSync(FILE, JSON.stringify(next, null, 1) + '\n');
console.log('read:', Object.keys(got).join(' ') || 'nothing');
if (!Object.keys(got).length) process.exit(1);
