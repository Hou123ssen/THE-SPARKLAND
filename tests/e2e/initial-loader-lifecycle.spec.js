import { test, expect } from "@playwright/test";

const constrainedMobile = { latency: 100, downloadThroughput: 1_000_000, uploadThroughput: 125_000, connectionType: "cellular3g" };
const selector = "[data-sparkland-initial-loader]";

async function applyConstrainedProfile(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, ...constrainedMobile });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
}

async function installLifecycleAudit(page) {
  await page.addInitScript(() => {
    window.__initialLoaderAudit = [];
    window.__initialLoaderAuditSeen = false;
    const record = (reason) => {
      const loader = document.querySelector("[data-sparkland-initial-loader]");
      if (!loader) {
        if (window.__initialLoaderAuditSeen && !window.__initialLoaderAudit.some((entry) => entry.reason === "unmounted")) {
          window.__initialLoaderAudit.push({ reason: "unmounted", at: performance.now() });
        }
        return;
      }
      window.__initialLoaderAuditSeen = true;
      const style = getComputedStyle(loader);
      const logo = loader.querySelector("img");
      const entry = {
        reason,
        at: performance.now(),
        state: loader.getAttribute("data-loader-state"),
        clipPath: style.clipPath,
        opacity: style.opacity,
        pointerEvents: style.pointerEvents,
        appInert: document.getElementById("sparkland-app-shell")?.hasAttribute("inert") ?? false,
        bodyOverflow: document.body?.style.overflow ?? "",
        logoSrc: logo?.currentSrc || logo?.src || null,
        logoOpacity: logo ? getComputedStyle(logo).opacity : null,
        logoComplete: logo?.complete ?? false,
        logoWidth: logo?.naturalWidth ?? 0,
      };
      window.__initialLoaderAudit.push(entry);
    };
    new MutationObserver((records) => {
      if (records.some((record) => record.type === "childList" || record.attributeName === "data-loader-state" || record.target.closest?.("[data-sparkland-initial-loader]"))) record("mutation");
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-loader-state", "style", "inert"] });
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__initialLoaderAudit.push({ reason: entry.name, at: entry.startTime });
      }).observe({ type: "paint", buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__initialLoaderAudit.push({ reason: "layout-shift", at: entry.startTime, value: entry.value, hadRecentInput: entry.hadRecentInput });
      }).observe({ type: "layout-shift", buffered: true });
    } catch {}
    record("bootstrap");
  });
}

