# Flow Ledger

Mobile-first dashboard for FII/DII flows and NSE stock-wise shareholding.

**This repository holds code only.** Never commit a data file or token here: the site is public,
and Upstox does not allow its market data to be shown to others.

## Turn the site on
Settings → Pages → Source: *Deploy from a branch* → `main`, `/ (root)` → Save.

## Load your data
Data tab, either:
- **Sync:** create a GitHub *fine-grained* token limited to `fii-tracker-data` with
  *Contents: Read-only*, paste it in the app, and tap *Save and sync*; or
- **File:** download `data/tracker.json` from the private repo and choose it in the app.

The sample data in the app is made up.
