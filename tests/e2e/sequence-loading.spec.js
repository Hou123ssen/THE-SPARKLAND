import { test, expect } from "@playwright/test";

const initialLoader = "[data-sparkland-initial-loader]";
const legacySceneLabels = [
  'canvas[aria-label="The Sparkland cinematic eyewear sequence"]',
  'canvas[aria-label="The Sparkland collection unfolding sequence"]',
];

function observePage(page) {
  const requests = [];
  const failures = [];
  const errors = [];

  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  page.on("requestfailed", (request) => failures.push(`${request.url()} ${request.failure()?.errorText ?? "failed"}`));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });

  return { requests, failures, errors };
}

test.describe("Home V2 shell replaces Home cinematic scenes", () => {
  test("shows one Navbar and a semantic Home shell without legacy scene playback", async ({ page }, testInfo) => {
    const { requests, failures, errors } = observePage(page);

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.locator("main#main-content").waitFor({ state: "attached" });
    await page.locator(initialLoader).waitFor({ state: "detached", timeout: 15000 });

    await expect(page.locator("nav[aria-label='Primary navigation']")).toHaveCount(1);
    await expect(page.locator("main#main-content")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "The Sparkland home" })).toBeVisible();

    for (const selector of legacySceneLabels) await expect(page.locator(selector)).toHaveCount(0);
    await expect(page.locator("main#main-content")).toBeEmpty();

    const sequenceRequests = requests.filter((path) => /\/(?:hero-sequence|collection-sequence)\//.test(path));
    const homeSceneRequests = sequenceRequests.filter((path) => path !== "/images/hero-sequence/ezgif-frame-001.png");
    expect(homeSceneRequests).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width);
    expect(failures).toEqual([]);
    expect(errors).toEqual([]);

    const screenshot = testInfo.outputPath(`home-v2-shell-${page.viewportSize().width}.png`);
    await page.screenshot({ path: screenshot });
    console.log(`HOME01_SHELL ${JSON.stringify({ viewport: page.viewportSize(), sequenceRequests, screenshot })}`);
  });

  test("reduced motion keeps the Home shell usable without mounting legacy scenes", async ({ browser }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-390", "Reduced-motion Home shell check runs once at the primary mobile width.");
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const { requests, failures, errors } = observePage(page);

    try {
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await page.locator("main#main-content").waitFor({ state: "attached" });
      await page.locator(initialLoader).waitFor({ state: "detached", timeout: 15000 });

      await expect(page.locator("nav[aria-label='Primary navigation']")).toHaveCount(1);
      await expect(page.getByRole("link", { name: "The Sparkland home" })).toBeVisible();
      for (const selector of legacySceneLabels) await expect(page.locator(selector)).toHaveCount(0);
      expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBeTruthy();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

      const sequenceRequests = requests.filter((path) => /\/(?:hero-sequence|collection-sequence)\//.test(path));
      expect(sequenceRequests.filter((path) => path !== "/images/hero-sequence/ezgif-frame-001.png")).toEqual([]);
      expect(failures).toEqual([]);
      expect(errors).toEqual([]);

      const screenshot = testInfo.outputPath("home-v2-shell-reduced-390.png");
      await page.screenshot({ path: screenshot });
      console.log(`HOME01_REDUCED ${JSON.stringify({ sequenceRequests, screenshot })}`);
    } finally {
      await context.close();
    }
  });
});
