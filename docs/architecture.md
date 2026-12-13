# Architecture

```mermaid
flowchart LR
  Browser["React + TypeScript PWA<br/>127.0.0.1:5173"] -->|"JSON and Coach stream"| API["FastAPI service<br/>127.0.0.1:8000"]
  API --> Gate["Public session gate"] --> Google["Google OIDC"]
  Ingest --> Worker["Restricted worker"] --> Stage["Private JSON rows"]
  DB --> Upgrades["Version history and snapshots"]
  API --> Ingest["Content-based ingestion<br/>profile, infer, map, validate"]
  Ingest --> ImportReview["Import review<br/>roles, confidence, capabilities"]
  ImportReview --> Browser
  Ingest --> Raw["Parsed source rows<br/>Parquet on local disk"]
  Ingest --> DB[("Canonical trades<br/>DuckDB and allow-listed views")]
  DB --> Metrics["Deterministic metrics<br/>statistics and simulations"]
  Metrics --> Coach["Rules-based Coach<br/>evidence and report"]
  Coach --> AI["Optional AI explanation<br/>tool-backed number check"]
  AI -->|"only after consent"| Providers["Configured cloud providers"]
  Keychain["OS keychain"] --> AI
  AI --> Browser
  API --> TradeExport["Trades and segments CSV"]
  Coach --> ReportExport["Coach report CSV, Markdown, HTML"]
  API --> Activity["Activity and availability<br/>even without P&L"]
  API --> ZipExport["Full local ZIP export"]
  Raw --> ZipExport
  DB --> ZipExport
  ReportExport --> Browser
  Browser -->|"print HTML to PDF"| Print["Browser print dialog"]
```

## Boundaries

- The browser talks to a FastAPI process on `127.0.0.1`. Default CORS allows the local Vite origins.
- The API stores parsed rows and DuckDB on its host. A public deployment receives uploads over HTTPS.
- Deterministic Python code owns parsing, normalization, arithmetic, confidence intervals, simulations, and report evidence.
- Import inference uses file structure and content; broker layouts are optional hints. Missing financial values remain unavailable rather than being represented as zero.
- An optional Coach can call seven typed read tools (`get_metrics`, `compare_segments`, `find_leaks`, `find_strengths`, `get_trade`, `list_trades`, `simulate_rule`) to explain tool results. It never becomes the source of a number; unsupported figures are withheld.
- Provider keys are stored in the OS keychain. External model calls require explicit consent; aggregate-only data is the default.
- CSV cells are neutralized after serialization, including negative numeric-looking cells. JSON numeric values stay numeric.
- ZIP exports are assembled locally and contain the selected data and parsed rows.
- The current provider catalog has no Ollama adapter. Installing Ollama does not connect it to this build.
- Coach tools use typed arguments against application-owned queries. Journal field edits run through explicit user actions in the web app.

## Frontend shell

The React shell owns navigation, filters, the Coach toggle, and the social footer. CSS handles the wordmark, liquid click effects, and social flips. A viewport-level portal renders the decorative cursor and Canvas trail above both the shell and the Coach drawer. The shader and charts stay separate from the shell animation code. See the [accessibility notes](accessibility.md).

## Design decisions

These decisions describe the current design. The original proposals and alternatives are preserved in Git through commit 31170f6.

| Record | Decision and reason |
| --- | --- |
| 01 | Keep the journal local by default. DuckDB stores normalized records. Discard raw uploads after staging. Export a backup before changing machines. |
| 02 | Compute results in application code. AI explanations are optional. |
| 03 | Keep the web app and API together with pnpm and uv lockfiles so contract changes can be checked together. |
| 04 | Keep the synthetic 100k trade fixture and manifest for repeatable benchmarks. |
| 05 | Use ECharts for interactive dashboard charts. |
| 06 | Virtualize trade rows with TanStack Virtual and plain columns to bound DOM size. |
| 07 | Use browser animation APIs and honor reduced motion. |
| 08 | Render the calendar and heatmap with CSS grids so individual cells remain accessible. |
| 09 | The [provider catalog](../api/src/trade_ledger/llm/providers.py) lists supported services. Ollama remains planned. |
| 10 | Keep provider credentials in the OS keychain or in memory for temporary sessions. Keep keys out of exports. |
| 11 | Check AI figures against tool results from the same turn. |
| 12 | Control false discoveries across Coach comparisons. See the statistical decision below. |
| 13 | Use browser printing for PDF output to avoid a server-side rendering service. |
| 14 | Detect trade formats by content and require preview and confirmation before committing records. |
| 15 | Bind the first verified, allowed Google subject to one journal. No multi-user separation is provided. |
| 16 | Parse uploads in a constrained worker and use the internal container network for deployment isolation. |
| 17 | Version database changes and test replay and rollback before upgrades. |

## Coach statistics

Testing many slices of a small trading journal can surface chance differences as apparent strengths or leaks.

The Coach requires minimum sample sizes for a slice and its comparison group, adjusts the Coach comparison family with Benjamini–Hochberg, and reserves high confidence for sufficiently large samples with an interval excluding zero and a small adjusted q-value. Low-confidence slices are not ranked as findings.

- Findings are evidence triage, not proof of a durable trading edge.
- “No finding cleared the filter” means no result met the configured evidence rules; it does not prove that no effect exists.
