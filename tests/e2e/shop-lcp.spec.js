import { test, expect } from "@playwright/test";

const heroPath = "/images/responsive/shop-demo/hero-main-";
const expectedCandidate = (width) => width <= 320 ? "hero-main-320.webp" : width <= 430 ? "hero-main-480.webp" : "hero-main-881.webp";

test("Shop hero preload matches its responsive image and stays route-scoped", async ({ page }, testInfo) => {
  const requests = [];
  const responses = [];
  const homeSequenceRequests = [];
  const errors = [];
  const warnings = [];
  const failures = [];
  await page.addInitScript(() => {
    window.__shopHeroCls = 0;
    window.__shopHeroInsertedAt = null;
    window.__shopHeroLcp = null;
    window.__shopLoaderAudit = [];
    let loaderWasMounted = false;
    const recordLoaderState = () => {
      const loader = document.querySelector("[data-sparkland-initial-loader]");
      if (!loader) {
        if (loaderWasMounted && !window.__shopLoaderAudit.some((entry) => entry.reason === "unmounted")) window.__shopLoaderAudit.push({ reason: "unmounted", at: performance.now() });
        return;
      }
      loaderWasMounted = true;
      const radius = Number(getComputedStyle(loader).clipPath.match(/circle\(([\d.]+)%/)?.[1] ?? 150);
      window.__shopLoaderAudit.push({ state: loader.getAttribute("data-loader-state"), radius, at: performance.now() });
    };
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        const images = node.matches?.("img") ? [node, ...node.querySelectorAll("img")] : [...(node.querySelectorAll?.("img") ?? [])];
        if (window.__shopHeroInsertedAt === null && images.some((image) => image.getAttribute("src") === "/images/shop-demo/hero-main.png")) window.__shopHeroInsertedAt = performance.now();
      }
      recordLoaderState();
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "data-loader-state"] });
    recordLoaderState();
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__shopHeroCls += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__shopHeroLcp = { at: entry.startTime, url: entry.url || null, elementSrc: entry.element?.currentSrc || null };
      }).observe({ type: "largest-contentful-paint", buffered: true });
    } catch {}
  });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes(heroPath)) requests.push(request.url());
    if (new URL(request.url()).pathname.includes("/images/hero-sequence/")) homeSequenceRequests.push(request.url());
  });
  page.on("response", async (response) => {
    if (new URL(response.url()).pathname.includes(heroPath)) responses.push({ url: response.url(), status: response.status(), contentType: (await response.allHeaders())["content-type"] || null });
  });
  page.on("requestfailed", (request) => failures.push(`${request.url()} ${request.failure()?.errorText ?? "failed"}`));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
    if (message.type() === "warning") warnings.push(message.text());
  });

  await page.goto("/shop", { waitUntil: "domcontentloaded" });
  const loaderAuditHandle = await page.waitForFunction(() => {
    const audit = window.__shopLoaderAudit || [];
    const exposedExit = audit.some((entry) => entry.state === "exiting" && entry.radius < 70.7107 && entry.radius > 0);
    const unmounted = audit.some((entry) => entry.reason === "unmounted");
    return exposedExit && unmounted ? audit : false;
  }, null, { timeout: 15000 });
  const loaderAudit = await loaderAuditHandle.jsonValue();
  const exposureState = loaderAudit.find((entry) => entry.state === "exiting" && entry.radius < 70.7107 && entry.radius > 0);
  const hero = page.locator('img[src="/images/shop-demo/hero-main.png"]');
  await hero.waitFor({ state: "attached" });
  await page.waitForFunction(() => {
    const image = document.querySelector('img[src="/images/shop-demo/hero-main.png"]');
    return image?.complete && image.naturalWidth > 0;
  });

  const delivery = await page.evaluate(() => {
    const image = document.querySelector('img[src="/images/shop-demo/hero-main.png"]');
    const source = image.closest("picture").querySelector('source[type="image/webp"]');
    const preload = document.querySelector('link[rel="preload"][as="image"][type="image/webp"]');
    const rect = image.getBoundingClientRect();
    return {
      preload: preload ? { href: preload.getAttribute("href"), srcset: preload.getAttribute("imagesrcset"), sizes: preload.getAttribute("imagesizes"), type: preload.getAttribute("type") } : null,
      source: { srcset: source.getAttribute("srcset"), sizes: source.getAttribute("sizes") },
      image: { src: image.getAttribute("src"), currentSrc: image.currentSrc, sizes: image.sizes, loading: image.loading, fetchpriority: image.getAttribute("fetchpriority"), width: rect.width, height: rect.height },
      lcp: window.__shopHeroLcp,
      cls: window.__shopHeroCls,
      imageInsertedAt: window.__shopHeroInsertedAt,
      heroResource: performance.getEntriesByType("resource").filter((entry) => new URL(entry.name).pathname.includes("/shop-demo/hero-main-")).map((entry) => ({ url: entry.name, initiatorType: entry.initiatorType, startTime: entry.startTime, responseStart: entry.responseStart, responseEnd: entry.responseEnd, transferSize: entry.transferSize, encodedBodySize: entry.encodedBodySize, decodedBodySize: entry.decodedBodySize }))[0] || null,
    };
  });

  expect(delivery.preload).not.toBeNull();
  expect(delivery.preload.srcset).toBe(delivery.source.srcset);
  expect(delivery.preload.sizes).toBe(delivery.source.sizes);
  expect(delivery.image.sizes).toBe(delivery.source.sizes);
  expect(delivery.image.loading).toBe("eager");
  expect(delivery.image.fetchpriority).toBe("high");
  expect(delivery.image.currentSrc).toContain(expectedCandidate(page.viewportSize().width));
  expect(delivery.image.currentSrc).toContain(".webp");
  expect(delivery.heroResource?.initiatorType).toBe("link");
  expect(delivery.heroResource?.startTime).toBeLessThan(delivery.imageInsertedAt);
  expect(loaderAudit.some((entry) => entry.state === "active")).toBeTruthy();
  expect(loaderAudit.some((entry) => entry.state === "exiting" && entry.radius < 70.7107 && entry.radius > 0)).toBeTruthy();
  expect(loaderAudit.at(-1)?.reason).toBe("unmounted");
  expect(requests).toEqual([delivery.image.currentSrc]);
  expect(responses).toEqual([{ url: delivery.image.currentSrc, status: 200, contentType: "image/webp" }]);
  expect(failures).toEqual([]);
  expect(errors).toEqual([]);
  expect(warnings).toEqual([]);
  expect(homeSequenceRequests).toEqual([]);
  expect(delivery.cls).toBeLessThan(page.viewportSize().width <= 430 ? 0.02 : 0.001);
  await expect(page.locator("#shop-heading")).toBeVisible();
  await expect.poll(() => page.evaluate(() => ({ inert: document.getElementById("sparkland-app-shell")?.hasAttribute("inert") ?? false, overflow: document.body.style.overflow }))).toEqual({ inert: false, overflow: "" });
  const shopScreenshot = testInfo.outputPath(`shop-${page.viewportSize().width}-hero-ready.png`);
  await page.screenshot({ path: shopScreenshot });

  const requestsBeforeNonShopRoutes = requests.length;
  for (const route of ["/", "/collections", "/products/axis-01", "/bag", "/checkout"]) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page.locator('link[rel="preload"][as="image"][type="image/webp"]')).toHaveCount(0);
    expect(requests).toHaveLength(requestsBeforeNonShopRoutes);
  }

  console.log(`PERF10B_SHOP_HERO ${JSON.stringify({ viewport: page.viewportSize(), ...delivery, exposure: exposureState, loaderAudit, requestCount: requests.length, response: responses[0], consoleWarnings: warnings, screenshot: shopScreenshot, preloadAbsentOn: ["/", "/collections", "/products/axis-01", "/bag", "/checkout"] })}`);
});
