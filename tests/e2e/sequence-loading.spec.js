import { test, expect } from "@playwright/test";

const sequenceRequest = /\/images\/(hero-sequence|collection-sequence)\/[^/?]+\.png(?:\?.*)?$/;
const frameName = (url) => new URL(url).pathname.split("/").at(-1);

async function observeHome(page) {
  const requests = [];
  const failures = [];
  const errors = [];
  await page.addInitScript(() => {
    window.__cinematicSequenceAudit = { heroDraws: 0, collectionDraws: 0, firstHeroDrawMs: null, firstCollectionDrawMs: null };
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      const name = this.canvas?.getAttribute("aria-label");
      const audit = window.__cinematicSequenceAudit;
      if (name === "The Sparkland cinematic eyewear sequence") {
        audit.heroDraws += 1;
        audit.firstHeroDrawMs ??= performance.now();
      } else if (name === "The Sparkland collection unfolding sequence") {
        audit.collectionDraws += 1;
        audit.firstCollectionDrawMs ??= performance.now();
      }
      return original.apply(this, args);
    };
  });
  page.on("request", (request) => { if (sequenceRequest.test(request.url())) requests.push({ url: request.url(), startedAt: Date.now() }); });
  page.on("requestfailed", (request) => failures.push(`${request.url()} ${request.failure()?.errorText ?? "failed"}`));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  return { requests, failures, errors };
}

