# Sparkland performance harness

This tooling keeps local measurements separate from deployment checks and production user data. It does not change storefront code or simulate infrastructure the project has not confirmed.

## Requirements and safe start

- Windows PowerShell 5.1 or later, Git, PHP 8.4, Node, project dependencies, built `public/build/manifest.json`, real Chrome, and the existing isolated `database/visual-qa.sqlite`. PHP 8.4 must be on `PATH`, or provide `-PhpPath`.
- Run `scripts/perf/run-local.ps1` from this worktree. Supply a free port explicitly; the helper never picks another port or targets a default URL.
- The helper requires branch `perf/retroactive-remediation`, checks Git root/HEAD and the existing isolated database, rejects changes outside `scripts/perf`, and requires `public/hot` to be absent. The requested port must be explicit and free; it never picks another port or reuses an existing listener.
- Detached checkouts are refused because branch identity is part of the run proof. Use an isolated clone with branch `perf/retroactive-remediation` at the exact audited HEAD when another worktree owns that branch.
- PHP/Vite servers from another identifiable worktree and another port are recorded as `SAFE_ISOLATED_HOST_CONTENTION` only when the configured database is also known to be separate from the audit Visual-QA database. By default Gate-A harness validation may continue, but evidence marks the run invalid for relative comparison and final controlled benchmarking. Those comparisons require a sufficiently quiescent host; use `-RequireQuiescentHost` for final controlled local benchmarks. An unidentified PHP/Node/Sparkland server, unresolved/shared server database identity, a server on the requested port, or a server claiming the audit worktree remains a hard failure. Non-target sockets whose PID is absent from the process snapshot are kept as unresolved diagnostics; they are not labeled unrelated unless optional `netstat -b` evidence identifies the owner as Windows `System`. If later evidence ties an unresolved socket to a relevant runtime, it becomes a hard conflict. No unrelated process is stopped.
- For a PHP server, database identity is read from that worktree's local `.env` without printing credentials. A missing/ambiguous `.env`, `DB_URL`, unknown driver, or SQLite path resolving to the audit database is a hard conflict. Worktree roots and existing path links are resolved before comparing checkout/database identities; relative router paths are never guessed into an owning worktree.
- It sets process-only `APP_ENV=production`, `APP_DEBUG=false`, `APP_URL`, SQLite database, file session/cache, and synchronous queue values. The worktree `.env` and canonical project database are not modified. PHP's built-in server remains a **LOCAL LAB** and is not deployment-equivalent.
- Evidence defaults to the operating system temporary directory under `sparkland-perf-evidence`. Set `SPARKLAND_PERF_EVIDENCE_DIR` to choose another directory outside this worktree. Logs and JSON evidence stay outside Vite-watched paths.

Example:

```powershell
.\scripts\perf\run-local.ps1 -Port 8137 -Routes home,shop -Profile unthrottled -Viewport mobile -CacheMode cold-document -Runs 3
.\scripts\perf\run-local.ps1 -Port 8137 -Flow home-shop -Profile desktop -Viewport desktop -CacheMode warm-inertia
.\scripts\perf\run-local.ps1 -Port 8137 -Routes checkout -Profile mobile -Viewport mobile -CacheMode hard-refresh
# Add -RequireQuiescentHost for controlled final local comparisons.
```

An identifiable server from another worktree with a known non-shared database is reported as host contention; Gate-A harness checks may run on a separate free port, while evidence is marked invalid for comparisons. A process on the requested port, a server tied to the audit checkout, an unidentified Sparkland server, unresolved/shared server database identity, or an audit-worktree `public/hot` file stops the run. A proven unrelated OS listener is recorded separately as `UNRELATED_SYSTEM_LISTENER` and does not count as Sparkland contention; an unclassified non-target socket is recorded separately without claiming it is a System process. It remains diagnostic only while it is not connected to the requested port, audit checkout, Sparkland runtime, or a shared resource. Do not terminate processes based only on their port or name. Relative comparison and final controlled benchmarking require a quiescent host; strict mode refuses identified Sparkland contention.

## Browser method

The runner has no implicit base URL. The local wrapper supplies an explicit loopback URL and a short-lived proof containing worktree, branch, HEAD, PHP 8.4 identity, port, listening PID, and listener command line. The wrapper proves the listener is a descendant of its PHP launcher and that the PHP executable, host/port, and Laravel router path match this worktree; the runner rechecks Git identity, PID liveness, command-line root/port, and PID ownership of the port. It also verifies the responding page uses `/build/assets/` and contains no Vite HMR client.

Viewports use DPR 1:

| Profile | Download | Upload | RTT | CPU |
|---|---:|---:|---:|---:|
| `unthrottled` | host | host | host | 1× |
| `desktop` | 50 Mbps | 10 Mbps | 20 ms | 1× |
| `mobile` | 8 Mbps | 1 Mbps | 100 ms | 2× |

The desktop/mobile network and CPU values are synthetic lab assumptions, not representative user guarantees. Viewports are mobile 390×844 and desktop 1440×1200.

Cache modes are separate:

- `cold-document`: new isolated browser context, normal browser cache enabled, reported as **COLD BROWSER CACHE**. It does not mean a cold Laravel process, database, or operating-system cache.
- `warm-inertia`: same browser context; clicks an actual storefront link, requires `X-Inertia: true`, and rejects document navigation. Supported flows: `home-shop`, `shop-pdp`, `collections-detail`.
- `hard-refresh`: loads the selected route, then uses Chrome DevTools Protocol `Page.reload(ignoreCache: true)`. Results are labeled HARD REFRESH and are not mixed with cold-document runs.

