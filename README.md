# karthik-258-code.github.io

My portfolio: https://karthik-258-code.github.io/

`index.html` is the cover and the anime version, `hire/` the version for hiring, `resume.pdf` the resume. Numbers are read when the page opens:

- Codeforces ratings and solves, GitHub repositories and pull requests: straight from their public APIs.
- LeetCode, CodeChef and the GitHub activity calendar: a small Supabase function (`tools/stats.ts` with `tools/profiles.mjs`) reads them when the page is opened, at most once every five minutes. If it does not answer, the page uses `stats.json` on the `data` branch, written by a scheduled job (`.github/workflows/numbers.yml`).

- The visitor book: a Supabase database (`tools/book.sql`). Visitors can read cards and add one, nothing else. The key in the page is the public one.

If a site does not answer, the page shows the last numbers it knows.
