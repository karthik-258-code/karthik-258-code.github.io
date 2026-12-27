// The "stats" function on Supabase. The portfolio asks it each time somebody opens the page.
// It reads LeetCode, CodeChef and GitHub, which a browser may not or cannot always read itself, and keeps each answer for five minutes.
// A profile that does not answer keeps the numbers it had. It takes no input and gives out public numbers only.
import profiles from './profiles.mjs';

const KEEP = 5 * 60e3, KEYS = ['lc', 'cc', 'gh', 'hub'];
const DB = Deno.env.get('SUPABASE_URL') + '/rest/v1/numbers', KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const HEAD = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-max-age': '86400' };
const auth = { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };
const whole = (v: any) => v && Object.values(v).every(x => x !== null && x !== undefined && !Number.isNaN(x));
const pick = (o: any, ...k: string[]) => Object.fromEntries(k.map(x => [x, o[x]]));

async function hub() {
  const ask = async (path: string) => {
    const r = await fetch('https://api.github.com/' + path, { headers: { 'user-agent': 'portfolio-stats' }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r.json();
  };
  const [repos, prs] = await Promise.all([ask('users/karthik-258-code/repos?per_page=100&sort=pushed'), ask('search/issues?q=type:pr+author:karthik-258-code&per_page=100')]);
  return {
    repos: repos.filter((r: any) => !r.fork && !r.private && !/\.github\.io$/i.test(r.name)).map((r: any) => pick(r, 'name', 'fork', 'description', 'language', 'pushed_at', 'homepage', 'topics')),
    prs: prs.items.filter((p: any) => !p.repository_url.includes('/karthik-258-code/')).map((p: any) => ({ ...pick(p, 'html_url', 'number', 'repository_url', 'state'), pull_request: pick(p.pull_request, 'merged_at') })),
  };
}

async function numbers() {
  const r = await fetch(DB + '?select=k,v,tried', { headers: auth, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`database answered ${r.status}`);
  const had = Object.fromEntries((await r.json()).map((x: any) => [x.k, x]));
  const now = Date.now(), due = KEYS.filter(k => !had[k] || now - Date.parse(had[k].tried) > KEEP);
  if (due.length) {
    const at = new Date(now).toISOString();
    // the time is written first, so a crowd arriving together does not ask the profiles all at once
    await put(due.map(k => ({ k, tried: at })));
    const got: any = {};
    await Promise.all([
      due.some(k => k !== 'hub') && profiles.fetch(new Request('http://local/stats'), {}, { waitUntil() {} }).then((a: Response) => a.json()).then((j: any) => Object.assign(got, j)),
      due.includes('hub') && hub().then(h => { got.hub = h; }).catch(e => console.error('hub', e.message)),
    ]);
    const fresh = KEYS.filter(k => whole(got[k])).map(k => ({ k, v: got[k], tried: at, read: at }));
    if (fresh.length) await put(fresh);
    for (const f of fresh) had[f.k] = f;
  }
  return Object.fromEntries(KEYS.filter(k => had[k]?.v).map(k => [k, had[k].v]));
}
async function put(rows: any[]) {
  const r = await fetch(DB + '?on_conflict=k', { method: 'POST', headers: { ...auth, prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows), signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`database answered ${r.status}`);
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: HEAD });
  if (req.method !== 'GET') return new Response('{"error":"Not found"}', { status: 404, headers: { ...HEAD, 'content-type': 'application/json' } });
  try {
    return new Response(JSON.stringify(await numbers()), { headers: { ...HEAD, 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
  } catch (e) {
    console.error((e as Error).message);
    return new Response('{"error":"Try again later"}', { status: 503, headers: { ...HEAD, 'content-type': 'application/json' } });
  }
});
