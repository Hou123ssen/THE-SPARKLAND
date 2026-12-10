import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const stableEvidenceDir = process.env.SPARKLAND_HOME_EVIDENCE_DIR;

async function openHome(page) {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.locator("[data-home-hero]")).toBeVisible();
  await expect(page.locator("[data-sparkland-initial-loader]")).toHaveCount(0);
  await expect(page.locator("[data-home-start-exploring]")).toBeVisible();
}

async function layoutMetrics(page) {
  return page.evaluate(() => {
    const viewportWidth = document.documentElement.clientWidth;
    const main = document.querySelector("main");
    const mainRect = main.getBoundingClientRect();
    return {
      viewportWidth,
      documentWidth: document.documentElement.scrollWidth,
      hero: (() => {
        const rect = document.querySelector("[data-home-hero]").getBoundingClientRect();
        return { left: rect.left, right: rect.right, height: rect.height };
      })(),
      panels: [...document.querySelectorAll("[data-home-exploring-link]")].map((link) => {
        const rect = link.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, height: rect.height };
      }),
      overflowingMainChildren: [...main.querySelectorAll("*")].map((element) => {
        const rect = element.getBoundingClientRect();
        let node = element;
        let clipped = false;
        while (node && node !== main) {
          const style = getComputedStyle(node);
          if ([style.overflowX, style.overflowY].some((value) => value === "hidden" || value === "clip")) clipped = true;
          node = node.parentElement;
        }
        return { tag: element.tagName, text: element.textContent?.trim().slice(0, 48), left: rect.left, right: rect.right, width: rect.width, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, mainLeft: mainRect.left, mainRight: mainRect.right, clipped };
      }).filter((element) => !element.clipped && (element.left < mainRect.left - 1 || element.right > mainRect.right + 1 || element.scrollWidth > element.clientWidth + 1)),
    };
  });
}

async function capture(page, testInfo) {
  const filename = `home-top-${testInfo.project.use.viewport.width}.png`;
  const screenshotPath = stableEvidenceDir
    ? path.join(stableEvidenceDir, filename)
    : testInfo.outputPath(filename);
  mkdirSync(path.dirname(screenshotPath), { recursive: true });
  writeFileSync(screenshotPath, await page.screenshot({ fullPage: true }));
  return screenshotPath;
}

