#!/usr/bin/env node
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const ROUTES = {
  home: { path: "/", risk: "cinematic/media" },
  shop: { path: "/shop", risk: "catalog/images" },
  collections: { path: "/collections", risk: "editorial/scroll" },
  pdp: { path: "/products/axis-01", risk: "gallery/commerce" },
  bag: { path: "/bag", risk: "commerce/API" },
  checkout: { path: "/checkout", risk: "form/JS/API" },
};

const PROFILES = {
  unthrottled: { label: "UNTHROTTLED LOCAL-LAB", downloadBps: null, uploadBps: null, latencyMs: null, cpuSlowdown: 1 },
  desktop: { label: "SYNTHETIC DESKTOP BROADBAND", downloadBps: 50_000_000 / 8, uploadBps: 10_000_000 / 8, latencyMs: 20, cpuSlowdown: 1 },
  mobile: { label: "SYNTHETIC CONSTRAINED MOBILE", downloadBps: 8_000_000 / 8, uploadBps: 1_000_000 / 8, latencyMs: 100, cpuSlowdown: 2 },
};

const VIEWPORTS = {
  mobile: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true },
  desktop: { width: 1440, height: 1200, deviceScaleFactor: 1, isMobile: false },
};

const WARM_FLOWS = {
  "home-shop": { from: "/", target: "/shop", href: "/shop", navLabel: "Shop" },
  "shop-pdp": { from: "/shop", target: "/products/axis-01", hrefPrefix: "/products/" },
  "collections-detail": { from: "/collections", targetPrefix: "/collections/", hrefPrefix: "/collections/", exclude: "/collections" },
};

function createMeasurementPhase(id, name) {
  return {
    id,
    name,
    apiRequests: new Map(),
    completedApiRequests: [],
    responseTasks: [],
    responses: [],
    badResponses: [],
    failedRequests: [],
    crossPhaseRequestFailures: [],
    cacheByUrl: new Map(),
    documentNavigations: 0,
  };
}

function createRequestPhaseTracker(initialPhase) {
  let nextId = 0;
  let activePhase = createMeasurementPhase(nextId++, initialPhase);
  const requestOwners = new WeakMap();

  return {
    get current() { return activePhase; },
    begin(name) {
      activePhase = createMeasurementPhase(nextId++, name);
      return activePhase;
    },
    requestStarted(request) {
      requestOwners.set(request, activePhase);
      if (request.resourceType?.() === "document") activePhase.documentNavigations += 1;
      return activePhase;
    },
    ownerOf(request) {
      return requestOwners.get(request) || null;
    },
    requestFailed(request, failure) {
      const owner = requestOwners.get(request);
      const event = {
        url: request.url(),
        method: request.method(),
        failure: failure || null,
        originatingPhase: owner?.name || null,
        currentPhase: activePhase.name,
        excludedFromActiveSampleValidity: Boolean(owner && owner.id !== activePhase.id),
      };

      if (!owner) {
        event.attribution = "unknown; conservatively counted in active phase";
        activePhase.failedRequests.push(event);
      } else if (owner.id === activePhase.id) {
        event.attribution = "active phase";
        owner.failedRequests.push(event);
      } else {
        event.attribution = "cross-phase teardown diagnostic";
        activePhase.crossPhaseRequestFailures.push(event);
      }

      return { owner, event };
    },
  };
}

function phaseForRequest(requestPhases, request) {
  return requestPhases.ownerOf(request) || requestPhases.current;
}

function recordApiRequestFinished(requestPhases, request) {
  const phase = requestPhases.ownerOf(request);
  const api = phase?.apiRequests.get(request);
  if (!api) return { phase, api: null };
  const timing = request.timing();
  api.durationMs = timing.responseEnd >= 0 ? timing.responseEnd : null;
  phase.completedApiRequests.push(api);
  phase.apiRequests.delete(request);
  return { phase, api };
}

function buildSampleValidity(hostValidity, phase) {
  const requestIntegrityValid = phase.failedRequests.length === 0;
  const requestIntegrity = {
    valid: requestIntegrityValid,
    activeFailedRequests: phase.failedRequests.length,
    activeHttpErrorResponses: phase.badResponses.length,
    crossPhaseRequestFailures: phase.crossPhaseRequestFailures.length,
    invalidReasons: phase.failedRequests.length
      ? [`${phase.failedRequests.length} request(s) failed in the active measurement phase`]
      : [],
  };
  const combineHostValidity = (value) => value === null || value === undefined ? value : Boolean(value) && requestIntegrityValid;

  return {
    ...hostValidity,
    relativeLocalComparison: combineHostValidity(hostValidity.relativeLocalComparison),
    finalControlledBenchmark: combineHostValidity(hostValidity.finalControlledBenchmark),
    valid: hostValidity.harnessValidation === true &&
      hostValidity.relativeLocalComparison !== false &&
      hostValidity.finalControlledBenchmark !== false &&
      requestIntegrityValid,
    requestIntegrity,
  };
}

