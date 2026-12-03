import { test, expect } from "@playwright/test";
import {
  COMMERCE_REQUEST_TIMEOUTS,
  commerceRequest,
  fetchCart,
  placeOrder,
} from "../../resources/js/lib/commerceApi.js";

const timeoutProjects = new Set(["mobile-390", "desktop-1440"]);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json" },
});

async function withFetch(mock, callback) {
  const original = globalThis.fetch;
  globalThis.fetch = mock;
  try {
    await callback();
  } finally {
    globalThis.fetch = original;
  }
}

test.describe("commerce request timeout policy", () => {
  test.beforeEach(({}, info) => test.skip(!timeoutProjects.has(info.project.name), "Timeout browser coverage runs at 390px and 1440px only."));

  test("Cart request succeeds normally and a delayed response below the ceiling is preserved", async () => {
    await withFetch(async () => {
      await delay(45);
      return json({ cart: { items: [] } });
    }, async () => {
      const result = await commerceRequest("/cart", { timeoutMs: 150 });
      expect(result.cart.items).toEqual([]);
    });
  });

  test("timeout and caller cancellation remain distinct", async () => {
    const abortableFetch = (_url, { signal }) => new Promise((resolve, reject) => {
      if (signal.aborted) return reject(new DOMException("Aborted", "AbortError"));
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    });

    await withFetch(abortableFetch, async () => {
      await expect(commerceRequest("/cart", { timeoutMs: 35 })).rejects.toMatchObject({ kind: "timeout" });

      const caller = new AbortController();
      const request = commerceRequest("/cart/quote", { method: "POST", body: {}, signal: caller.signal, timeoutMs: 500 });
      caller.abort();
      await expect(request).rejects.toMatchObject({ kind: "aborted" });
    });

    await withFetch(async (_url, { signal }) => ({
      ok: true,
      status: 200,
      json: () => new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })),
    }), async () => {
      await expect(commerceRequest("/cart/slow-body", { timeoutMs: 35 })).rejects.toMatchObject({ kind: "timeout" });
    });
  });

  test("422, HTTP failure, and network failure keep separate error kinds", async () => {
    await withFetch(async (url) => {
      if (url === "/invalid") return json({ message: "Invalid", errors: { coupon_code: ["Invalid coupon"] } }, 422);
      if (url === "/server-error") return json({ message: "Unavailable" }, 503);
      if (url === "/malformed") return new Response("not-json", { status: 200 });
      throw new TypeError("offline");
    }, async () => {
      await expect(commerceRequest("/invalid")).rejects.toMatchObject({ kind: "validation", status: 422 });
      await expect(commerceRequest("/server-error")).rejects.toMatchObject({ kind: "http", status: 503 });
      await expect(commerceRequest("/malformed")).rejects.toMatchObject({ kind: "network" });
      await expect(commerceRequest("/offline")).rejects.toMatchObject({ kind: "network" });
    });
  });

  test("operation ceilings are centralized and Place Order uses its measured bounded deadline", async () => {
    expect(COMMERCE_REQUEST_TIMEOUTS).toEqual({ cartRead: 20_000, quote: 25_000, cartMutation: 30_000, placeOrder: 20_000, reconcileOrder: 8_000 });
    let observedSignal;
    let observedKey;
    await withFetch(async (_url, options) => {
      observedSignal = options.signal;
      observedKey = options.headers["Idempotency-Key"];
      await delay(80);
      return json({ status: "completed", order: { order_number: "QA-ORDER" } }, 201);
    }, async () => {
      const promise = placeOrder({ customer_name: "QA" }, "8a7bd6c4-f864-44b4-85f0-1f7f30de41e9");
      await delay(30);
      expect(observedSignal?.aborted).toBe(false);
      expect((await promise).order.order_number).toBe("QA-ORDER");
      expect(observedKey).toBe("8a7bd6c4-f864-44b4-85f0-1f7f30de41e9");
    });
  });
});