test.describe("cinematic sequence loading", () => {
  test("idle Home entry requests only critical Hero frames and no distant Collection frames", async ({ page }) => {
    const { requests, failures, errors } = await observeHome(page);
    const started = Date.now();
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.locator("[data-sparkland-initial-loader]").waitFor({ state: "detached", timeout: 12000 });
    await expect.poll(() => page.evaluate(() => window.__cinematicSequenceAudit.heroDraws), { timeout: 15000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1800);

    const initial = await page.evaluate(() => ({
      audit: window.__cinematicSequenceAudit,
      collectionTop: document.querySelector('canvas[aria-label="The Sparkland collection unfolding sequence"]')?.getBoundingClientRect().top,
      fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null,
      lcp: performance.getEntriesByType("largest-contentful-paint").at(-1)?.startTime ?? null,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    const hero = requests.filter((request) => new URL(request.url).pathname.includes("/hero-sequence/"));
    const collections = requests.filter((request) => new URL(request.url).pathname.includes("/collection-sequence/"));
    expect(hero.length).toBeGreaterThanOrEqual(1);
    expect(hero.length).toBeLessThanOrEqual(7); // six startup frames; frame 001 may be shared with Brand Intro readiness.
    expect(collections).toHaveLength(0);
    expect(initial.collectionTop).toBeGreaterThan(await page.evaluate(() => innerHeight));
    expect(initial.scrollWidth).toBe(await page.evaluate(() => innerWidth));
    expect(failures).toEqual([]);
    expect(errors).toEqual([]);
    console.log(`PERF01_IDLE ${JSON.stringify({ width: page.viewportSize().width, elapsedMs: Date.now() - started, heroRequests: hero.length, collectionRequests: collections.length, firstHeroDrawMs: initial.audit.firstHeroDrawMs, fcp: initial.fcp, lcp: initial.lcp, collectionTop: initial.collectionTop })}`);
  });

  test("scroll demand loads Hero progressively and gates Collection before entry", async ({ page }) => {
    const { requests, failures, errors } = await observeHome(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.locator("[data-sparkland-initial-loader]").waitFor({ state: "detached", timeout: 12000 });
    await expect.poll(() => page.evaluate(() => window.__cinematicSequenceAudit.heroDraws), { timeout: 15000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1200);
    const initialHeroCount = requests.filter((request) => request.url.includes("/hero-sequence/")).length;
    const initialCollectionCount = requests.filter((request) => request.url.includes("/collection-sequence/")).length;
    expect(initialCollectionCount).toBe(0);

    await page.mouse.wheel(0, 450);
    await expect.poll(() => requests.filter((request) => request.url.includes("/hero-sequence/")).length, { timeout: 8000 }).toBeGreaterThan(initialHeroCount);

    // The Collection starts well below the fold. Keep using browser wheel input
    // until its measured proximity threshold is reached instead of assuming one
    // fixed wheel event is enough at every viewport height.
    const initialCollectionTop = await page.locator('canvas[aria-label="The Sparkland collection unfolding sequence"]').evaluate((canvas) => canvas.getBoundingClientRect().top + scrollY);
    const preloadThreshold = initialCollectionTop - page.viewportSize().height - 1400;
    for (let index = 0; index < 12; index += 1) {
      if (requests.some((request) => request.url.includes("/collection-sequence/"))) break;
      const currentY = await page.evaluate(() => scrollY);
      if (currentY >= preloadThreshold) break;
      await page.mouse.wheel(0, Math.min(450, preloadThreshold - currentY + 40));
      await expect.poll(() => page.evaluate(() => scrollY), { timeout: 2500 }).toBeGreaterThan(currentY);
    }
    await expect.poll(() => requests.filter((request) => request.url.includes("/collection-sequence/")).length, { timeout: 8000 }).toBeGreaterThan(0);
    const nearCollection = await page.evaluate(() => ({
      top: document.querySelector('canvas[aria-label="The Sparkland collection unfolding sequence"]')?.getBoundingClientRect().top,
      viewport: innerHeight,
      heroDraws: window.__cinematicSequenceAudit.heroDraws,
    }));
    expect(nearCollection.top).toBeGreaterThan(nearCollection.viewport); // Preload has begun before scene entry.

    // Follow the entire page through the Hero and Collection sequences. This uses
    // real Chrome wheel input and confirms the final frames remain reachable.
    for (let index = 0; index < 40; index += 1) {
      const { y, max } = await page.evaluate(() => ({ y: scrollY, max: document.documentElement.scrollHeight - innerHeight }));
      if (y >= max - 2) break;
      await page.mouse.wheel(0, Math.min(700, max - y + 100));
      await expect.poll(() => page.evaluate(() => scrollY), { timeout: 2500 }).toBeGreaterThan(y);
    }
    await expect.poll(() => page.evaluate(() => scrollY >= document.documentElement.scrollHeight - innerHeight - 3), { timeout: 12000 }).toBeTruthy();
    await expect.poll(() => requests.some((request) => new URL(request.url).pathname === "/images/collection-sequence/frame-080.png.png"), { timeout: 12000 }).toBeTruthy();
    const paths = requests.map((request) => new URL(request.url).pathname);
    expect(paths).toContain("/images/hero-sequence/ezgif-frame-080.png");
    expect(paths).toContain("/images/collection-sequence/frame-080.png.png");
    expect(failures).toEqual([]);
    expect(errors).toEqual([]);
    const end = await page.evaluate(() => ({
      audit: window.__cinematicSequenceAudit,
      scrollWidth: document.documentElement.scrollWidth,
      width: innerWidth,
      heroFrameNames: performance.getEntriesByType("resource").filter((entry) => entry.name.includes("/hero-sequence/")).map((entry) => entry.name.split("/").at(-1)),
      collectionFrameNames: performance.getEntriesByType("resource").filter((entry) => entry.name.includes("/collection-sequence/")).map((entry) => entry.name.split("/").at(-1)),
    }));
    expect(end.audit.heroDraws).toBeGreaterThan(1);
    expect(end.audit.collectionDraws).toBeGreaterThan(0);
    expect(end.scrollWidth).toBe(end.width);
    console.log(`PERF01_SCROLL ${JSON.stringify({ width: page.viewportSize().width, initialHeroCount, initialCollectionCount, nearCollection, end, requests: requests.length })}`);
  });

  test("reduced motion loads a single static frame per sequence", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-390", "Reduced-motion sequence coverage runs once at the primary mobile width.");
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const { requests, failures, errors } = await observeHome(page);
    try {
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await page.locator("[data-sparkland-initial-loader]").waitFor({ state: "detached", timeout: 12000 });
      await expect.poll(() => page.evaluate(() => window.__cinematicSequenceAudit.heroDraws), { timeout: 15000 }).toBeGreaterThan(0);
      await page.waitForTimeout(500);
      const heroBeforeScroll = requests.filter((request) => request.url.includes("/hero-sequence/")).length;
      expect(heroBeforeScroll).toBeLessThanOrEqual(2); // Hero plus Brand Intro readiness may share or duplicate frame 001.
      await page.mouse.wheel(0, 9000);
      await page.waitForTimeout(1800);
      const heroFrames = new Set(requests.filter((request) => request.url.includes("/hero-sequence/")).map((request) => frameName(request.url)));
      const collectionFrames = new Set(requests.filter((request) => request.url.includes("/collection-sequence/")).map((request) => frameName(request.url)));
      expect(heroFrames.size).toBeLessThanOrEqual(2);
      expect(collectionFrames.size).toBeLessThanOrEqual(1);
      expect(failures).toEqual([]);
      expect(errors).toEqual([]);
      console.log(`PERF01_REDUCED ${JSON.stringify({ heroFrames: [...heroFrames], collectionFrames: [...collectionFrames] })}`);
    } finally {
      await context.close();
    }
  });
});