test("Home V2 renders the static Hero and two canonical discovery panels", async ({ page }, testInfo) => {
  const consoleErrors = [];
  const consoleWarnings = [];
  const failedRequests = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
    if (message.type() === "warning") consoleWarnings.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("requestfailed", (request) => failedRequests.push(`${request.method()} ${request.url()}: ${request.failure()?.errorText}`));
  page.on("response", (response) => {
    if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`);
  });

  await openHome(page);

  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("THE SPARKLAND");
  const hero = page.locator("[data-home-hero]");
  await expect(hero).toHaveAttribute("data-home-hero-media", "owner-media");
  const heroImage = hero.locator("img");
  await expect(heroImage).toHaveAttribute("src", "/images/home-v2/home-hero.webp");
  await expect(heroImage).toHaveAttribute("alt", "A man wearing black eyeglasses against a blue sky.");
  await expect(heroImage).toHaveAttribute("loading", "eager");
  await expect(heroImage).toHaveAttribute("fetchpriority", "high");
  await expect.poll(() => heroImage.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => heroImage.evaluate((image) => image.currentSrc)).toContain("/images/responsive/home-v2/home-hero-");
  await expect(heroImage).toHaveAttribute("sizes", "(min-width: 1440px) 1280px, (min-width: 1024px) calc(100vw - 80px), calc(100vw - 32px)");
  const heroSrcset = await hero.locator("source").getAttribute("srcset");
  expect(heroSrcset).toMatch(/\b\d+w\b/);
  expect(heroSrcset.split(",").every((candidate) => /\s\d+w$/.test(candidate.trim()))).toBeTruthy();

  const heroCta = page.getByRole("link", { name: "SHOP ALL FRAMES" }).first();
  await expect(heroCta).toHaveAttribute("href", "/shop");
  await expect(heroCta).toBeVisible();

  const section = page.locator("[data-home-start-exploring]");
  const isDesktop = testInfo.project.use.viewport.width >= 1024;
  await expect(section.getByRole("heading", { level: 2 })).toHaveText("START EXPLORING");
  const sectionSupport = section.locator(".home-v2-exploring__header p");
  await expect(sectionSupport).toHaveText("Two ways to discover The Sparkland.");
  if (isDesktop) await expect(sectionSupport).toBeVisible();
  else await expect(sectionSupport).toBeHidden();
  await expect(section.getByRole("heading", { level: 3 })).toHaveText(["SHOP ALL FRAMES", "EXPLORE COLLECTIONS"]);
  const shopPanel = section.locator('[data-home-exploring-link="shop"]');
  const collectionsPanel = section.locator('[data-home-exploring-link="collections"]');
  await expect(shopPanel.locator("h3")).toHaveText("SHOP ALL FRAMES");
  expect(await shopPanel.locator("h3").evaluate((heading) => heading.innerText)).toBe("SHOP\nALL FRAMES");
  await expect(shopPanel).toHaveAttribute("href", "/shop");
  await expect(collectionsPanel).toHaveAttribute("href", "/collections");
  await expect(shopPanel.locator("img")).toHaveAttribute("src", "/images/home-v2/shop-all-frames.webp");
  await expect(collectionsPanel.locator("img")).toHaveAttribute("src", "/images/home-v2/explore-collections.webp");
  await expect(shopPanel.locator("img")).toHaveAttribute("alt", "Black eyeglass frames on a light studio background.");
  await expect(collectionsPanel.locator("img")).toHaveAttribute("alt", "A woman wearing eyeglasses against a blue background.");

  for (const panel of [shopPanel, collectionsPanel]) {
    const description = panel.locator("article > p");
    const affordance = panel.locator("[data-directional-affordance]");
    await expect(affordance).toHaveCount(1);
    await expect(affordance).toHaveAttribute("aria-hidden", "true");
    await expect(affordance.locator("svg")).toBeVisible();
    await expect(panel.locator("button")).toHaveCount(0);
    if (isDesktop) await expect(description).toBeVisible();
    else await expect(description).toBeHidden();
    const hierarchy = await panel.evaluate((link) => {
      const title = link.querySelector("h3");
      const copy = link.querySelector("article > p");
      const arrow = link.querySelector("[data-directional-affordance]");
      const titleRect = title.getBoundingClientRect();
      const copyRect = copy?.getBoundingClientRect();
      const arrowRect = arrow.getBoundingClientRect();
      const cardRect = link.querySelector("article").getBoundingClientRect();
      return {
        titleBeforeCopy: Boolean(copy && (title.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING)),
        copyBeforeArrow: Boolean(copy && (copy.compareDocumentPosition(arrow) & Node.DOCUMENT_POSITION_FOLLOWING)),
        titleBottom: titleRect.bottom,
        copyBottom: copyRect?.bottom ?? null,
        arrowTop: arrowRect.top,
        arrowCenterX: arrowRect.left + arrowRect.width / 2,
        cardLeft: cardRect.left,
        cardWidth: cardRect.width,
        arrowWidth: arrowRect.width,
        arrowHeight: arrowRect.height,
        arrowRadius: getComputedStyle(arrow).borderRadius,
      };
    });
    expect(hierarchy.titleBeforeCopy).toBeTruthy();
    expect(hierarchy.copyBeforeArrow).toBeTruthy();
    expect(hierarchy.arrowTop).toBeGreaterThan(isDesktop ? hierarchy.copyBottom : hierarchy.titleBottom);
    expect(hierarchy.arrowCenterX).toBeLessThan(hierarchy.cardLeft + hierarchy.cardWidth * 0.48);
    expect(hierarchy.arrowWidth).toBeGreaterThanOrEqual(26);
    expect(hierarchy.arrowWidth).toBeLessThanOrEqual(34);
    expect(hierarchy.arrowHeight).toBe(hierarchy.arrowWidth);
    expect(hierarchy.arrowRadius).toBe("50%");
  }

  const mediaComposition = await section.evaluate((root) => {
    const inspect = (key) => {
      const card = root.querySelector(`[data-home-exploring-link="${key}"] article`);
      const media = card.querySelector(".home-v2-exploring__media");
      const cardRect = card.getBoundingClientRect();
      const mediaRect = media.getBoundingClientRect();
      const cardStyle = getComputedStyle(card);
      return {
        cardBackground: cardStyle.backgroundColor,
        cardRadius: cardStyle.borderRadius,
        mediaBackground: getComputedStyle(media).backgroundColor,
        mediaLeft: mediaRect.left,
        mediaTop: mediaRect.top,
        mediaRight: mediaRect.right,
        mediaBottom: mediaRect.bottom,
        cardLeft: cardRect.left,
        cardTop: cardRect.top,
        cardRight: cardRect.right,
        cardBottom: cardRect.bottom,
        mediaPseudoContent: getComputedStyle(media, "::before").content,
      };
    };
    return { shop: inspect("shop"), collections: inspect("collections") };
  });
  expect(mediaComposition.shop.cardBackground).toBe("rgb(242, 238, 235)");
  expect(mediaComposition.shop.mediaBackground).toBe("rgba(0, 0, 0, 0)");
  expect(mediaComposition.collections.cardRadius).toBe(mediaComposition.shop.cardRadius);
  expect(mediaComposition.collections.mediaLeft).toBe(mediaComposition.collections.cardLeft);
  expect(mediaComposition.collections.mediaTop).toBe(mediaComposition.collections.cardTop);
  expect(mediaComposition.collections.mediaRight).toBe(mediaComposition.collections.cardRight);
  expect(mediaComposition.collections.mediaBottom).toBe(mediaComposition.collections.cardBottom);
  expect(mediaComposition.collections.mediaPseudoContent).toBe("none");

  await shopPanel.scrollIntoViewIfNeeded();
  await expect.poll(() => shopPanel.locator("img").evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await collectionsPanel.scrollIntoViewIfNeeded();
  await expect.poll(() => collectionsPanel.locator("img").evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("main canvas")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));

  const layout = await layoutMetrics(page);
  expect(layout.documentWidth, JSON.stringify(layout)).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.hero.left).toBeGreaterThanOrEqual(0);
  expect(layout.hero.right).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.hero.height).toBeGreaterThan(160);
  expect(layout.panels).toHaveLength(2);
  expect(layout.panels.every((panel) => panel.height >= 44 && panel.left >= 0 && panel.right <= layout.viewportWidth)).toBeTruthy();
  expect(layout.overflowingMainChildren, JSON.stringify(layout.overflowingMainChildren)).toEqual([]);

  await heroCta.focus();
  expect(await heroCta.evaluate((element) => element.matches(":focus-visible"))).toBeTruthy();
  const screenshotPath = await capture(page, testInfo);
  expect(consoleErrors).toEqual([]);
  expect(consoleWarnings).toEqual([]);
  expect(failedRequests).toEqual([]);
  testInfo.annotations.push({ type: "screenshot", description: screenshotPath });
});

test("Home discovery panels remain readable with long labels and omitted optional copy", async ({ page }) => {
  await openHome(page);
  await page.route("**/", async (route) => {
    if (route.request().headers()["x-inertia"]?.toLowerCase() !== "true") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const payload = await response.json();
    payload.props.home.startExploring.items[0].label = "SHOP ALL FRAMES FOR EVERYDAY EYEWEAR AND PERSONAL STYLE";
    payload.props.home.startExploring.items[0].supportingCopy = null;
    payload.props.home.startExploring.items[1].label = "EXPLORE CURATED COLLECTIONS FOR EVERYDAY CLARITY";
    const headers = response.headers();
    delete headers["content-length"];
    delete headers["content-encoding"];
    delete headers["transfer-encoding"];
    headers["content-type"] = "application/json";
    headers["x-inertia"] = "true";
    await route.fulfill({ status: response.status(), headers, body: JSON.stringify(payload) });
  });

  await page.getByRole("link", { name: "The Sparkland home" }).click();
  const shop = page.locator('[data-home-exploring-link="shop"]');
  const collections = page.locator('[data-home-exploring-link="collections"]');
  await expect(shop).toContainText("SHOP ALL FRAMES FOR EVERYDAY EYEWEAR AND PERSONAL STYLE");
  await expect(shop.locator("p")).toHaveCount(0);
  await expect(collections).toContainText("EXPLORE CURATED COLLECTIONS FOR EVERYDAY CLARITY");
  const layout = await layoutMetrics(page);
  expect(layout.documentWidth, JSON.stringify(layout)).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.overflowingMainChildren, JSON.stringify(layout.overflowingMainChildren)).toEqual([]);
  await shop.focus();
  await page.keyboard.press("Tab");
  await shop.focus();
  expect(await shop.evaluate((element) => element.matches(":focus-visible"))).toBeTruthy();
});

test("Home Hero falls back safely when its image request fails", async ({ page }) => {
  await page.route("**/images/home-v2/**", (route) => route.abort());
  await page.route("**/images/responsive/home-v2/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("[data-home-hero]")).toBeVisible();
  await expect(page.locator("[data-home-hero]")).toHaveAttribute("data-home-hero-media", "fallback");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("THE SPARKLAND");
  await expect(page.getByRole("link", { name: "SHOP ALL FRAMES" }).first()).toHaveAttribute("href", "/shop");
  await expect(page.locator("[data-home-start-exploring]")).toBeVisible();
  await expect(page.locator('[data-home-exploring-link="shop"] [data-media-state="fallback"]')).toBeVisible();
  await expect(page.locator('[data-home-exploring-link="collections"] [data-media-state="fallback"]')).toBeVisible();
});
