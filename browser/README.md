# Trade Ledger in the browser

Start with the [local walkthrough](../README.md#replay-the-sample). For Vercel, use this directory as the Vite project root with Node 24. The repository root Docker deployment serves a separate application.

Files are parsed in a worker and stably sorted by UTC close time. External Coach reviews are optional. The API key and numeric performance summaries go through the Vercel review function to the selected provider only on explicit request. Reports are explicit downloads. Multiple files in one selection are concatenated without deduplication. Dates without offsets are UTC. Use one currency per batch, one trade per row and a net P&L column for instruments with contract multipliers. The template supports price differences for simple shares. Legacy XLS, broker-specific reconstructions, saved views and persistent journals are outside this browser edition. Closing or refreshing clears the page. An authentication cookie may last up to 30 minutes. This is not secure disk erasure.

Google is optional and never stores or retrieves trades. After the domain is assigned, create a Google Web OAuth client with the exact redirect `https://YOUR-DOMAIN/api/auth/callback`. Set server-side production variables AUTH_ORIGIN (HTTPS origin with no trailing slash), GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and SESSION_SECRET (at least 32 random bytes). Redeploy. Do not use VITE_ for secrets. The sign-in control appears when the journal is empty. On other origins it explains that sign-in is unavailable and offers guest use. Signing in does not persist trades or restrict access to the public site. See the [release guide](../docs/browser-release.md) for deployment checks.

For an end-to-end check start the production preview on port 4179. From the web directory with Playwright installed, run `node scripts/check-browser-journal.mjs`. Set PREVIEW to the production HTTPS origin without a trailing slash for live checks. The script uses synthetic test data, checks storage and network activity, and never performs a real login.

## Perpetual futures executions

Use one complete, non-overlapping history for a single account with columns `id,created_at,side,instrument_type,underlying,price,qty,trade_type,status`. Use ISO timestamps with time zones, positive quantities and prices, buy/sell sides, perpetual_future instruments, trade/liquidation types and confirmed status. Select split files together. Do not mix execution files and closed trades.

The importer orders fills by time, nets quantities by underlying and counts a position from flat to flat. It assumes a flat start, no hedging, a common quote currency and linear contracts with unit multipliers. Gross estimates exclude fees and funding. For other terms or incomplete histories, export closed positions with net P&L. Coach uses the current market selection, counts liquidation executions separately from affected positions and compares groups with at least five observations each.

## Browser Coach

Open Coach to analyze the selected market and any active simulator exclusions. Report runs in a cancellable local worker. It compares setup, market, side, recorded plan adherence, closing hour (UTC), high activity days and trades following a loss. Each side needs 30 observations. The largest 100 eligible groups enter two-sided Welch comparisons with Benjamini–Hochberg adjustment. Up to six results with q below 0.05 get 1,000 seeded bootstrap resamples. Intervals assume independent trades and overlapping groups can describe the same effect. Descriptive Patterns comparisons have a lower threshold and are exploratory.

Ask the Coach routes supported questions to local calculations, including replay without longs or shorts. The separate provider review uses the tab-only key configured in Settings. Use Vercel for this feature, since a local Vite preview does not serve serverless functions. Changing the selection resets the conversation. Download review saves a plain-text summary.

## Browser reports

For stock price calculations, side determines direction and the absolute quantity determines size. A short sale of either 5 or −5 shares at 12, covered at 10 with a fee of 1, yields 9. Zero quantity fails the import. A supplied net P&L takes precedence and already includes fees.

Behavior skips date-only closes when looking for the last known result at entry. Those trades still count toward overall P&L. Daily simulator rules require both timestamps on every selected trade.

All reports use UTC and run in memory. The date range filters closing dates inclusively. Win rate excludes flat results. P&L, expectancy and total trades include them. The equity chart starts at zero. Positive starting equity enables annualized ratios based on active days. A dash denotes missing inputs or an undefined ratio.

Optional closed-trade columns include entry_time, qty, entry_price, exit_price, fees, planned_risk, r_multiple, stop_loss, account, setup, session, plan_followed and emotion. Include times in both entry_time and exit_time for behavior and daily replay. The importer derives R from P&L and positive planned risk when R is absent. For perpetual futures, quantity is the sum of opening fills. Weighted prices cover the full flat-to-flat position.

The segment table uses 95% Student t intervals and two-sided Welch tests against the remaining selection with Benjamini–Hochberg adjustment. Monte Carlo paths independently resample historical trade results. The simulator counts prior realized P&L by UTC entry day and estimates a paired bootstrap interval for the change per original trade. Neither method models market regime changes or dependence between trades. Coach describes results in closing order. The Behavior page uses entry times to exclude positions still open when a new trade began.
