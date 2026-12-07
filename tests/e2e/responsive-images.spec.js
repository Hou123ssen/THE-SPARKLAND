import { test, expect } from "@playwright/test";
import { statSync } from "node:fs";
import path from "node:path";

const pages = [
  { path: "/", source: "/images/sparkland-logo.webp" },
  { path: "/shop", source: "/images/shop-demo/hero-main.png", responsive: true },
  { path: "/collections", source: "/images/collections-demo/hero-main.png", responsive: true },
  { path: "/collections/essential-forms", source: "/images/collections-demo/collection-01.png", responsive: true },
  { path: "/products/axis-01", source: "/images/glasses-front.png", responsive: true },
];

test("storefront image delivery remains responsive and stable across primary routes", async ({ browser }, testInfo) => {
  const consoleErrors = [];
  const failedRequests = [];
  const failedResponses = [];
  const results = [];
  const { viewport, isMobile, deviceScaleFactor } = testInfo.project.use;

  for (const entry of pages) {
    // A fresh context per route ensures route byte totals are cold-cache measurements.
    const context = await browser.newContext({ viewport, isMobile, deviceScaleFactor, reducedMotion: "reduce" });
    await context.addInitScript(() => {
      window.__perf02Cls = 0;
      window.__perf02LayoutShifts = [];
      window.__perf02Lcp = null;
      try {
        new PerformanceObserver((entries) => {
          for (const entry of entries.getEntries()) {
            if (entry.hadRecentInput) continue;
            window.__perf02Cls += entry.value;
            window.__perf02LayoutShifts.push({
              value: entry.value,
              sources: entry.sources?.map(({ node, previousRect, currentRect }) => ({
                tag: node?.tagName ?? null,
                className: typeof node?.className === "string" ? node.className.slice(0, 120) : "",
                previousRect,
                currentRect,
              })) ?? [],
            });
          }
        }).observe({ type: "layout-shift", buffered: true });
        new PerformanceObserver((entries) => {
          const entry = entries.getEntries().at(-1);
          if (entry) window.__perf02Lcp = { startTime: entry.startTime, size: entry.size, tagName: entry.element?.tagName ?? null, currentSrc: entry.element?.currentSrc ?? null };
        }).observe({ type: "largest-contentful-paint", buffered: true });
      } catch {}
    });

    const page = await context.newPage();
    page.on("pageerror", (error) => consoleErrors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
    page.on("requestfailed", (request) => failedRequests.push(`${request.url()} ${request.failure()?.errorText ?? "failed"}`));
    page.on("response", (response) => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });

    try {
      const response = await page.goto(entry.path, { waitUntil: "load" });
      expect(response?.status()).toBe(200);
      await expect(page.locator("body")).toBeVisible();
      const image = page.locator(`img[src="${entry.source}"]`).first();
      await expect(image).toBeAttached();
      await image.evaluate((element) => element.decode());
      await page.evaluate(() => document.fonts.ready);

      const state = await page.evaluate(() => {
        const invalidSrcsets = [...document.querySelectorAll("source[srcset], img[srcset]")]
          .flatMap((element) => element.srcset.split(","))
          .filter((candidate) => candidate.trim() !== "" && !/^\s*\S+\s+\d+w\s*$/.test(candidate));
        const imageResources = [...new Map(performance.getEntriesByType("resource")
          .filter((entry) => /\.(png|jpe?g|webp|avif)(\?|$)/i.test(entry.name))
          .map((entry) => [entry.name, entry])).values()];
        const loadedImages = [...document.images].filter((element) => element.currentSrc).map((element) => ({
          src: element.getAttribute("src"),
          currentSrc: element.currentSrc,
          naturalWidth: element.naturalWidth,
          naturalHeight: element.naturalHeight,
          renderedWidth: Math.round(element.getBoundingClientRect().width),
          loading: element.loading,
          sizes: element.sizes,
        }));
      return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          invalidSrcsets,
          loadedImages,
          imageBytes: imageResources.reduce((total, entry) => total + entry.transferSize, 0),
          imageResources: imageResources.map((entry) => ({ url: entry.name, transferSize: entry.transferSize })),
          responsiveBytes: imageResources.filter((entry) => entry.name.includes("/images/responsive/")).reduce((total, entry) => total + entry.transferSize, 0),
          cls: window.__perf02Cls,
          layoutShifts: window.__perf02LayoutShifts,
          lcp: window.__perf02Lcp,
        };
      });

      expect(state.overflow).toBeFalsy();
      expect(state.invalidSrcsets).toEqual([]);
      expect(Number.isFinite(state.cls)).toBeTruthy();
      expect(state.layoutShifts.some((shift) => shift.sources.some((source) => source.tag === "IMG"))).toBeFalsy();
      const selected = await image.evaluate((element) => element.currentSrc);
      if (entry.responsive) expect(selected).toContain("/images/responsive/");
      const sourcePaths = [...new Set(state.loadedImages
        .filter(({ currentSrc }) => currentSrc.includes("/images/responsive/"))
        .map(({ src }) => new URL(src, "http://localhost").pathname)
        .filter((pathname) => pathname.startsWith("/images/")))];
      const originalSourceBytes = sourcePaths.reduce((total, pathname) => {
        const sourcePath = path.resolve("public", ...pathname.replace(/^\/+/, "").split("/"));
        return total + statSync(sourcePath).size;
      }, 0);
      const baselineBytes = state.imageBytes - state.responsiveBytes + originalSourceBytes;
      results.push({ route: entry.path, selected, imageBytes: state.imageBytes, baselineBytes, responsiveBytes: state.responsiveBytes, cls: state.cls, layoutShifts: state.layoutShifts, lcp: state.lcp, images: state.loadedImages, resources: state.imageResources });

      const routeName = entry.path === "/" ? "home" : entry.path.split("/").filter(Boolean).join("-");
      await page.screenshot({ path: testInfo.outputPath(`${testInfo.project.name}-${routeName}.png`) });
    } finally {
      await context.close();
    }
  }

  expect(consoleErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
  expect(failedResponses).toEqual([]);
  console.log(`PERF02_IMAGE_DELIVERY ${JSON.stringify({ viewport, routes: results.map(({ route, selected, imageBytes, baselineBytes, responsiveBytes, cls, layoutShifts, lcp }) => ({ route, selected, imageBytes, baselineBytes, responsiveBytes, cls, layoutShifts, lcp })) })}`);
  console.log(`PERF02_IMAGE_SOURCES ${JSON.stringify({ viewport, routes: results.map(({ route, images }) => ({ route, images })) })}`);
});

