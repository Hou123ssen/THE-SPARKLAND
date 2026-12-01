import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

const qaName = "QA Browser Customer";
const qaPhone = "0612345678";
const qaAddress = "12 Avenue QA";
const qaCity = "Casablanca";

function observe(page, errors, responses, { expectedConsole = () => false, expectedResponse = () => false } = {}) {
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (["warning", "error"].includes(m.type())) { const location = m.location()?.url ?? ""; if (expectedConsole(m, location)) return; const suffix = location ? ` @ ${location}` : ""; const v = `console.${m.type()}: ${m.text()}${suffix}`; errors.push(v); console.log(`QA_CONSOLE ${v}`); } });
  page.on("response", (r) => { if (r.status() >= 400 && !expectedResponse(r)) { const v = `${r.status()} ${r.url()} [${r.request().resourceType()}]`; responses.push(v); console.log(`QA_RESPONSE ${v}`); } });
}

async function healthy(page) {
  await expect(page.locator("body")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
}

async function attach(info, errors, responses) {
  await info.attach("runtime-findings.json", { body: JSON.stringify({ consoleErrorsAndWarnings: errors, failedServerResponses: responses }, null, 2), contentType: "application/json" });
}

function resetVisualQaInventory() {
  const worktree = realpathSync(process.cwd());
  const expectedDatabase = path.join(worktree, "database", "visual-qa.sqlite");
  if (!statSync(expectedDatabase, { throwIfNoEntry: false })?.isFile()) throw new Error("The disposable Visual-QA database is required.");
  const envFile = path.join(worktree, ".env");
  const values = readFileSync(envFile, "utf8").split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^\s*(DB_CONNECTION|DB_DATABASE|DB_URL)\s*=\s*(.*?)\s*$/);
    return match ? [[match[1], match[2].replace(/^(['"])(.*)\1$/, "$2")]] : [];
  });
  const configured = Object.fromEntries(values);
  const configuredDatabase = path.isAbsolute(configured.DB_DATABASE ?? "") ? configured.DB_DATABASE : path.resolve(worktree, configured.DB_DATABASE ?? "");
  const normalize = (value) => path.resolve(value).replace(/[\\/]+/g, path.sep).toLowerCase();
  if (configured.DB_CONNECTION !== "sqlite" || configured.DB_URL || normalize(configuredDatabase) !== normalize(expectedDatabase)) {
    throw new Error("Refusing to update inventory outside the isolated Visual-QA database.");
  }
  const phpCode = '$path=getenv("SPARKLAND_EXPECTED_VISUAL_QA_DB");$expected=realpath($path);$pdo=new PDO("sqlite:".$path);$pdo->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);$actual=$pdo->query("PRAGMA database_list")->fetch(PDO::FETCH_ASSOC)["file"]??"";if(!$expected||realpath($actual)!==$expected){throw new RuntimeException("Refusing to update a database other than the isolated Visual-QA database.");}$pdo->exec("UPDATE inventory_levels SET on_hand=10,reserved=0 WHERE sku_id=1");';
  execFileSync(process.env.SPARKLAND_PHP_EXECUTABLE || "php", ["-r", phpCode], {
    cwd: worktree,
    stdio: "inherit",
    env: { ...process.env, SPARKLAND_EXPECTED_VISUAL_QA_DB: expectedDatabase },
  });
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
  test.beforeEach(() => resetVisualQaInventory());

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
    const errors = [], responses = [];
    observe(page, errors, responses);
    let orderPosts = 0;
    const orderKeys = [];
    await page.route("**/checkout/orders", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      orderPosts += 1;
      orderKeys.push(route.request().headers()["idempotency-key"]);
      const response = await route.fetch();
      await new Promise((resolve) => setTimeout(resolve, 1_200));
      await route.fulfill({ response });
    });
    await addProduct(page); await page.goto("/checkout"); await fillDelivery(page);
    await page.getByRole("button", { name: /continuer/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByRole("heading", { name: "Validation" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: /passer la commande/i }).dblclick();
    await expect(page.getByText(/commande confirm/i)).toBeVisible({ timeout: 15_000 });
    expect(orderPosts).toBe(1);
    expect(orderKeys).toHaveLength(1);
    expect(orderKeys[0]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.screenshot({ path: `test-results/visual-qa/order-success-${test.info().project.name}.png`, fullPage: true });
    await attach(test.info(), errors, responses);
  });

  test("concurrent Place Order requests with the same key replay one committed Order", async ({ page }) => {
    const errors = [], responses = [];
    observe(page, errors, responses);
    await addProduct(page);
    await page.goto("/checkout");
    await fillDelivery(page);
    const result = await page.evaluate(async ({ name, phone, address, city }) => {
      const key = crypto.randomUUID();
      const body = { customer_name: name, customer_phone: `+212${phone.replace(/^0/, "")}`, address_line1: address, city, country_code: "MA", payment_method: "cash_on_delivery" };
      const send = async () => {
        const response = await fetch("/checkout/orders", { method: "POST", credentials: "same-origin", headers: { Accept: "application/json", "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", "X-CSRF-TOKEN": document.querySelector('meta[name="csrf-token"]').content, "Idempotency-Key": key }, body: JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
      };
      return Promise.all([send(), send()]);
    }, { name: qaName, phone: qaPhone, address: qaAddress, city: qaCity });
    expect(result.map((response) => response.status).sort()).toEqual([200, 201]);
    expect(result[0].body.order.order_number).toBe(result[1].body.order.order_number);
    expect(result.every((response) => response.body.status === "completed")).toBe(true);
    await expect.poll(async () => (await page.request.get("/cart")).json()).toMatchObject({ cart: { item_count: 0, items: [] } });
    expect(errors).toEqual([]);
    console.log("PERF03_SAME_KEY_CONCURRENCY " + JSON.stringify({ responseStatuses: result.map((response) => response.status), identicalOrder: true, oneCartConversion: true }));
    await attach(test.info(), errors, responses);
  });

  test("concurrent different keys cannot create two Orders from one Cart", async ({ page }) => {
    const errors = [], responses = [];
    observe(page, errors, responses, {
      expectedConsole: (message, location) => message.type() === "error" && message.text().includes("422") && location.endsWith("/checkout/orders"),
      expectedResponse: (response) => response.status() === 422 && new URL(response.url()).pathname === "/checkout/orders",
    });
    await addProduct(page);
    await page.goto("/checkout");
    await fillDelivery(page);
    const result = await page.evaluate(async ({ name, phone, address, city }) => {
      const body = { customer_name: name, customer_phone: `+212${phone.replace(/^0/, "")}`, address_line1: address, city, country_code: "MA", payment_method: "cash_on_delivery" };
      const send = async () => {
        const response = await fetch("/checkout/orders", { method: "POST", credentials: "same-origin", headers: { Accept: "application/json", "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", "X-CSRF-TOKEN": document.querySelector('meta[name="csrf-token"]').content, "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
      };
      return Promise.all([send(), send()]);
    }, { name: qaName, phone: qaPhone, address: qaAddress, city: qaCity });
    expect(result.map((response) => response.status).sort()).toEqual([201, 422]);
    expect(result.filter((response) => response.body.order)).toHaveLength(1);
    expect(result.filter((response) => response.body.errors?.cart)).toHaveLength(1);
    expect(errors).toEqual([]);
    console.log("PERF03_DIFFERENT_KEY_CONCURRENCY " + JSON.stringify({ responseStatuses: result.map((response) => response.status), onlyOneOrderAccepted: true }));
    await attach(test.info(), errors, responses);
  });

  test("a committed Order with a lost browser response reconciles to the existing Order", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-390", "Order loss recovery runs once at the primary mobile width.");
    const errors = [], responses = [];
    observe(page, errors, responses);
    let orderPosts = 0;
    let reconciliationGets = 0;
    page.on("request", (request) => { if (request.url().includes("/checkout/orders/attempts/") && request.method() === "GET") reconciliationGets += 1; });
    await page.route("**/checkout/orders", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      orderPosts += 1;
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort("failed");
    });

    await addProduct(page);
    await page.goto("/checkout");
    await fillDelivery(page);
    await page.getByRole("button", { name: /continuer/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByRole("heading", { name: "Validation" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: /passer la commande/i }).click();
    await expect(page.getByRole("heading", { name: /commande confirm/i })).toBeVisible({ timeout: 15_000 });
    expect(orderPosts).toBe(1);
    expect(reconciliationGets).toBeGreaterThan(0);
    expect(errors.filter((error) => !error.includes("net::ERR_FAILED"))).toEqual([]);
    console.log("PERF03_ORDER_RECONCILED " + JSON.stringify({ committedResponseStatus: 201, browserResponseLost: true, orderPosts, reconciliationGets, existingOrderShown: true }));
    await attach(test.info(), errors, responses);
  });

  test("Place Order timeout reconciles the committed Order without a second POST", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-390", "The 20s Place Order deadline runs once at the primary mobile width.");
    const errors = [], responses = [];
    observe(page, errors, responses);
    const orderTimeoutMs = 20_000;
    let orderPosts = 0;
    let reconciliationGets = 0;
    const started = Date.now();
    await page.on("request", (request) => { if (request.url().includes("/checkout/orders/attempts/") && request.method() === "GET") reconciliationGets += 1; });
    await page.route("**/checkout/orders", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      orderPosts += 1;
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await new Promise((resolve) => setTimeout(resolve, orderTimeoutMs + 2_000));
      await route.fulfill({ response }).catch(() => {});
    });

    await addProduct(page);
    await page.goto("/checkout"); await fillDelivery(page);
    await page.getByRole("button", { name: /continuer/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByRole("heading", { name: "Validation" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: /passer la commande/i }).click();
    await expect(page.getByRole("heading", { name: /commande confirm/i })).toBeVisible({ timeout: orderTimeoutMs + 12_000 });
    const settledMs = Date.now() - started;
    expect(orderPosts).toBe(1);
    expect(reconciliationGets).toBeGreaterThan(0);
    expect(errors.filter((error) => !error.includes("net::ERR_ABORTED") && !error.includes("net::ERR_FAILED"))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    console.log("PERF03_ORDER_TIMEOUT " + JSON.stringify({ orderTimeoutMs, settledMs, orderPosts, reconciliationGets, existingOrderShown: true }));
    await attach(test.info(), errors, responses);
  });

  test("a not-yet-received Order safely retries using the same key", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-390", "Same-key recovery runs once at the primary mobile width.");
    const errors = [], responses = [];
    observe(page, errors, responses, {
      expectedConsole: (message, location) => message.type() === "error" && message.text().includes("404") && /\/checkout\/orders\/attempts\/[0-9a-f-]+$/i.test(location),
      expectedResponse: (response) => response.status() === 404 && /^\/checkout\/orders\/attempts\/[0-9a-f-]+$/i.test(new URL(response.url()).pathname),
    });
    let orderPosts = 0;
    const orderKeys = [];
    await page.route("**/checkout/orders", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      orderPosts += 1;
      orderKeys.push(route.request().headers()["idempotency-key"]);
      if (orderPosts === 1) return route.abort("failed");
      return route.continue();
    });

    await addProduct(page);
    await page.goto("/checkout"); await fillDelivery(page);
    await page.getByRole("button", { name: /continuer/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByRole("heading", { name: "Validation" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: /passer la commande/i }).click();
    const retry = page.getByRole("button", { name: /réessayer la commande/i });
    await expect(retry).toBeVisible({ timeout: 10_000 });
    expect(await page.evaluate(() => sessionStorage.getItem("sparkland.checkoutAttemptKey"))).toBeTruthy();
    await retry.click();
    await expect(page.getByRole("heading", { name: /commande confirm/i })).toBeVisible({ timeout: 15_000 });
    expect(orderPosts).toBe(2);
    expect(orderKeys[0]).toBe(orderKeys[1]);
    expect(errors.filter((error) => !error.includes("net::ERR_FAILED"))).toEqual([]);
    console.log("PERF03_ORDER_SAME_KEY_RETRY " + JSON.stringify({ orderPosts, sameKey: orderKeys[0] === orderKeys[1], oneOrderConfirmed: true }));
    await attach(test.info(), errors, responses);
  });

  test("temporary reconciliation failure stays uncertain and can be checked again", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-390", "Reconciliation retry runs once at the primary mobile width.");
    let failedOneStatusRead = false;
    await page.route("**/checkout/orders/attempts/**", async (route) => {
      if (!failedOneStatusRead) {
        failedOneStatusRead = true;
        return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Temporary status failure" }) });
      }
      return route.continue();
    });
    await page.route("**/checkout/orders", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      return route.abort("failed");
    });

    await addProduct(page);
    await page.goto("/checkout"); await fillDelivery(page);
    await page.getByRole("button", { name: /continuer/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByRole("heading", { name: "Validation" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: /passer la commande/i }).click();
    const check = page.getByRole("button", { name: /vérifier l’état de la commande/i });
    await expect(check).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: /commande à vérifier/i })).toBeDisabled();
    await check.click();
    await expect(page.getByRole("heading", { name: /commande confirm/i })).toBeVisible({ timeout: 15_000 });
    expect(failedOneStatusRead).toBe(true);
  });

  test("refresh during an uncertain Order request recovers the committed result", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile-390", "Order refresh recovery runs once at the primary mobile width.");
    const errors = [], responses = [];
    observe(page, errors, responses);
    let committedResolve;
    const committed = new Promise((resolve) => { committedResolve = resolve; });
    let orderPosts = 0;
    await page.route("**/checkout/orders", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      orderPosts += 1;
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      committedResolve();
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      await route.fulfill({ response }).catch(() => {});
    });

    await addProduct(page);
    await page.goto("/checkout");
    await fillDelivery(page);
    await page.getByRole("button", { name: /continuer/i }).click();
    await page.getByRole("button", { name: /continuer/i }).click();
    await expect(page.getByRole("heading", { name: "Validation" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole("button", { name: /passer la commande/i }).click();
    await committed;
    await page.reload();
    await expect(page.getByRole("heading", { name: /commande confirm/i })).toBeVisible({ timeout: 15_000 });
    expect(orderPosts).toBe(1);
    expect(errors).toEqual([]);
    console.log("PERF03_ORDER_REFRESH_RECOVERY " + JSON.stringify({ committedResponseStatus: 201, orderPosts, successAfterReload: true }));
    await attach(test.info(), errors, responses);
  });
});
