# Vitals.AI

Privacy-first health analytics dashboard with a tool-calling health agent.

- **Live site:** [https://mangeshraut712.github.io/Vitals.AI/](https://mangeshraut712.github.io/Vitals.AI/)
- **Repo:** [github.com/mangeshraut712/Vitals.AI](https://github.com/mangeshraut712/Vitals.AI)
- **Agent UI:** [/tools/agent](https://mangeshraut712.github.io/Vitals.AI/tools/agent/)

[![CI](https://github.com/mangeshraut712/Vitals.AI/actions/workflows/ci.yml/badge.svg)](https://github.com/mangeshraut712/Vitals.AI/actions/workflows/ci.yml)
[![GitHub Pages](https://github.com/mangeshraut712/Vitals.AI/actions/workflows/pages.yml/badge.svg)](https://github.com/mangeshraut712/Vitals.AI/actions/workflows/pages.yml)

Start with the sample week and follow a metric to its data source. Keep personal records in your local installation.

[Architecture](docs/ARCHITECTURE.md) · [Biomarker reference](docs/BIOMARKER_REFERENCE.md) · [Sample data](data) · [All guides](docs/README.md)

## Screenshots

Unframed capture of the [live demo](https://mangeshraut712.github.io/Vitals.AI/) home page, taken with headless Chromium on 22 October 2026:

<p align="center"><img src="docs/screenshots/live-home.webp" alt="Vitals.AI live demo home page" width="720" /></p>

Framed captures of the live app (current UI). Home and data sources are empty until you sync local files. The agent slide uses the public sample panel, not personal labs.

<div align="center">

<img src="docs/screenshots/01-home.webp" alt="Vitals.AI home dashboard with no labs synced" width="720" />

<img src="docs/screenshots/02-agent.webp" alt="Health agent CRP lookup on the public sample panel" width="720" />

<img src="docs/screenshots/03-experience.webp" alt="Experience page describing the health operating system" width="720" />

<img src="docs/screenshots/04-data-sources.webp" alt="Data sources empty state — files stay on disk" width="720" />

</div>

## What this is

Vitals.AI parses local lab PDFs, DEXA scans, and wearable exports, then renders biomarkers, PhenoAge, body composition, and a 3D digital twin. The **health agent** is the September 2026 showcase surface: AI SDK tool calling, streamed answers, and json-render cards for tool results.

The public GitHub Pages build is a **static export**. Chat APIs do not run there. The agent page still demonstrates the three tools against a bundled sample panel. For live OpenRouter streaming against your own `/data` files, run the Next.js server locally.

## Agent tools

| Tool | What it does |
|------|----------------|
| `lookupBiomarker` | Resolves a lab marker (or `summary`) against longevity ranges; empty if no labs |
| `getRecoverySnapshot` | 7-day HRV / sleep / RHR / recovery / steps; empty if no wearables |
| `getHealthScorecard` | Composite score + Levine PhenoAge delta |

On Pages, a deterministic router selects tools. Locally, with `OPENROUTER_API_KEY`, `streamText` can choose the same tools through the AI SDK.

## Quick start

Requires **Node 22+**.

```bash
git clone https://github.com/mangeshraut712/Vitals.AI.git
cd Vitals.AI
npm ci
cp .env.example .env.local   # add OPENROUTER_API_KEY for live model streaming
npm run dev
```

Fitbit, Google Fit, Samsung Health and standalone activity CSV imports accept large sample files without manual splitting. The importer still reads each file into memory. For Samsung Health, the last valid daily step total wins. An empty or malformed cell leaves the previous count intact, and a recorded zero replaces it.

Withings sync combines weight, sleep and activity CSVs in the same export folder. Rows that overlap across files are kept up to the highest repeat count in any single file. Separate timestamps remain distinct even on the same day.

WHOOP sync combines split cycle, sleep, workout and journal CSVs in the same folder. Identical parsed records in overlapping files count only as often as they occur in a single file with the most copies. Records with different values stay separate, even if they share a start time.

Keep monthly Oura exports together in the same folder. Sync combines the files and skips JSON rows without a date in the expected format. Heart rate rows use `timestamp`. Other Oura records use `day`. When sleep rows overlap, missing fields leave earlier readings intact. Daily sleep scores take precedence over session efficiency.

Open http://localhost:3000 and `/tools/agent`. Put files under `/data` (Bloodwork, Body Scan, Activity) and click **Sync Data**.

Google Fit imports combine partial daily summaries by date. The last valid step total wins, including an explicit zero. A recorded minimum heart rate takes priority over an average from another row. Sleep totals exclude awake intervals and round to tenths of an hour after adding the day’s segments.

Fitbit imports keep each sample on its local calendar day. Invalid dates and malformed timestamps are excluded from the date range and daily totals. Missing readings do not replace valid readings from the same day. When an array contains entries other than JSON objects, the importer warns once per affected file with the number skipped.

Withings imports use the local calendar day from a valid date or timestamp. Whitespace, booleans and non-finite values count as missing readings. A recorded zero is preserved.

Place a Withings activity CSV or daily calorie aggregate in `data/Activity/Withings` or one export folder directly inside it. Sync also checks the project’s root-level `withings data` folder. It uses standalone files only when no other tracker export is active and prefers activity files over calorie-only exports. Calorie-only records stay in the raw import and do not create daily step summaries.

Place WHOOP CSVs directly in `data/Activity/Whoop` or in one export folder inside it. Sync prefers cycle or sleep exports and keeps the nested folder when both have equal priority. A workout or journal export takes priority over standalone Withings files but yields to a full tracker export.

Apple Health imports validate timestamps and numeric quantities before including readings in daily totals. They keep the local calendar date from the export and count overlapping asleep intervals only once. Each interval adds any new minutes to the date it started in the export.

## Evals and smoke

CI (`validate` + `smoke`) does not call paid APIs. Evals mock the model and use fixtures.

```bash
npm run test            # Vitest, including evals
npm run test:evals      # tool selection + structured-output evals only
npm run test:e2e:smoke  # Pages export → homepage + /tools/agent tool path
npm run test:e2e        # broader Playwright against `next start` (local)
```

`test:e2e:smoke` runs `build:pages` unless `out/` already exists and `E2E_SKIP_BUILD=1`.

## Observability

Agent and tool calls use OpenTelemetry API spans. The SDK is off until you enable it.

```bash
# Console exporter
OTEL_ENABLED=1 npm run dev

# OTLP HTTP (Jaeger / collector on :4318)
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 npm run dev
```

`src/instrumentation.ts` registers the Node tracer provider. AI SDK `experimental_telemetry` is enabled when tracing is on. No traces leave the machine unless you set an OTLP endpoint.

## Architecture

```
Browser UI ──► /tools/agent (stream + json-render tool cards)
                 │
                 ├─ GitHub Pages: deterministic tools on DEMO_HEALTH_SNAPSHOT
                 └─ Local Node:  /api/chat
                                  ├─ HealthDataStore (/data parsers + cache)
                                  ├─ AI SDK tools (lookup / recovery / scorecard)
                                  └─ OpenRouter streamText (optional key)
OTel spans wrap agent + tool execute. Evals mock generateObject / tool calls.
```

Static hosting is GitHub Pages only (`basePath` `/Vitals.AI`). Do not treat `/api/*` as part of the public site.

```bash
npm run build:pages
node scripts/serve-pages.mjs
# http://127.0.0.1:4173/Vitals.AI/
```

Workflow: `.github/workflows/pages.yml` publishes `out/` from `main`.

## Stack

Next.js 16, React 19, TypeScript 5.9 strict, Node 22, AI SDK (`ai` + `@ai-sdk/openai`), json-render, Zod, Vitest, Playwright, OpenTelemetry.

## Privacy

Health files stay in `/data`. Pages deploys an empty data tree plus a **public sample** used only by the agent demo. Do not commit real labs. External calls happen only when you set an API key (OpenRouter) or an OTLP endpoint.

## More

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [SECURITY.md](SECURITY.md)
- MIT [LICENSE](LICENSE)

## Temporary page counts

From 6 December 2026 at 16:30 UTC until 5 January 2027 at 16:30 UTC, the GitHub Pages site counts visible page loads. It sends only a fixed site code to Supabase, without cookies, referrer, page URL or app content. The database keeps daily totals. Hosting providers may process standard network metadata. Do Not Track and Global Privacy Control opt out.

[Repository guide](REPOSITORY_GUIDE.md) · [Contributing](CONTRIBUTING.md) · [Agent instructions](AGENTS.md)