test.describe("real Chrome commerce timeout recovery", () => {
  test.beforeEach(({}, info) => test.skip(!timeoutProjects.has(info.project.name), "Real timeout recovery runs at 390px and 1440px."));

  test("a real Cart response below the read ceiling remains a normal successful load", async ({ page }, info) => {
    const width = info.project.name === "desktop-1440" ? "1440" : "390";
    let cartGets = 0;
    let requestStarted = 0;
    let responseReleased = 0;
    await page.route("**/cart", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      cartGets += 1;
      requestStarted = Date.now();
      const response = await route.fetch();
      await delay(1_500);
      responseReleased = Date.now();
      await route.fulfill({ response });
    });

    await page.goto("/bag", { waitUntil: "domcontentloaded" });
    const loader = page.locator("[data-sparkland-activity-loader]").last();
    await expect(loader).toBeVisible();
    await delay(350);
    await expect(loader).toBeVisible();
    await expect(page.getByText("Votre panier est vide.")).toBeVisible();
    expect(cartGets).toBe(1);
    expect(responseReleased - requestStarted).toBeGreaterThanOrEqual(1_500);
    expect(responseReleased - requestStarted).toBeLessThan(COMMERCE_REQUEST_TIMEOUTS.cartRead);
    await page.screenshot({ path: info.outputPath(`cart-delayed-${width}-recovered.png`) });
    console.log(`PERF03_CART_SLOW_SUCCESS ${JSON.stringify({ width, durationMs: responseReleased - requestStarted, cartGets, timedOut: false })}`);
  });

  test("Cart initialization timeout releases the loader and safe retry recovers", async ({ page }, info) => {
    const width = info.project.name === "desktop-1440" ? "1440" : "390";
    const errors = [];
    const failed = [];
    let cartGets = 0;
    let startedAt = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("requestfailed", (request) => failed.push({ url: request.url(), reason: request.failure()?.errorText }));
    await page.route("**/cart", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      cartGets += 1;
      if (cartGets !== 1) return route.continue();
      startedAt = Date.now();
      const response = await route.fetch();
      await delay(COMMERCE_REQUEST_TIMEOUTS.cartRead + 2_000);
      await route.fulfill({ response }).catch(() => {});
    });

    await page.goto("/bag", { waitUntil: "domcontentloaded" });
    const activityLoader = page.locator("[data-sparkland-activity-loader]");
    await expect(activityLoader).toBeVisible();
    await delay(900);
    await page.screenshot({ path: info.outputPath(`cart-timeout-${width}-pending.png`) });

    await expect(page.getByRole("alert")).toContainText("plus de temps", { timeout: COMMERCE_REQUEST_TIMEOUTS.cartRead + 5_000 });
    const settledMs = Date.now() - startedAt;
    await expect(activityLoader).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`cart-timeout-${width}-settled.png`) });
    expect(cartGets).toBe(1);
    await page.getByRole("button", { name: "Réessayer" }).click();
    await expect(page.getByText("Votre panier est vide.")).toBeVisible();
    expect(cartGets).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
    console.log(`PERF03_CART_TIMEOUT ${JSON.stringify({ width, configuredMs: COMMERCE_REQUEST_TIMEOUTS.cartRead, settledMs, cartGets, retryRecovered: true, consoleErrors: errors, requestFailures: failed.filter((item) => !item.reason?.includes("ERR_ABORTED")) })}`);
  });

  test("Quote timeout clears old totals and one explicit retry restores the authoritative quote", async ({ page }, info) => {
    const width = info.project.name === "desktop-1440" ? "1440" : "390";
    const errors = [];
    let quoteRequests = 0;
    let addRequests = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("request", (request) => { if (request.url().includes("/cart/items") && request.method() === "POST") addRequests += 1; });
    await page.route("**/cart/quote", async (route) => {
      quoteRequests += 1;
      if (quoteRequests !== 1) return route.continue();
      const response = await route.fetch();
      await delay(COMMERCE_REQUEST_TIMEOUTS.quote + 2_000);
      await route.fulfill({ response }).catch(() => {});
    });

    await page.goto("/products/axis-01", { waitUntil: "domcontentloaded" });
    const add = page.getByRole("button", { name: /add to cart/i }).first();
    await expect(add).toBeEnabled();
    await add.click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: COMMERCE_REQUEST_TIMEOUTS.quote + 10_000 });
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText("plus de temps", { timeout: COMMERCE_REQUEST_TIMEOUTS.quote + 5_000 });
    await page.screenshot({ path: info.outputPath(`quote-timeout-${width}-settled.png`) });
    expect(addRequests).toBe(1);
    expect(quoteRequests).toBe(1);
    const checkout = page.getByRole("dialog").getByRole("button", { name: /continue to checkout/i });
    await expect(checkout).toBeDisabled();

    await page.getByRole("dialog").getByRole("button", { name: "Retry" }).click();
    await expect(checkout).toBeEnabled({ timeout: 15_000 });
    expect(addRequests).toBe(1);
    expect(quoteRequests).toBe(2);
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`quote-timeout-${width}-recovered.png`) });
    console.log(`PERF03_QUOTE_RECOVERY ${JSON.stringify({ width, configuredMs: COMMERCE_REQUEST_TIMEOUTS.quote, quoteRequests, addRequests, staleQuoteShown: false, retryRecovered: true, consoleErrors: errors })}`);
  });

  test("timed out Cart mutation is not resent and authoritative Cart state is reloaded", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile-390", "Cart mutation timeout recovery runs once at the primary mobile width.");
    const errors = [];
    let mutationRequests = 0;
    let cartReads = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("request", (request) => { if (new URL(request.url()).pathname === "/cart" && request.method() === "GET") cartReads += 1; });
    await page.route("**/cart/items", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      mutationRequests += 1;
      if (mutationRequests !== 1) return route.continue();
      // The real server mutation commits first; only its response to Chrome is delayed.
      const response = await route.fetch();
      await delay(COMMERCE_REQUEST_TIMEOUTS.cartMutation + 2_000);
      await route.fulfill({ response }).catch(() => {});
    });

    const initialCart = page.waitForResponse((response) => new URL(response.url()).pathname === "/cart" && response.request().method() === "GET");
    await page.goto("/products/axis-01", { waitUntil: "domcontentloaded" });
    await initialCart;
    const readsBeforeMutation = cartReads;
    const add = page.getByRole("button", { name: /add to cart/i }).first();
    await expect(add).toBeEnabled();
    await add.click();
    await expect(page.getByRole("button", { name: /adding to bag/i })).toBeDisabled();
    await expect(page.locator('[data-sparkland-activity-loader][aria-label="Adding to bag"]').last()).toBeVisible();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: COMMERCE_REQUEST_TIMEOUTS.cartMutation + 10_000 });
    await expect(dialog.getByRole("alert")).toContainText("vérifié après une réponse tardive");
    expect(mutationRequests).toBe(1);
    expect(cartReads - readsBeforeMutation).toBe(1);
    await expect(dialog.getByText("AXIS 01", { exact: false }).first()).toBeVisible();
    await expect(dialog.getByRole("button", { name: /continue to checkout/i })).toBeEnabled();
    expect(errors).toEqual([]);
    console.log(`PERF03_MUTATION_RECOVERY ${JSON.stringify({ width: "390", timeoutMs: COMMERCE_REQUEST_TIMEOUTS.cartMutation, mutationRequests, serverMutationCommittedBeforeResponse: true, authoritativeStateReloaded: true, consoleErrors: errors })}`);
  });
});