test.describe("initial document loader lifecycle", () => {
  test("Collections reveals already-painted content through the resolved exit", async ({ page }, testInfo) => {
    await applyConstrainedProfile(page);
    await installLifecycleAudit(page);
    const errors = [];
    const failures = [];
    const homeFrameRequests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("requestfailed", (request) => failures.push(`${request.url()} ${request.failure()?.errorText ?? "failed"}`));
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/images/hero-sequence/ezgif-frame-001.png") homeFrameRequests.push(request.url());
    });

    await page.goto("/collections", { waitUntil: "domcontentloaded" });
    await page.locator(selector).waitFor({ state: "attached" });
    await page.locator("main").waitFor({ state: "visible" });

    const dimensions = page.viewportSize();
    const diagonal = Math.hypot(dimensions.width, dimensions.height);
    const halfDiagonal = diagonal / Math.SQRT2;
    const fullCoverRadiusPercent = (diagonal / 2 / halfDiagonal) * 100;
    const loader = page.locator(selector);
    const activeShot = testInfo.outputPath(`collections-${dimensions.width}-loader-active.png`);
    await expect(loader).toHaveAttribute("data-loader-state", "active");
    await page.screenshot({ path: activeShot });
    const exposedHandle = await page.waitForFunction((threshold) => {
      const node = document.querySelector("[data-sparkland-initial-loader]");
      if (!node) return false;
      const clip = getComputedStyle(node).clipPath;
      const radiusPercent = Number(clip.match(/circle\(([\d.]+)%/)?.[1] ?? 150);
      return radiusPercent < threshold ? {
        exposed: true,
        radiusPercent,
        state: node.getAttribute("data-loader-state"),
        appInert: document.getElementById("sparkland-app-shell")?.hasAttribute("inert") ?? false,
        bodyOverflow: document.body.style.overflow,
        imageOpacity: getComputedStyle(node.querySelector("img")).opacity,
        canvasOpacity: getComputedStyle(node.querySelector("canvas")).opacity,
        settledScale: new DOMMatrixReadOnly(getComputedStyle(node.firstElementChild).transform).a,
        at: performance.now(),
      } : false;
    }, fullCoverRadiusPercent, { polling: 50, timeout: 15000 });
    const firstExposure = await exposedHandle.jsonValue();
    expect(firstExposure.state).toBe("exiting");
    expect(firstExposure.radiusPercent).toBeLessThan(fullCoverRadiusPercent);
    expect(firstExposure.appInert).toBe(false);
    expect(firstExposure.bodyOverflow).toBe("");
    expect(firstExposure.imageOpacity).toBe("1");
    expect(firstExposure.canvasOpacity).toBe("0");
    expect(firstExposure.settledScale).toBeCloseTo(1, 3);
    const revealShot = testInfo.outputPath(`collections-${dimensions.width}-revealing.png`);
    await page.screenshot({ path: revealShot });
    await loader.waitFor({ state: "detached" });

    await expect(page.locator("main")).toBeVisible();
    const interactionTarget = page.getByRole("button", { name: "Open shopping bag" });
    await expect(interactionTarget).toBeVisible();
    await interactionTarget.focus();
    await expect.poll(() => interactionTarget.evaluate((node) => document.activeElement === node)).toBeTruthy();
    await expect.poll(() => page.evaluate(() => ({ inert: document.getElementById("sparkland-app-shell")?.hasAttribute("inert") ?? false, overflow: document.body.style.overflow }))).toEqual({ inert: false, overflow: "" });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth === innerWidth)).toBeTruthy();
    await page.mouse.wheel(0, 250);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
    expect(failures).toEqual([]);
    expect(homeFrameRequests).toEqual([]);
    const audit = await page.evaluate(() => window.__initialLoaderAudit);
    expect(audit.some((entry) => entry.state === "exiting")).toBeTruthy();
    expect(audit.some((entry) => entry.reason === "unmounted")).toBeTruthy();
    const cls = audit.filter((entry) => entry.reason === "layout-shift" && !entry.hadRecentInput).reduce((sum, entry) => sum + entry.value, 0);
    console.log(`PERF10A_COLLECTIONS ${JSON.stringify({ viewport: dimensions, fcp: audit.find((entry) => entry.reason === "first-contentful-paint")?.at ?? null, resolved: audit.find((entry) => entry.state === "resolved")?.at ?? null, exiting: audit.find((entry) => entry.state === "exiting")?.at ?? null, firstExposure, unmounted: audit.find((entry) => entry.reason === "unmounted")?.at ?? null, cls, fullCoverRadiusPercent, screenshots: [activeShot, revealShot] })}`);
  });

  test("internal Inertia navigation does not replay the intro and hard reload does", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "Navigation and reload lifecycle runs once on desktop Chrome.");
    await installLifecycleAudit(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const initialComponent = await page.locator('script[data-page="app"]').evaluate((node) => JSON.parse(node.textContent).component);
    expect(initialComponent).toBe("Home");
    await page.locator(selector).waitFor({ state: "attached" });
    await page.locator(selector).waitFor({ state: "detached", timeout: 15000 });

    let inertiaRequest = false;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/shop" && request.headers()["x-inertia"] === "true") inertiaRequest = true;
    });
    await page.getByRole("link", { name: "Shop", exact: true }).first().click();
    await expect(page).toHaveURL(/\/shop$/);
    await expect.poll(() => inertiaRequest).toBeTruthy();
    await expect(page.locator(selector)).toHaveCount(0);
    const internalScreenshot = testInfo.outputPath("internal-shop-no-intro.png");
    await page.screenshot({ path: internalScreenshot });

    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(selector).waitFor({ state: "attached", timeout: 15000 });
    await page.locator(selector).waitFor({ state: "detached", timeout: 15000 });
    console.log(`PERF10A_NAVIGATION ${JSON.stringify({ inertiaRequest, hardReloadReplayed: true, screenshot: internalScreenshot })}`);
  });

  test("reduced motion keeps the sharp logo and exits without a pixel build", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-390", "Reduced-motion check runs once at the primary mobile width.");
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    await applyConstrainedProfile(page);
    await installLifecycleAudit(page);
    try {
      await page.goto("/collections", { waitUntil: "domcontentloaded" });
      const logoReadiness = await page.waitForFunction(() => {
        const loader = document.querySelector("[data-sparkland-initial-loader]");
        const logo = loader?.querySelector("img");
        if (!loader || !logo?.complete || logo.naturalWidth <= 0 || getComputedStyle(logo).opacity !== "1") return false;
        const canvas = loader.querySelector("canvas");
        return { src: logo.currentSrc, complete: logo.complete, width: logo.naturalWidth, height: logo.naturalHeight, state: loader.getAttribute("data-loader-state"), canvasOpacity: canvas ? getComputedStyle(canvas).opacity : null };
      }, null, { timeout: 15000 });
      const logo = await logoReadiness.jsonValue();
      expect(logo.src).toMatch(/\/images\/sparkland-logo\.webp$/);
      expect(logo.width).toBeGreaterThan(0);
      expect(logo.canvasOpacity).toBe("0");
      const logoScreenshot = testInfo.outputPath("reduced-motion-logo-visible.png");
      await page.screenshot({ path: logoScreenshot });
      await page.locator(selector).waitFor({ state: "detached", timeout: 15000 });
      await expect(page.locator("main")).toBeVisible();
      expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBeTruthy();
      const audit = await page.evaluate(() => window.__initialLoaderAudit);
      const screenshot = testInfo.outputPath("reduced-motion-content-visible.png");
      await page.screenshot({ path: screenshot });
      console.log(`PERF10A_REDUCED ${JSON.stringify({ logo, logoScreenshot, screenshot, phases: audit.filter((entry) => ["resolved", "exiting", "unmounted"].includes(entry.state) || entry.reason === "unmounted") })}`);
    } finally {
      await context.close();
    }
  });
});