function runRequestPhaseRegressionTests() {
  const makeRequest = (url, method = "GET") => ({ url: () => url, method: () => method, timing: () => ({ responseEnd: 24 }) });
  const validHost = { harnessValidation: true, relativeLocalComparison: true, finalControlledBenchmark: true };
  const results = [];
  const passed = (name, fn) => {
    fn();
    results.push(name);
  };

  passed("A: previous-page ERR_ABORTED is diagnostic only", () => {
    const tracker = createRequestPhaseTracker("hard-refresh-setup");
    const oldRequest = makeRequest("https://example.test/old-image.png");
    const previous = tracker.requestStarted(oldRequest);
    const refreshed = tracker.begin("hard-refresh");
    assert.equal(phaseForRequest(tracker, oldRequest), previous);
    tracker.requestFailed(oldRequest, "net::ERR_ABORTED");
    const validity = buildSampleValidity(validHost, refreshed);
    assert.equal(refreshed.failedRequests.length, 0);
    assert.equal(refreshed.crossPhaseRequestFailures.length, 1);
    assert.equal(refreshed.crossPhaseRequestFailures[0].url, oldRequest.url());
    assert.equal(refreshed.crossPhaseRequestFailures[0].method, "GET");
    assert.equal(refreshed.crossPhaseRequestFailures[0].originatingPhase, "hard-refresh-setup");
    assert.equal(refreshed.crossPhaseRequestFailures[0].currentPhase, "hard-refresh");
    assert.equal(refreshed.crossPhaseRequestFailures[0].excludedFromActiveSampleValidity, true);
    assert.equal(validity.valid, true);
  });

  passed("B: active hard-refresh failure invalidates sample", () => {
    const tracker = createRequestPhaseTracker("hard-refresh");
    const request = makeRequest("https://example.test/critical.js");
    const phase = tracker.current;
    tracker.requestStarted(request);
    tracker.requestFailed(request, "net::ERR_CONNECTION_RESET");
    const validity = buildSampleValidity(validHost, phase);
    assert.equal(phase.failedRequests.length, 1);
    assert.equal(validity.valid, false);
    assert.equal(validity.finalControlledBenchmark, false);
  });

  passed("C: active-phase ERR_ABORTED is not suppressed", () => {
    const tracker = createRequestPhaseTracker("hard-refresh");
    const request = makeRequest("https://example.test/active-abort.js");
    const phase = tracker.current;
    tracker.requestStarted(request);
    tracker.requestFailed(request, "net::ERR_ABORTED");
    assert.equal(phase.failedRequests.length, 1);
    assert.equal(phase.crossPhaseRequestFailures.length, 0);
    assert.equal(buildSampleValidity(validHost, phase).valid, false);
  });

  passed("D: active non-abort failure remains visible", () => {
    const tracker = createRequestPhaseTracker("hard-refresh");
    const request = makeRequest("https://example.test/asset.js");
    const phase = tracker.current;
    tracker.requestStarted(request);
    tracker.requestFailed(request, "net::ERR_NAME_NOT_RESOLVED");
    assert.equal(phase.failedRequests[0].failure, "net::ERR_NAME_NOT_RESOLVED");
    assert.equal(buildSampleValidity(validHost, phase).valid, false);
  });

  passed("E: cold-document failure belongs to cold sample", () => {
    const tracker = createRequestPhaseTracker("cold-document");
    const request = makeRequest("https://example.test/cold.css");
    tracker.requestStarted(request);
    tracker.requestFailed(request, "net::ERR_FAILED");
    assert.equal(tracker.current.failedRequests.length, 1);
    assert.equal(tracker.current.crossPhaseRequestFailures.length, 0);
    assert.equal(buildSampleValidity(validHost, tracker.current).valid, false);
  });

  passed("F: warm-Inertia failure belongs to warm phase", () => {
    const tracker = createRequestPhaseTracker("warm-inertia");
    const request = makeRequest("https://example.test/cart/quote", "POST");
    tracker.requestStarted(request);
    tracker.requestFailed(request, "net::ERR_FAILED");
    assert.equal(tracker.current.failedRequests[0].originatingPhase, "warm-inertia");
    assert.equal(tracker.current.failedRequests[0].method, "POST");
    assert.equal(buildSampleValidity(validHost, tracker.current).valid, false);
  });

  passed("G: successful hard refresh has no false failure", () => {
    const tracker = createRequestPhaseTracker("hard-refresh-setup");
    tracker.requestStarted(makeRequest("https://example.test/old-image.png"));
    const refreshed = tracker.begin("hard-refresh");
    const newRequest = makeRequest("https://example.test/new-document");
    tracker.requestStarted(newRequest);
    assert.equal(tracker.ownerOf(newRequest), refreshed);
    assert.equal(refreshed.failedRequests.length, 0);
    assert.equal(refreshed.crossPhaseRequestFailures.length, 0);
    assert.equal(buildSampleValidity(validHost, refreshed).valid, true);
  });

  passed("H: overlapping requests retain per-request phase ownership", () => {
    const tracker = createRequestPhaseTracker("hard-refresh-setup");
    const oldOne = makeRequest("https://example.test/old-one.png");
    const oldTwo = makeRequest("https://example.test/old-two.png");
    tracker.requestStarted(oldOne);
    tracker.requestStarted(oldTwo);
    const refreshed = tracker.begin("hard-refresh");
    tracker.requestFailed(oldOne, "net::ERR_ABORTED");
    tracker.requestFailed(oldTwo, "net::ERR_ABORTED");
    const newSucceeded = makeRequest("https://example.test/new-ok.js");
    tracker.requestStarted(newSucceeded);
    refreshed.apiRequests.set(newSucceeded, { method: "GET", path: "/new-ok.js" });
    const completion = recordApiRequestFinished(tracker, newSucceeded);
    assert.equal(completion.phase, refreshed);
    assert.equal(completion.api.durationMs, 24);
    assert.equal(refreshed.completedApiRequests.length, 1);
    const newFailed = makeRequest("https://example.test/new-failed.js");
    tracker.requestStarted(newFailed);
    tracker.requestFailed(newFailed, "net::ERR_ABORTED");
    assert.equal(refreshed.crossPhaseRequestFailures.length, 2);
    assert.equal(refreshed.failedRequests.length, 1);
    assert.equal(refreshed.failedRequests[0].url, newFailed.url());
    assert.equal(refreshed.failedRequests[0].excludedFromActiveSampleValidity, false);
    assert.equal(buildSampleValidity(validHost, refreshed).valid, false);
  });

  return results;
}

