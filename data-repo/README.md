# lockin-data

Private data store for lockin. Written by the app through the GitHub contents API.

- `data/logs/YYYY-MM-DD.json`: hour logs
- `data/zetamac/YYYY-MM-DD.json`: games with every problem
- `data/leetcode.json`, `data/probability.json`, `data/outreach.json`, `data/milestones.json`, `data/reviews.json`
- `data/config.json`: the active term config, used by the weekly report for its time zone
- `reports/week-YYYY-WW.md`: written Sunday 21:00 local by `.github/workflows/weekly-report.yml`

`scripts/report.mjs` is generated from the lockin repo (`npm run build:report`). Do not edit it here.
