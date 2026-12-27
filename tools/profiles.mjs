// Reads the profiles a browser is not allowed to read itself. collect.mjs runs it on a schedule; it also works as a Cloudflare Worker.
// GET /stats answers with the numbers for LeetCode, CodeChef and the GitHub calendar. A profile that fails is left out, and the page keeps its saved numbers for it.
const LC = 'karthikxo', CC = 'karthik_zero', GH = 'karthik-258-code';
const AGENT = { 'user-agent': 'Mozilla/5.0 (compatible; portfolio-stats)' };
const DAY = 864e5, today = () => Math.floor(Date.now() / DAY);
const inYear = d => { const n = today() - d; return n >= 0 && n < 365; };
const get = async (url, init = {}) => {
  const r = await fetch(url, { ...init, headers: { ...AGENT, ...init.headers }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r;
};

async function leetcode() {
  const query = `query($u:String!){matchedUser(username:$u){userCalendar{submissionCalendar} submitStats{acSubmissionNum{difficulty count submissions} totalSubmissionNum{difficulty submissions}}}
    userContestRanking(username:$u){rating topPercentage attendedContestsCount badge{name}} userContestRankingHistory(username:$u){attended rating contest{startTime}}}`;
  const r = await get('https://leetcode.com/graphql', { method: 'POST', headers: { 'content-type': 'application/json', referer: `https://leetcode.com/${LC}` }, body: JSON.stringify({ query, variables: { u: LC } }) });
  const { matchedUser: m, userContestRanking: c, userContestRankingHistory: h } = (await r.json()).data;
  const ac = Object.fromEntries(m.submitStats.acSubmissionNum.map(x => [x.difficulty, x]));
  const cal = Object.entries(JSON.parse(m.userCalendar.submissionCalendar));
  return {
    solved: ac.All.count, ac: ac.All.submissions, hard: ac.Hard.count,
    total: m.submitStats.totalSubmissionNum.find(x => x.difficulty === 'All').submissions,
    days: cal.filter(([t, n]) => n && inYear(Math.floor(t / 86400))).length,
    rating: Math.round(c.rating), top: c.topPercentage, contests: c.attendedContestsCount, badge: c.badge?.name || '',
    peak: Math.round(Math.max(...h.filter(x => x.attended).map(x => x.rating))),
    // the rating after each contest, with its day
    line: h.filter(x => x.attended).map(x => [Math.floor(x.contest.startTime / 86400), Math.round(x.rating)]),
  };
}

async function codechef() {
  const h = await (await get(`https://www.codechef.com/users/${CC}`)).text();
  const num = re => { const m = re.exec(h); if (!m) throw new Error('CodeChef changed its page'); return Number(m[1]); };
  const rated = JSON.parse(/all_rating\s*=\s*(\[.*?\]);/s.exec(h)[1]);
  const cal = JSON.parse(/userDailySubmissionsStats\s*=\s*(\[.*?\]);/s.exec(h)[1]);
  const best = rated.reduce((a, b) => (Number(b.rank) < Number(a.rank) ? b : a));
  return {
    solved: num(/Total Problems Solved:\s*(\d+)/), rating: num(/rating-number">\s*(\d+)/), peak: num(/Highest Rating\s*(\d+)/),
    entered: num(/Contests Participated:?\s*(?:<[^>]+>)?\s*(\d+)/), contests: rated.length,
    days: cal.filter(x => { const [y, m, d] = x.date.split('-').map(Number); return x.value && inYear(Date.UTC(y, m - 1, d) / DAY); }).length,
    line: rated.map(x => [Date.UTC(x.getyear, x.getmonth - 1, x.getday) / DAY, Number(x.rating)]),
    place: Number(best.rank), placeIn: best.name.replace(' (Rated)', ''),
  };
}

async function github() {
  const h = await (await get(`https://github.com/users/${GH}/contributions`)).text();
  const day = {};
  for (const [tag] of h.matchAll(/<td[^>]*data-date=[^>]*>/g)) day[/\bid="([^"]+)"/.exec(tag)[1]] = Date.parse(/data-date="([^"]+)"/.exec(tag)[1]) / DAY;
  let days = 0, recent = 0;
  for (const [, id, n] of h.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>(\d+) contribution/g)) {
    if (inYear(day[id])) days++;
    if (today() - day[id] >= 0 && today() - day[id] < 90) recent += Number(n);
  }
  if (!Object.keys(day).length) throw new Error('GitHub changed its page');
  return { days, recent };
}

export default {
  async fetch(req, env, ctx) {
    const head = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (req.method !== 'GET' || new URL(req.url).pathname !== '/stats') return new Response('{"error":"Not found"}', { status: 404, headers: head });
    // a crowd arriving in the same minute shares one answer, so the profiles are not hammered
    const store = globalThis.caches?.default, hit = await store?.match(req.url);
    if (hit) return hit;
    const out = {};
    await Promise.all(Object.entries({ lc: leetcode, cc: codechef, gh: github }).map(async ([k, f]) => { try { out[k] = await f(); } catch (e) { console.error(k, e.message); } }));
    const res = new Response(JSON.stringify(out), { headers: { ...head, 'cache-control': `public, max-age=${Object.keys(out).length === 3 ? 60 : 5}` } });
    if (store) ctx.waitUntil(store.put(req.url, res.clone()));
    return res;
  },
};
