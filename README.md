# Flow Ledger

One-page FII, DII and shareholding analytics dashboard: top 10 movers, combinations, sector heatmap, flows.

**This repository holds code only.** Never commit a data file or token here: the site is public,
and Upstox does not allow its market data to be shown to others.

## Turn the site on
Settings → Pages → Source: *Deploy from a branch* → `main`, `/ (root)` → Save.

## Load your data
Tap **Data**, then either:
- **Sync:** create a GitHub *fine-grained* token limited to `fii-tracker-data` with
  *Contents: Read-only*, paste it in the app, and tap *Save and sync*; or
- **File:** download `data/tracker.json` from the private repo and choose it in the app.

The sample data in the app is made up.