const HELP = `
Usage:
  node scripts/perf/measure.mjs --environment local-lab --base-url URL --routes home,shop --profile unthrottled --viewport mobile --cache-mode cold-document
  node scripts/perf/measure.mjs --environment local-lab --base-url URL --profile unthrottled --viewport mobile --cache-mode warm-inertia --flow home-shop
  node scripts/perf/measure.mjs --environment local-lab --base-url URL --routes home --profile mobile --viewport mobile --cache-mode hard-refresh
  node scripts/perf/measure.mjs --environment pre-production --base-url https://host --expected-deployment SHA --routes checkout --profile mobile --viewport mobile --cache-mode cold-document
  node scripts/perf/measure.mjs --self-test

No URL is inferred. Local runs require wrapper-generated SPARKLAND_PERF_LOCAL_PROOF process identity data.
`;

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--help" || item === "-h") { args.help = true; continue; }
    if (!item.startsWith("--")) throw new Error(`Unexpected argument: ${item}`);
    const key = item.slice(2);
    if (key === "self-test") { args.selfTest = true; continue; }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${item}`);
    args[key] = value;
    index += 1;
  }
  return args;
}

function gitInfo() {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const branch = execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim();
  const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  return { root: path.resolve(root), branch, head };
}

function assertMeasurementSource(expected) {
  const current = gitInfo();
  if (current.root !== expected.root || current.branch !== expected.branch || current.head !== expected.head) {
    throw new Error("Measurement aborted: worktree, branch, or HEAD changed during the run.");
  }
  const status = execFileSync("git", ["status", "--short", "--untracked-files=all"], { encoding: "utf8" }).trim();
  const unexpected = status.split(/\r?\n/).filter(Boolean).filter((line) => !/^\?\? scripts\/perf\//.test(line) && !/^.{2} scripts\/perf\//.test(line));
  if (unexpected.length) throw new Error(`Measurement aborted: non-harness worktree changes appeared: ${unexpected.join("; ")}`);
  execFileSync("git", ["diff", "--cached", "--quiet"]);
}

async function evidenceDirectory(args) {
  const requested = args["evidence-dir"] || process.env.SPARKLAND_PERF_EVIDENCE_DIR || path.join(os.tmpdir(), "sparkland-perf-evidence");
  const resolved = path.resolve(requested);
  const root = gitInfo().root;
  const relative = path.relative(root, resolved);
  if (relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative))) {
    throw new Error(`Evidence output must be outside the worktree: ${resolved}`);
  }
  let ancestor = resolved;
  const suffix = [];
  while (!existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw new Error(`Unable to resolve external evidence path: ${resolved}`);
    suffix.unshift(path.basename(ancestor));
    ancestor = parent;
  }
  const actualCandidate = path.resolve(await realpath(ancestor), ...suffix);
  const actualRelative = path.relative(await realpath(root), actualCandidate);
  if (actualRelative === "" || (!actualRelative.startsWith(`..${path.sep}`) && actualRelative !== ".." && !path.isAbsolute(actualRelative))) {
    throw new Error(`Evidence output resolves inside the worktree: ${resolved}`);
  }
  return actualCandidate;
}

function parseRoutes(value) {
  if (!value) throw new Error("--routes is required for cold-document and hard-refresh modes.");
  const names = value.split(",").map((part) => part.trim()).filter(Boolean);
  if (!names.length || names.some((name) => !ROUTES[name])) throw new Error(`Routes must be selected from: ${Object.keys(ROUTES).join(", ")}`);
  return names.map((name) => ({ name, ...ROUTES[name] }));
}

function assertHostAssessment(proof) {
  if (typeof proof.hostQuiescence !== "boolean" || !Array.isArray(proof.competingProcesses) || !proof.validFor ||
    proof.validFor.harnessValidation !== true || typeof proof.validFor.relativeLocalComparison !== "boolean" ||
    typeof proof.validFor.finalControlledBenchmark !== "boolean") {
    throw new Error("LOCAL LAB refused: host-quiescence assessment is missing from wrapper proof.");
  }
  if (!Array.isArray(proof.unrelatedSystemListeners) || proof.unrelatedSystemListeners.some((entry) =>
    entry.classification !== "UNRELATED_SYSTEM_LISTENER" || typeof entry.address !== "string" || !entry.address ||
    !Number.isInteger(Number(entry.port)) || Number(entry.port) < 1 || Number(entry.port) > 65535 || Number(entry.port) === Number(proof.port) ||
    !Number.isInteger(Number(entry.reportedPid)) || Number(entry.reportedPid) < 1 || entry.osClassification !== "System" ||
    entry.evidenceSource !== "netstat -abnoq") ||
    !Array.isArray(proof.unresolvedListeners) || proof.unresolvedListeners.some((entry) =>
      entry.classification !== "UNRESOLVED_NON_TARGET_LISTENER" || typeof entry.address !== "string" || !entry.address ||
      !Number.isInteger(Number(entry.port)) || Number(entry.port) < 1 || Number(entry.port) > 65535 || Number(entry.port) === Number(proof.port) ||
      !Number.isInteger(Number(entry.reportedPid)) || Number(entry.reportedPid) < 1 || typeof entry.evidenceSource !== "string" || !entry.evidenceSource)) {
    throw new Error("LOCAL LAB refused: OS listener diagnostics are missing, malformed, or overlap the requested port.");
  }
  const hasContention = proof.competingProcesses.length > 0;
  if (proof.hostQuiescence === hasContention || proof.competingProcesses.some((entry) =>
    entry.classification !== "SAFE_ISOLATED_HOST_CONTENTION" || entry.databaseIsolationProven !== true || !entry.worktree)) {
    throw new Error("LOCAL LAB refused: host-quiescence assessment is inconsistent or contains an isolation conflict.");
  }
  if (proof.validFor.relativeLocalComparison !== proof.hostQuiescence || proof.validFor.finalControlledBenchmark !== proof.hostQuiescence) {
    throw new Error("LOCAL LAB refused: sample-validity flags do not match host-quiescence state.");
  }
  if (proof.requireQuiescentHost && !proof.hostQuiescence) throw new Error("LOCAL LAB refused: strict host-quiescence policy was not met.");
  return true;
}

function validateOptions(args) {
  if (args.help) return;
  if (!args.environment || !["local-lab", "pre-production"].includes(args.environment)) throw new Error("--environment must be local-lab or pre-production.");
  if (!args["base-url"]) throw new Error("--base-url is required; the harness has no default target.");
  if (!args.profile || !PROFILES[args.profile]) throw new Error(`--profile must be one of: ${Object.keys(PROFILES).join(", ")}`);
  if (!args.viewport || !VIEWPORTS[args.viewport]) throw new Error("--viewport must be mobile or desktop.");
  if (!args["cache-mode"] || !["cold-document", "warm-inertia", "hard-refresh"].includes(args["cache-mode"])) throw new Error("--cache-mode must be cold-document, warm-inertia, or hard-refresh.");
  const base = new URL(args["base-url"]);
  if (!["http:", "https:"].includes(base.protocol)) throw new Error("Base URL must use HTTP or HTTPS.");
  if (args.environment === "local-lab") {
    if (!/^(127\.0\.0\.1|localhost)$/.test(base.hostname)) throw new Error("LOCAL LAB must target loopback; remote targets require pre-production mode.");
    const rawProof = process.env.SPARKLAND_PERF_LOCAL_PROOF;
    if (!rawProof) throw new Error("LOCAL LAB refused: run through scripts/perf/run-local.ps1 so the PHP process/worktree identity is verified.");
    const proof = JSON.parse(rawProof);
    const git = gitInfo();
    if (path.resolve(proof.worktree) !== git.root || proof.head !== git.head || proof.branch !== git.branch || Number(proof.port) !== Number(base.port)) {
      throw new Error("LOCAL LAB refused: PHP server proof does not match this worktree, HEAD, and base URL.");
    }
    if (!/^8\.4\./.test(proof.phpVersion || "") || !Number.isInteger(Number(proof.pid)) || Number(proof.pid) <= 0) throw new Error("LOCAL LAB refused: PHP 8.4 process identity is incomplete.");
    try { process.kill(Number(proof.pid), 0); } catch { throw new Error("LOCAL LAB refused: verified PHP process is no longer running."); }
    const normalizedCommandLine = String(proof.serverCommandLine || "").replaceAll("\\", "/").toLowerCase();
    const normalizedRoot = git.root.replaceAll("\\", "/").toLowerCase();
    if (!normalizedCommandLine.includes(normalizedRoot) || !normalizedCommandLine.includes(`-s 127.0.0.1:${Number(proof.port)}`)) {
      throw new Error("LOCAL LAB refused: PHP listener command line does not identify this worktree and local port.");
    }
    if (process.platform === "win32") {
      const netstat = execFileSync("netstat", ["-ano", "-p", "tcp"], { encoding: "utf8" });
      const ownsPort = netstat.split(/\r?\n/).some((line) => {
        const match = line.match(new RegExp(`^\\s*TCP\\s+\\S+:${Number(base.port)}\\s+\\S+\\s+LISTENING\\s+(\\d+)\\s*$`, "i"));
        return match && Number(match[1]) === Number(proof.pid);
      });
      if (!ownsPort) throw new Error("LOCAL LAB refused: proof PID does not own the requested listening port.");
    }
    if (proof.environment !== "LOCAL LAB — NOT VALID FOR PRODUCTION BACKEND CLAIMS") throw new Error("Invalid local lab classification proof.");
    assertHostAssessment(proof);
    args.localProof = proof;
  } else {
    if (base.protocol !== "https:") throw new Error("PRE-PRODUCTION requires HTTPS.");
    if (!args["expected-deployment"]) throw new Error("PRE-PRODUCTION requires --expected-deployment and a matching X-Deployment-Commit response header.");
    args.deploymentHeader = (args["deployment-header"] || "x-deployment-commit").toLowerCase();
  }
  if (args["cache-mode"] === "warm-inertia") {
    if (!args.flow || !WARM_FLOWS[args.flow]) throw new Error(`Warm Inertia mode requires --flow from: ${Object.keys(WARM_FLOWS).join(", ")}`);
  } else {
    args.routesParsed = parseRoutes(args.routes);
  }
}

function classifyEnvironment(name) {
  return name === "local-lab" ? "LOCAL LAB — NOT VALID FOR PRODUCTION BACKEND CLAIMS" : "PRE-PRODUCTION — DEPLOYMENT-LIKE LAB, NOT PRODUCTION RUM";
}

async function installObservers(page) {
  await page.addInitScript(() => {
    window.__sparklandPerf = { paints: {}, lcp: null, cls: 0, longTasks: [] };
    for (const type of ["paint", "largest-contentful-paint", "layout-shift", "longtask"]) {
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (type === "paint") window.__sparklandPerf.paints[entry.name] = entry.startTime;
            else if (type === "largest-contentful-paint") window.__sparklandPerf.lcp = entry.startTime;
            else if (type === "layout-shift" && !entry.hadRecentInput) window.__sparklandPerf.cls += entry.value;
            else if (type === "longtask") window.__sparklandPerf.longTasks.push({ startTime: entry.startTime, duration: entry.duration });
          }
        }).observe({ type, buffered: true });
      } catch { /* Browser does not support this entry type. */ }
    }
  });
}

function responseHeaders(response) {
  const headers = response.headers || {};
  const pathname = response.url ? new URL(response.url).pathname : "";
  const cacheControl = headers["cache-control"] || null;
  const fingerprintedViteAsset = /^\/build\/assets\/.*-[A-Za-z0-9_-]{6,}\./.test(pathname);
  return {
    contentEncoding: headers["content-encoding"] || null,
    vary: headers.vary || null,
    cacheControl,
    fingerprintedViteAsset,
    immutableCacheConfigured: fingerprintedViteAsset ? Boolean(cacheControl && /immutable/i.test(cacheControl)) : null,
    etag: headers.etag || null,
    lastModified: headers["last-modified"] || null,
    contentType: headers["content-type"] || null,
  };
}

async function recordPage({ browser, baseUrl, routeName, routePath, args, runIndex, modeLabel }) {
  const viewport = VIEWPORTS[args.viewport];
  const context = await browser.newContext({ ...viewport });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Performance.enable");
  const profile = PROFILES[args.profile];
  if (profile.downloadBps !== null) {
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: profile.latencyMs, downloadThroughput: profile.downloadBps, uploadThroughput: profile.uploadBps });
  }
  if (profile.cpuSlowdown !== 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpuSlowdown });
  await installObservers(page);

  const consoleMessages = [];
  const initialPhase = args["cache-mode"] === "cold-document" ? "cold-document"
    : args["cache-mode"] === "warm-inertia" ? "warm-inertia-setup" : "hard-refresh-setup";
  const requestPhases = createRequestPhaseTracker(initialPhase);
  const allResponseTasks = [];
  const cdpRequestOwners = new Map();
  cdp.on("Network.requestWillBeSent", (event) => {
    const previous = cdpRequestOwners.get(event.requestId);
    const phase = event.redirectResponse && previous ? previous.phase : requestPhases.current;
    cdpRequestOwners.set(event.requestId, { phase, url: event.request.url, type: event.type || null, method: event.request.method });
  });
  cdp.on("Network.requestServedFromCache", (event) => {
    const req = cdpRequestOwners.get(event.requestId);
    if (req) req.phase.cacheByUrl.set(req.url, "served-from-cache");
  });
  cdp.on("Network.responseReceived", (event) => {
    const req = cdpRequestOwners.get(event.requestId);
    if (!req) return;
    const existing = req.phase.cacheByUrl.get(req.url);
    req.phase.cacheByUrl.set(req.url, event.response.fromDiskCache ? "disk-cache" : event.response.fromServiceWorker ? "service-worker" : existing === "served-from-cache" ? existing : "network");
  });
  page.on("request", (request) => {
    const phase = requestPhases.requestStarted(request);
    const url = new URL(request.url());
    if (["/cart", "/cart/quote", "/cart/items", "/checkout/orders"].includes(url.pathname)) {
      phase.apiRequests.set(request, { method: request.method(), path: url.pathname, resourceType: request.resourceType() });
    }
  });
  page.on("response", (response) => {
    const request = response.request();
    const phase = phaseForRequest(requestPhases, request);
    const task = (async () => {
      const api = phase.apiRequests.get(request);
      const url = new URL(response.url());
      const headers = await response.allHeaders();
      const type = request.resourceType();
      if (["document", "script", "stylesheet", "image", "font", "fetch", "xhr"].includes(type)) {
        phase.responses.push({ url: response.url(), path: url.pathname, type, status: response.status(), ...responseHeaders({ headers, url: response.url() }), cache: phase.cacheByUrl.get(response.url()) || null });
      }
      if (response.status() >= 400) phase.badResponses.push({ status: response.status(), path: url.pathname, type });
      if (api) {
        const timing = request.timing();
        api.status = response.status();
        api.responseHeaders = responseHeaders({ headers, url: response.url() });
        api.firstByteMs = timing.responseStart >= 0 ? timing.responseStart : null;
      }
    })();
    phase.responseTasks.push(task);
    allResponseTasks.push(task);
  });
  page.on("requestfinished", (request) => {
    recordApiRequestFinished(requestPhases, request);
  });
  page.on("requestfailed", (request) => {
    const { owner, event } = requestPhases.requestFailed(request, request.failure()?.errorText || "request failed");
    const phase = owner || requestPhases.current;
    const api = phase.apiRequests.get(request);
    if (api) {
      api.failure = event.failure;
      phase.completedApiRequests.push(api);
      phase.apiRequests.delete(request);
    }
  });
  page.on("console", (message) => { if (["error", "warning"].includes(message.type())) consoleMessages.push({ type: message.type(), text: message.text() }); });
  page.on("pageerror", (error) => consoleMessages.push({ type: "pageerror", text: error.message }));

  let startedAt = Date.now();
  let firstResponse = null;
  let measuredRoute = routePath;
  let navigationValidation = null;
  const navigate = async (url) => {
    firstResponse = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForLoadState("load", { timeout: 30_000 }).catch(() => {});
    await waitForReady(page, routeName);
  };

  try {
    if (args["cache-mode"] === "warm-inertia") {
      const flow = WARM_FLOWS[args.flow];
      await navigate(new URL(flow.from, baseUrl).href);
      const warmPhase = requestPhases.begin("warm-inertia");
      const docsBefore = warmPhase.documentNavigations;
      let targetHref = flow.href;
      if (flow.hrefPrefix) {
        const candidates = await page.locator(`a[href^="${flow.hrefPrefix}"]`).evaluateAll((items) => items.map((item) => item.getAttribute("href")));
        targetHref = candidates.find((href) => href !== flow.exclude && (!flow.target || href === flow.target));
        if (!targetHref) throw new Error(`No real source-page link found for warm flow ${args.flow}.`);
      }
      const targetPath = flow.target || targetHref;
      measuredRoute = targetPath;
      const targetRequestPromise = page.waitForRequest((request) => new URL(request.url()).pathname === targetPath && request.headers()["x-inertia"] === "true", { timeout: 15_000 });
      if (args.viewport === "mobile" && flow.from === "/") {
        const menuButton = page.getByRole("button", { name: "Open menu" });
        if (await menuButton.isVisible().catch(() => false)) await menuButton.click();
      }
      const link = page.locator(`a[href="${targetHref}"]:visible`).first();
      await link.click({ timeout: 15_000 });
      const targetRequest = await targetRequestPromise;
      const targetResponse = await page.waitForResponse((response) => new URL(response.url()).pathname === targetPath && response.request() === targetRequest, { timeout: 15_000 });
      await page.waitForURL((url) => url.pathname === targetPath, { timeout: 15_000 });
      await waitForReady(page, routeName);
      if (targetRequest.resourceType() === "document" || warmPhase.documentNavigations !== docsBefore) throw new Error("Warm flow performed a document navigation instead of Inertia navigation.");
      if ((await targetRequest.allHeaders())["x-inertia"] !== "true" || targetResponse.status() >= 400) throw new Error("Warm Inertia response did not verify.");
      navigationValidation = { xInertiaHeader: true, documentNavigation: false, documentRequestsBefore: docsBefore, documentRequestsAfter: warmPhase.documentNavigations, responseStatus: targetResponse.status() };
      firstResponse = targetResponse;
    } else {
      const target = new URL(routePath, baseUrl).href;
      await navigate(target);
      if (args["cache-mode"] === "hard-refresh") {
        await Promise.allSettled(allResponseTasks);
        consoleMessages.length = 0;
        requestPhases.begin("hard-refresh");
        startedAt = Date.now();
        const [refreshResponse] = await Promise.all([
          page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 30_000 }),
          cdp.send("Page.reload", { ignoreCache: true }),
        ]);
        firstResponse = refreshResponse;
        await page.waitForLoadState("load", { timeout: 30_000 }).catch(() => {});
        await waitForReady(page, routeName);
      }
    }

    if (args.environment === "local-lab") {
      const html = await page.locator("html").evaluate((element) => element.outerHTML.slice(0, 120_000));
      if (html.includes("@vite/client") || html.includes("/@vite/client") || html.includes("/@react-refresh")) throw new Error("Production-build safety failed: Vite development runtime was loaded.");
      if (!html.includes("/build/assets/")) throw new Error("Production-build safety failed: built asset manifest URLs were not found in the document.");
    }

    if (args.environment === "pre-production") {
      const deploymentHeader = args.deploymentHeader;
      const actual = firstResponse ? (await firstResponse.allHeaders())[deploymentHeader] : null;
      if (actual !== args["expected-deployment"]) throw new Error(`Pre-production identity mismatch: expected ${deploymentHeader}=${args["expected-deployment"]}, received ${actual || "missing"}.`);
    }

    await Promise.allSettled(allResponseTasks);

    const browserMetrics = await page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0];
      const resources = performance.getEntriesByType("resource");
      const resourceKinds = new Map();
      for (const item of resources) {
        const pathname = new URL(item.name).pathname;
        const type = /\.(m?js)(\?|$)/i.test(pathname) ? "script" : /\.css(\?|$)/i.test(pathname) ? "stylesheet" : /\.(png|jpe?g|webp|avif|gif|svg)(\?|$)/i.test(pathname) ? "image" : null;
        if (type) resourceKinds.set(item.name, type);
      }
      const totals = { scriptTransferBytes: 0, imageTransferBytes: 0, zeroTransferSizeEntries: 0 };
      for (const item of resources) {
        const type = resourceKinds.get(item.name);
        if (type === "script" && Number.isFinite(item.transferSize)) totals.scriptTransferBytes += item.transferSize;
        if (type === "image" && Number.isFinite(item.transferSize)) totals.imageTransferBytes += item.transferSize;
        if (item.transferSize === 0) totals.zeroTransferSizeEntries += 1;
      }
      const app = window.__sparklandPerf || {};
      return {
        navigation: navigation ? { type: navigation.type, protocol: navigation.nextHopProtocol || null, responseStartMs: Number.isFinite(navigation.responseStart) ? navigation.responseStart : null, domInteractiveMs: Number.isFinite(navigation.domInteractive) ? navigation.domInteractive : null, domContentLoadedMs: Number.isFinite(navigation.domContentLoadedEventEnd) ? navigation.domContentLoadedEventEnd : null, loadMs: Number.isFinite(navigation.loadEventEnd) ? navigation.loadEventEnd : null, transferBytes: Number.isFinite(navigation.transferSize) ? navigation.transferSize : null, encodedBodyBytes: Number.isFinite(navigation.encodedBodySize) ? navigation.encodedBodySize : null, decodedBodyBytes: Number.isFinite(navigation.decodedBodySize) ? navigation.decodedBodySize : null, responseStatus: Number.isFinite(navigation.responseStatus) ? navigation.responseStatus : null } : null,
        fcpMs: app.paints?.["first-contentful-paint"] ?? null,
        lcpMs: app.lcp ?? null,
        cls: Number.isFinite(app.cls) ? app.cls : null,
        longTasks: app.longTasks || [],
        resourceTotals: totals,
        resources: resources.map((item) => ({ url: item.name, initiator: item.initiatorType, startMs: item.startTime, durationMs: item.duration, transferBytes: Number.isFinite(item.transferSize) ? item.transferSize : null, encodedBodyBytes: Number.isFinite(item.encodedBodySize) ? item.encodedBodySize : null, decodedBodyBytes: Number.isFinite(item.decodedBodySize) ? item.decodedBodySize : null })),
      };
    });
    let cdpMetrics = null;
    try {
      const metricList = (await cdp.send("Performance.getMetrics")).metrics;
      const needed = new Set(["ScriptDuration", "TaskDuration", "LayoutDuration", "RecalcStyleDuration"]);
      cdpMetrics = Object.fromEntries(metricList.filter((entry) => needed.has(entry.name)).map((entry) => [entry.name, Math.round(entry.value * 1000 * 100) / 100]));
    } catch { /* Chrome version does not expose these metrics. */ }
    browserMetrics.resources = browserMetrics.resources.map((resource) => ({
      ...resource,
      cache: requestPhases.current.cacheByUrl.get(resource.url) || (resource.transferBytes === 0 ? "transferSize=0; source unavailable from resource timing" : null),
    }));
    const activePhase = requestPhases.current;
    for (const response of activePhase.responses) response.cache = activePhase.cacheByUrl.get(response.url) || response.cache;
    const apiTimings = [...activePhase.completedApiRequests, ...activePhase.apiRequests.values()];
    const hostValidity = args.environment === "local-lab" ? args.localProof.validFor : { harnessValidation: true, relativeLocalComparison: null, finalControlledBenchmark: null };
    const sampleValidity = buildSampleValidity(hostValidity, activePhase);
    const record = {
      timestamp: new Date().toISOString(),
      git: gitInfo(),
      environment: classifyEnvironment(args.environment),
      baseUrl: baseUrl.origin,
      chromeVersion: browser.version(),
      viewport: { width: viewport.width, height: viewport.height, deviceScaleFactor: 1 },
      profile: { name: args.profile, label: profile.label, downloadBps: profile.downloadBps, uploadBps: profile.uploadBps, latencyMs: profile.latencyMs, cpuSlowdown: profile.cpuSlowdown, syntheticAssumptions: args.profile !== "unthrottled" },
      route: measuredRoute,
      routeRisk: ROUTES[routeName]?.risk || null,
      cacheMode: modeLabel,
      hostQuiescence: args.environment === "local-lab" ? args.localProof.hostQuiescence : null,
      competingProcesses: args.environment === "local-lab" ? args.localProof.competingProcesses : [],
      unrelatedSystemListeners: args.environment === "local-lab" ? args.localProof.unrelatedSystemListeners : [],
      unresolvedListeners: args.environment === "local-lab" ? args.localProof.unresolvedListeners : [],
      sampleValidity,
      navigationValidation,
      requestMeasurementPhase: activePhase.name,
      documentNavigations: activePhase.documentNavigations,
      runIndex,
      documentTiming: browserMetrics.navigation,
      fcpMs: browserMetrics.fcpMs,
      lcpMs: args["cache-mode"] === "warm-inertia" ? null : browserMetrics.lcpMs,
      lcpClassification: args["cache-mode"] === "warm-inertia" ? null : "single-run lab observation; not production p75",
      cls: browserMetrics.cls,
      interactionProxy: null,
      scriptTransferBytes: browserMetrics.resourceTotals.scriptTransferBytes,
      imageTransferBytes: browserMetrics.resourceTotals.imageTransferBytes,
      transferSizeSemantics: "PerformanceResourceTiming.transferSize: response headers plus transferred body; zero is retained as zero and decoded/encoded body sizes are separate.",
      mainThread: cdpMetrics,
      mainThreadClassification: cdpMetrics ? "cumulative Chrome Performance.getMetrics values, converted from seconds to milliseconds" : null,
      longTasks: browserMetrics.longTasks,
      cartQuoteRequests: apiTimings.filter((entry) => ["/cart", "/cart/quote"].includes(entry.path)),
      otherCommerceRequests: apiTimings.filter((entry) => !["/cart", "/cart/quote"].includes(entry.path)),
      responses: activePhase.responses,
      browserCacheEvents: [...activePhase.cacheByUrl.entries()].map(([url, cache]) => ({ url, cache })),
      consoleMessages,
      failedRequests: activePhase.failedRequests,
      crossPhaseRequestFailures: activePhase.crossPhaseRequestFailures,
      badResponses: activePhase.badResponses,
      notes: args["cache-mode"] === "warm-inertia" ? ["FCP/LCP refer to the initial document; route-level soft-navigation LCP is not claimed."] : [],
      elapsedWallMs: Date.now() - startedAt,
    };
    return record;
  } finally {
    await context.close();
  }
}

async function waitForReady(page, routeName) {
  await page.waitForFunction(() => !document.querySelector("[data-sparkland-initial-loader]"), null, { timeout: 25_000 });
  if (["bag", "checkout"].includes(routeName)) {
    await page.waitForFunction(() => !document.querySelector("[data-sparkland-activity-loader]"), null, { timeout: 25_000 });
  }
  await page.locator("#sparkland-app-shell").waitFor({ state: "visible", timeout: 10_000 });
}

async function runMeasurement(args) {
  const git = gitInfo();
  assertMeasurementSource(git);
  const evidenceDir = await evidenceDirectory(args);
  await mkdir(evidenceDir, { recursive: true });
  const profile = PROFILES[args.profile];
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const chromeVersion = browser.version();
  const records = [];
  try {
    if (args["cache-mode"] === "warm-inertia") {
      const flow = WARM_FLOWS[args.flow];
      const routeName = args.flow === "home-shop" ? "shop" : args.flow === "shop-pdp" ? "pdp" : "collections";
      records.push(await recordPage({ browser, baseUrl: new URL(args["base-url"]), routeName, routePath: flow.target || args.flow, args, runIndex: 1, modeLabel: "WARM INERTIA — SAME BROWSER CONTEXT / VERIFIED X-INERTIA" }));
      assertMeasurementSource(git);
    } else {
      const routes = args.routesParsed;
      const repeats = Math.max(1, Math.min(10, Number(args.runs || 1)));
      for (const route of routes) for (let runIndex = 1; runIndex <= repeats; runIndex += 1) {
        const label = args["cache-mode"] === "hard-refresh" ? "HARD REFRESH — CACHE BYPASSED" : "COLD BROWSER CACHE — FRESH CONTEXT / NORMAL HTTP CACHE ENABLED";
        records.push(await recordPage({ browser, baseUrl: new URL(args["base-url"]), routeName: route.name, routePath: route.path, args, runIndex, modeLabel: label }));
        assertMeasurementSource(git);
      }
    }
  } finally {
    await browser.close();
  }
  assertMeasurementSource(git);
  const output = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    environment: classifyEnvironment(args.environment),
    worktree: git.root,
    branch: git.branch,
    head: git.head,
    baseUrl: args["base-url"],
    runtime: args.environment === "local-lab"
      ? { serverModel: "PHP built-in server", phpExecutable: args.localProof.php, phpVersion: args.localProof.phpVersion, serverPid: Number(args.localProof.pid), port: Number(args.localProof.port), databasePath: path.join(git.root, "database", "visual-qa.sqlite"), appEnv: "production", appDebug: false }
      : { serverModel: "pre-production deployment (stack not inferred)", expectedDeployment: args["expected-deployment"], deploymentHeader: args.deploymentHeader, deploymentIdentityVerified: true },
    hostQuiescence: args.environment === "local-lab" ? args.localProof.hostQuiescence : null,
    competingProcesses: args.environment === "local-lab" ? args.localProof.competingProcesses : [],
    unrelatedSystemListeners: args.environment === "local-lab" ? args.localProof.unrelatedSystemListeners : [],
    unresolvedListeners: args.environment === "local-lab" ? args.localProof.unresolvedListeners : [],
    sampleValidity: (() => {
      const hostValidity = args.environment === "local-lab" ? args.localProof.validFor : { harnessValidation: true, relativeLocalComparison: null, finalControlledBenchmark: null };
      const aggregatePhase = {
        failedRequests: records.flatMap((record) => record.failedRequests),
        badResponses: records.flatMap((record) => record.badResponses),
        crossPhaseRequestFailures: records.flatMap((record) => record.crossPhaseRequestFailures),
      };
      return buildSampleValidity(hostValidity, aggregatePhase);
    })(),
    mode: args["cache-mode"],
    profile,
    viewport: VIEWPORTS[args.viewport],
    records,
    cautions: [
      args.environment === "local-lab" ? "LOCAL LAB — NOT VALID FOR PRODUCTION BACKEND CLAIMS" : "PRE-PRODUCTION LAB RESULTS ARE NOT PRODUCTION RUM.",
      ...(args["cache-mode"] === "cold-document" ? ["Cold document means a new browser context with normal cache; it does not clear server, Laravel, database, or OS caches."] : []),
      "INP <= 200ms remains PRODUCTION RUM REQUIRED; Lighthouse TBT is not INP.",
    ],
  };
  const outputPath = path.join(evidenceDir, `perf-${args.environment}-${args["cache-mode"]}-${Date.now()}-${randomUUID()}.json`);
  await writeFile(outputPath, JSON.stringify(output, null, 2), "utf8");
  console.log(JSON.stringify({ evidence: outputPath, records: records.length, environment: output.environment, head: git.head }, null, 2));
}

async function runSelfTest(args) {
  const requestPhaseTests = runRequestPhaseRegressionTests();
  const internalEvidenceRejected = await evidenceDirectory({ "evidence-dir": path.join(gitInfo().root, "scripts", "perf", "must-not-write-evidence") }).then(() => false, (error) => error.message.includes("outside the worktree") || error.message.includes("inside the worktree"));
  if (!internalEvidenceRejected) throw new Error("Self-test failed to reject a worktree-internal evidence directory.");
  const safeContention = { classification: "SAFE_ISOLATED_HOST_CONTENTION", worktree: path.join(os.tmpdir(), "sparkland-other-worktree"), databaseIsolationProven: true };
  const emptyListenerDiagnostics = { unrelatedSystemListeners: [], unresolvedListeners: [] };
  assertHostAssessment({ hostQuiescence: true, competingProcesses: [], ...emptyListenerDiagnostics, validFor: { harnessValidation: true, relativeLocalComparison: true, finalControlledBenchmark: true } });
  assertHostAssessment({ hostQuiescence: false, competingProcesses: [safeContention], ...emptyListenerDiagnostics, validFor: { harnessValidation: true, relativeLocalComparison: false, finalControlledBenchmark: false } });
  assertHostAssessment({ hostQuiescence: true, competingProcesses: [], unrelatedSystemListeners: [{ classification: "UNRELATED_SYSTEM_LISTENER", address: "127.0.0.1", port: 49123, reportedPid: 32190, osClassification: "System", evidenceSource: "netstat -abnoq" }], unresolvedListeners: [], port: 8147, validFor: { harnessValidation: true, relativeLocalComparison: true, finalControlledBenchmark: true } });
  const invalidHostProofs = [
    { hostQuiescence: false, competingProcesses: [safeContention], ...emptyListenerDiagnostics, validFor: { harnessValidation: true } },
    { hostQuiescence: false, competingProcesses: [safeContention], ...emptyListenerDiagnostics, validFor: { harnessValidation: true, relativeLocalComparison: true, finalControlledBenchmark: false } },
    { hostQuiescence: false, competingProcesses: [{ ...safeContention, classification: "MEASUREMENT_CONFLICT" }], ...emptyListenerDiagnostics, validFor: { harnessValidation: true, relativeLocalComparison: false, finalControlledBenchmark: false } },
    { hostQuiescence: false, competingProcesses: [{ ...safeContention, databaseIsolationProven: false }], ...emptyListenerDiagnostics, validFor: { harnessValidation: true, relativeLocalComparison: false, finalControlledBenchmark: false } },
    { hostQuiescence: true, competingProcesses: [], unrelatedSystemListeners: [{ classification: "UNRELATED_SYSTEM_LISTENER", address: "127.0.0.1", port: 8147, reportedPid: 32190, osClassification: "System", evidenceSource: "synthetic fixture" }], unresolvedListeners: [], port: 8147, validFor: { harnessValidation: true, relativeLocalComparison: true, finalControlledBenchmark: true } },
    { hostQuiescence: true, competingProcesses: [], unrelatedSystemListeners: [], unresolvedListeners: [{ classification: "UNRESOLVED_NON_TARGET_LISTENER", address: "127.0.0.1", port: 8147, reportedPid: 32190, evidenceSource: "synthetic fixture" }], port: 8147, validFor: { harnessValidation: true, relativeLocalComparison: true, finalControlledBenchmark: true } },
  ];
  for (const proof of invalidHostProofs) {
    let rejected = false;
    try { assertHostAssessment(proof); } catch { rejected = true; }
    if (!rejected) throw new Error("Self-test accepted an incomplete or unsafe host assessment.");
  }
  const server = createServer((request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (url.pathname === "/shop" && request.headers["x-inertia"] === "true") {
      response.writeHead(200, { "content-type": "application/json", "x-inertia": "true" });
      response.end(JSON.stringify({ component: "Shop", url: "/shop" }));
      return;
    }
    const page = url.pathname === "/shop" ? "Shop" : "Home";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${page}</title></head><body><main id="sparkland-app-shell" data-page="${page}"><h1>${page}</h1><a href="/shop" id="shop">Shop</a></main><script>document.querySelector('#shop').addEventListener('click',async e=>{e.preventDefault();const r=await fetch('/shop',{headers:{'X-Inertia':'true','X-Requested-With':'XMLHttpRequest','Accept':'text/html, application/xhtml+xml'}});if(r.ok){history.pushState({},'', '/shop');document.querySelector('h1').textContent='Shop';document.querySelector('main').dataset.page='Shop'}})</script></body></html>`;
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    response.end(html);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const chromeVersion = browser.version();
  const reports = [];
  try {
    for (const [viewportName, profileName] of [["mobile", "unthrottled"], ["desktop", "desktop"], ["mobile", "mobile"]]) {
      const viewport = VIEWPORTS[viewportName];
      const context = await browser.newContext({ ...viewport });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      const profile = PROFILES[profileName];
      if (profile.downloadBps !== null) {
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: profile.latencyMs, downloadThroughput: profile.downloadBps, uploadThroughput: profile.uploadBps });
      }
      if (profile.cpuSlowdown !== 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpuSlowdown });
      const xInertia = [];
      let documentRequests = 0;
      page.on("request", (request) => { if (request.resourceType() === "document") documentRequests += 1; });
      page.on("request", async (request) => { if (new URL(request.url()).pathname === "/shop" && request.resourceType() !== "document") xInertia.push((await request.allHeaders())["x-inertia"] || null); });
      await page.goto(`http://127.0.0.1:${address.port}/`, { waitUntil: "load" });
      const coldType = await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.type || null);
      const documentsBeforeWarm = documentRequests;
      await page.locator("#shop").click();
      await page.waitForURL("**/shop");
      if (!xInertia.includes("true")) throw new Error("Self-test did not observe X-Inertia: true.");
      const documentsAfterWarm = documentRequests;
      const afterWarm = await page.evaluate(() => ({ navigationType: performance.getEntriesByType("navigation")[0]?.type || null, page: document.querySelector("main")?.dataset.page, header: window.__inertiaHeader || null }));
      const nav = page.waitForNavigation({ waitUntil: "load" });
      await Promise.all([nav, cdp.send("Page.reload", { ignoreCache: true })]);
      const hardRefreshType = await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.type || null);
      if (coldType !== "navigate" || documentsBeforeWarm !== 1 || documentsAfterWarm !== 1 || afterWarm.page !== "Shop" || afterWarm.navigationType !== "navigate" || hardRefreshType !== "reload" || documentRequests !== 2) throw new Error("Self-test cache mode distinction failed.");
      const warmHeader = xInertia.at(-1);
      if (warmHeader !== "true") throw new Error("Self-test recorded an invalid warm Inertia header.");
      reports.push({ viewport: viewportName, dimensions: [viewport.width, viewport.height], profile: profileName, coldDocument: { label: "COLD BROWSER CACHE", navigationType: coldType, freshContext: true, browserCache: "normal enabled" }, warmInertia: { header: warmHeader, documentNavigation: false, documentRequestsBefore: documentsBeforeWarm, documentRequestsAfter: documentsAfterWarm, destination: afterWarm.page }, hardRefresh: { label: "HARD REFRESH", navigationType: hardRefreshType, cacheBypassed: true, documentRequests: documentRequests }, passed: true });
      await context.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  const dir = await evidenceDirectory(args);
  await mkdir(dir, { recursive: true });
  const outputPath = path.join(dir, `perf-harness-self-test-${Date.now()}.json`);
  await writeFile(outputPath, JSON.stringify({ schemaVersion: 1, generatedAt: new Date().toISOString(), environment: "HARNESS SELF-TEST — NOT PRODUCT PERFORMANCE EVIDENCE", chromeVersion, reports }, null, 2), "utf8");
  console.log(JSON.stringify({ selfTest: "PASS", requestPhaseRegressionTests: { passed: requestPhaseTests.length, cases: requestPhaseTests }, hostMetadataPolicy: "PASS — missing/default validity and conflict metadata fail closed", evidence: outputPath, reports }, null, 2));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(HELP.trim()); return; }
  if (args.selfTest) { await runSelfTest(args); return; }
  validateOptions(args);
  await runMeasurement(args);
}

main().catch((error) => {
  console.error(`PERF HARNESS FAILED: ${error.stack || error.message || error}`);
  process.exitCode = 1;
});