Select only the needed routes: `home`, `shop`, `collections`, `pdp`, `bag`, `checkout`. Their risk labels are cinematic/media, catalog/images, editorial/scroll, gallery/commerce, commerce/API, and form/JS/API. No full route/profile Cartesian matrix runs unless requested.

## Evidence and metrics

Run the focused PowerShell process-policy checks with `./scripts/perf/test-process-policy.ps1` before changing safety logic.

Each JSON file has `schemaVersion: 1`, a generation timestamp, Git root/branch/HEAD, environment, URL, Chrome version, viewport, profile assumptions, route/risk, cache mode, navigation timing/protocol, FCP, single-run lab LCP when document measurement is applicable, CLS, script/image transfer bytes, resource timings and transfer sizes, CDP scripting/task/layout metrics when exposed, long tasks, Cart/Quote request timings, response status and compression/cache headers, Chrome cache events, console messages, failed requests, and 4xx/5xx responses. It also records `hostQuiescence`, each competing process with PID/port/type/worktree/configured database identity/classification, `unrelatedSystemListeners` (authoritative OS owner evidence), unresolved non-target socket diagnostics, and validity for harness checks, relative local comparison, and final controlled benchmark. Transfer size (headers plus transmitted body), encoded body bytes, and decoded body bytes are kept separate; a zero transfer remains zero and is not summed as a full resource transfer. Cache status is attached when Chrome exposes it, otherwise cache-vs-local-source reason remains unknown. Unsupported values are `null` or omitted; they are not estimated. Warm Inertia does not claim a route-specific LCP. Lighthouse TBT is not INP. Local interaction timing is not labelled INP.

Example (values abbreviated):

```json
{"schemaVersion":1,"generatedAt":"…","environment":"LOCAL LAB — NOT VALID FOR PRODUCTION BACKEND CLAIMS","worktree":"…","branch":"…","head":"…","baseUrl":"http://127.0.0.1:8137","runtime":{"serverModel":"PHP built-in server","phpVersion":"8.4.x","databasePath":"…"},"mode":"cold-document","records":[{"timestamp":"…","route":"/","routeRisk":"cinematic/media","cacheMode":"COLD BROWSER CACHE — FRESH CONTEXT / NORMAL HTTP CACHE ENABLED","documentTiming":{"protocol":"http/1.1","transferBytes":0,"encodedBodyBytes":0,"decodedBodyBytes":0},"fcpMs":null,"lcpMs":null,"lcpClassification":"single-run lab observation; not production p75","cls":null,"scriptTransferBytes":0,"imageTransferBytes":0,"transferSizeSemantics":"headers plus transferred body; encoded and decoded body sizes reported separately","cartQuoteRequests":[],"responses":[],"consoleMessages":[],"failedRequests":[]}],"cautions":["LOCAL LAB — NOT VALID FOR PRODUCTION BACKEND CLAIMS","INP <= 200ms remains PRODUCTION RUM REQUIRED; Lighthouse TBT is not INP."]}
```

For fingerprinted `/build/assets/` responses, each response records whether `Cache-Control` includes `immutable`; a missing value is an observation only. HTML and personalized/session responses, including fetch/XHR Inertia responses, are observed only; the harness does not prescribe or modify cache headers. Compression is reported from actual `Content-Encoding`, `Vary`, `Cache-Control`, `ETag`, and `Last-Modified` response headers; a local PHP built-in server may serve no compressed responses.

`LOCAL LAB — NOT VALID FOR PRODUCTION BACKEND CLAIMS` applies to all wrapper runs. Local runs can compare bundle composition, relative JavaScript execution, image selection, cinematic scheduling, layout, and visual behavior. They cannot establish production TTFB, Cart/Checkout readiness, queueing, concurrency, database locking, or user-perceived backend latency.

## Pre-production

Pre-production is required for deployment-representative HTTP compression and caching, deployment web-server timing, database/cache/session behavior, meaningful Cart/Checkout readiness comparisons, and deployment-like LCP/TTFB lab evidence. These conclusions still require the compared stack to match production; this repository does not guess that stack.

The same browser runner can target a future deployment using HTTPS and an explicit deployment identity header. Supply the expected deployed commit, and configure the server to return it on document and Inertia responses:

```text
node scripts/perf/measure.mjs --environment pre-production --base-url https://staging.example --expected-deployment <commit-sha> --routes home,shop --profile mobile --viewport mobile --cache-mode cold-document --runs 3
```

The default identity header is `X-Deployment-Commit`; override with `--deployment-header` only if the deployment has an established alternative. The runner fails if identity does not match. Pre-production backend conclusions are deployment-equivalent only when web server, database, cache/session drivers, workers, and process model match production. This repository does not assert which deployment stack exists.

Lighthouse CLI and module are currently unavailable in this checkout. No dependency was added or installed. If adopted later, use an explicitly pinned Lighthouse version and report its version, Chrome version, exact URL, profile, and cache mode for each run. Lighthouse FCP/LCP/CLS/TBT are **LAB metrics**. A local Lighthouse score does not prove production compliance.

## Production RUM

Only production field monitoring can establish real p75 LCP, INP, CLS distribution, and geographic/device/user variability. Targets are LCP ≤ 2.5 s, INP ≤ 200 ms (PRODUCTION RUM REQUIRED), CLS ≤ 0.1, and Lighthouse Mobile ≥ 90 where reasonably achievable. Do not present local PHP built-in-server results or a Lighthouse pass as production compliance.

## Follow-up

`FOLLOW-UP FINDING — OVERSIZED SHARED FAVICON ASSET`

The roughly 292 KB favicon is measured only as a transfer/cache observation. PERF-08 does not replace or regenerate it.
