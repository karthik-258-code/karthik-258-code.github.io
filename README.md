# karthik-258-code.github.io

My portfolio: https://karthik-258-code.github.io/

`index.html` and `assets/` are the finished page. Numbers are read when the page opens:

- Codeforces ratings and solves, GitHub repositories and pull requests: straight from their public APIs.
- LeetCode, CodeChef and the GitHub activity calendar: from `stats.json` on the `data` branch, which a scheduled job (`.github/workflows/numbers.yml`) refreshes about every half hour.

If a site does not answer, the page shows the last numbers it knows.
