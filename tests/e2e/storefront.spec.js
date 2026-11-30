import { test, expect } from "@playwright/test";

const qaName = "QA Browser Customer";
const qaPhone = "0612345678";
const qaAddress = "12 Avenue QA";
const qaCity = "Casablanca";

function observe(page, errors, responses) {
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (["warning", "error"].includes(m.type())) { const location = m.location()?.url ? ` @ ${m.location().url}` : ""; const v = `console.${m.type()}: ${m.text()}${location}`; errors.push(v); console.log(`QA_CONSOLE ${v}`); } });
  page.on("response", (r) => { if (r.status() >= 400) { const v = `${r.status()} ${r.url()} [${r.request().resourceType()}]`; responses.push(v); console.log(`QA_RESPONSE ${v}`); } });
}

async function healthy(page) {
  await expect(page.locator("body")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
}

async function attach(info, errors, responses) {
  await info.attach("runtime-findings.json", { body: JSON.stringify({ consoleErrorsAndWarnings: errors, failedServerResponses: responses }, null, 2), contentType: "application/json" });
}

async function addProduct(page) {
  await page.goto("/products/axis-01");
  await healthy(page);
  const add = page.getByRole("button", { name: /add to cart|ajouter/i }).first();
  await expect(add).toBeEnabled();
  const response = page.waitForResponse((r) => r.url().includes("/cart/items") && r.request().method() === "POST");
  await add.click();
  expect((await response).status()).toBeLessThan(400);
  await expect(page.getByRole("dialog")).toBeVisible();
}

async function fillDelivery(page) {
  await page.getByLabel(/Nom complet/i).fill(qaName);
  await page.getByLabel(/Adresse/i).fill(qaAddress);
  await page.getByLabel(/Ville/i).fill(qaCity);
  await page.locator("#customer_phone").fill(qaPhone);
}

test.describe("Sparkland storefront responsive smoke", () => {
  test("initial optical-focus loader appears, hands off, and does not replay on Inertia navigation", async ({ page }) => {
    await page.route("**/images/hero-sequence/ezgif-frame-001.png", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.continue();
    });
    await page.goto("/");
    const loader = page.locator("[data-sparkland-initial-loader]");
    await expect(loader).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (["mobile-390", "desktop-1440"].includes(test.info().project.name)) {
      await page.screenshot({ path: `test-results/visual-qa/loader-${test.info().project.name}-start.png` });
      await page.waitForTimeout(120);
      await page.screenshot({ path: `test-results/visual-qa/loader-${test.info().project.name}-progress.png` });
    }
    await expect(loader).toBeHidden({ timeout: 6_000 });
    await expect(page.locator("body")).toBeVisible();
    if (["mobile-390", "desktop-1440"].includes(test.info().project.name)) await page.screenshot({ path: `test-results/visual-qa/loader-${test.info().project.name}-complete.png` });
    await page.goto("/shop");
    await expect(page.locator("[data-sparkland-initial-loader]")).toHaveCount(0);
  });

  test("home, shop, collections, collection detail, and product detail render without overflow", async ({ page }) => {
    const errors = [], responses = [];
    observe(page, errors, responses);
    for (const [path, name] of [["/", "home"], ["/shop", "shop"], ["/collections", "collections"]]) {
      await page.goto(path); await healthy(page);
      await page.screenshot({ path: `test-results/visual-qa/${name}-${test.info().project.name}.png`, fullPage: true });
    }
    const link = page.locator('a[href^="/collections/"]').first();
    if (await link.count()) { await link.click(); await healthy(page); await page.screenshot({ path: `test-results/visual-qa/collection-detail-${test.info().project.name}.png`, fullPage: true }); }
    await page.goto("/products/axis-01"); await healthy(page);
    await expect(page.getByRole("button", { name: /add to cart|ajouter/i })).toBeVisible();
    await page.screenshot({ path: `test-results/visual-qa/pdp-${test.info().project.name}.png`, fullPage: true });
    await attach(test.info(), errors, responses);
  });

  test("responsive cart and checkout flow stops at validation", async ({ page }) => {
    const errors = [], responses = [];
    observe(page, errors, responses);
    await addProduct(page);
    await page.screenshot({ path: `test-results/visual-qa/bag-drawer-${test.info().project.name}.png` });
    await page.goto("/bag");
    await expect(page.getByText(/passer la commande|checkout/i).first()).toBeVisible();
    await expect(page.getByText(/coupon code/i)).toHaveCount(0);
    await page.screenshot({ path: `test-results/visual-qa/bag-${test.info().project.name}.png`, fullPage: true });
    await page.goto("/checkout");
    await expect(page.getByText("Livraison", { exact: true })).toBeVisible();
    await page.screenshot({ path: `test-results/visual-qa/checkout-livraison-${test.info().project.name}.png`, fullPage: true });
    const country = page.locator("button").filter({ hasText: /\+212|🇲🇦/ }).first();
    if (await country.count()) { await country.click(); await page.screenshot({ path: `test-results/visual-qa/checkout-phone-countries-${test.info().project.name}.png`, fullPage: true }); await page.keyboard.press("Escape"); }
    await fillDelivery(page);
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByText(/paiement/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: /r[ée]capitulatif/i }).first()).toBeVisible();
    await page.screenshot({ path: `test-results/visual-qa/checkout-paiement-${test.info().project.name}.png`, fullPage: true });
    await page.getByRole("button", { name: /retour/i }).click();
    await expect(page.getByText("Livraison", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /continuer/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByRole("heading", { name: "Validation" })).toBeVisible();
    await expect(page.getByText(/coupon code/i)).toHaveCount(0);
    await expect(page.getByText(/Sous-total/i).first()).toBeVisible();
    await expect(page.getByText(/Livraison \(Maroc\)/i).first()).toBeVisible();
    await page.screenshot({ path: `test-results/visual-qa/checkout-validation-${test.info().project.name}.png`, fullPage: true });
    await attach(test.info(), errors, responses);
  });

  test("order success e2e", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-390", "Order success runs once at the primary mobile width.");
    const errors = [], responses = [];
    observe(page, errors, responses);
    await addProduct(page); await page.goto("/checkout"); await fillDelivery(page);
    await page.getByRole("button", { name: /continuer/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByRole("heading", { name: "Validation" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: /passer la commande/i }).click();
    await expect(page.getByText(/commande confirm/i)).toBeVisible({ timeout: 15_000 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.screenshot({ path: `test-results/visual-qa/order-success-${test.info().project.name}.png`, fullPage: true });
    await attach(test.info(), errors, responses);
  });
});