test("constrained 390px Shop keeps its critical image responsive", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-390", "Constrained-network verification runs once at the primary mobile width.");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: 187500,
    uploadThroughput: 62500,
    connectionType: "cellular3g",
  });
  await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const heroNetworkEvents = [];
  page.on("request", (request) => {
    if (request.url().includes("/images/responsive/shop-demo/hero-main-")) heroNetworkEvents.push({ event: "request", atMs: Math.round(performance.now()) });
  });
  page.on("response", (response) => {
    if (response.url().includes("/images/responsive/shop-demo/hero-main-")) heroNetworkEvents.push({ event: "response", atMs: Math.round(performance.now()), status: response.status(), contentType: response.headers()["content-type"] });
  });

  try {
    const startedAt = performance.now();
    const criticalHeroResponse = page.waitForResponse((response) =>
      response.url().includes("/images/responsive/shop-demo/hero-main-") && response.status() === 200,
    );
    const response = await page.goto("/shop", { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    const hero = page.locator('img[src="/images/shop-demo/hero-main.png"]').first();
    await criticalHeroResponse;
    await hero.evaluate((image) => image.decode());
    const result = await hero.evaluate((image) => ({
      selected: image.currentSrc,
      naturalWidth: image.naturalWidth,
      renderedWidth: Math.round(image.getBoundingClientRect().width),
      loading: image.loading,
      sizes: image.sizes,
      resource: performance.getEntriesByName(image.currentSrc).map((entry) => ({ startTime: Math.round(entry.startTime), responseEnd: Math.round(entry.responseEnd), transferSize: entry.transferSize })),
    }));
    const readyMs = Math.round(performance.now() - startedAt);
    expect(result.selected).toContain("/images/responsive/");
    expect(result.loading).toBe("eager");
    console.log(`PERF02_CONSTRAINED_NETWORK ${JSON.stringify({ viewport: 390, latencyMs: 150, downloadKbps: 1500, cpuThrottle: 4, heroReadyMs: readyMs, heroNetworkEvents, ...result })}`);
  } finally {
    await session.detach();
    await context.close();
  }
});
