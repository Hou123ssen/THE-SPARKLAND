import { test, expect } from "@playwright/test";

test.use({ video: "on", trace: "on" });

test.describe("Signal Build browser review", () => {

  test("cold loader states, reveal, navigation and hard refresh", async ({ page }, info) => {
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => {
      window.__signalLoaderLifecycle = { mounted: false, resolved: false, unmounted: false };
      const isLoader = node => node?.nodeType === Node.ELEMENT_NODE && (node.matches?.("[data-sparkland-initial-loader]") || node.querySelector?.("[data-sparkland-initial-loader]"));
      new MutationObserver(records => records.forEach(record => {
        record.addedNodes.forEach(node => { if (isLoader(node)) window.__signalLoaderLifecycle.mounted = true; });
        record.removedNodes.forEach(node => { if (isLoader(node)) window.__signalLoaderLifecycle.unmounted = true; });
        if (record.type === "attributes" && record.target.matches?.("[data-sparkland-initial-loader]") && record.target.getAttribute("data-loader-state") === "resolved") window.__signalLoaderLifecycle.resolved = true;
      })).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-loader-state"] });
    });
    // Slow only the critical first frame so the genuine loader states are observable.
    await page.route("**/images/hero-sequence/ezgif-frame-001.png", async route => {
      await new Promise(resolve => setTimeout(resolve, 650));
      await route.continue();
    });
    await page.goto("/");
    const loader = page.locator("[data-sparkland-initial-loader]");
    await expect(loader).toBeVisible();
    const keyframes = info.project.name === "mobile-390"
      ? ["start", "coarse", "medium", "fine", "logo-lock", "reveal"]
      : info.project.name === "desktop-1440"
        ? ["start", "coarse", "medium", "fine", "logo-lock", "reveal"] : [];
    const moments = [35, 140, 330, 560, 850, 1120];
    for (let i = 0; i < keyframes.length; i++) {
      await page.waitForTimeout(i === 0 ? moments[i] : moments[i] - moments[i - 1]);
      await page.screenshot({ path: info.outputPath(`loader-signal-${info.project.name === "mobile-390" ? "390" : "1440"}-${keyframes[i]}.png`) });
    }
    await expect(loader).toBeHidden({ timeout: 6000 });
    await page.waitForTimeout(450);
    if (keyframes.length) await page.screenshot({ path: info.outputPath(`loader-signal-${info.project.name === "mobile-390" ? "390" : "1440"}-home.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    for (const path of ["/shop", "/collections", "/products/axis-01", "/bag"]) {
      await page.goto(path);
      await expect(page.locator("[data-sparkland-initial-loader]")).toHaveCount(0);
    }
    await page.reload();
    const reloadedLoader = page.locator("[data-sparkland-initial-loader]");
    await page.waitForFunction(() => window.__signalLoaderLifecycle?.mounted, null, { timeout: 12_000 });
    await page.waitForFunction(() => window.__signalLoaderLifecycle?.resolved, null, { timeout: 15_000 });
    await page.waitForFunction(() => window.__signalLoaderLifecycle?.unmounted, null, { timeout: 3_000 });
    await expect(reloadedLoader).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("reduced motion presents the real logo and exits", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile-390");
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors = [];
    const logoResponses = [];
    const logoRequests = [];
    const failedResponses = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (["error", "warning"].includes(message.type())) errors.push(`${message.type()}: ${message.text()} ${JSON.stringify(message.location())}`); });
    page.on("requestfailed", request => errors.push(`request failed: ${request.url()} ${request.failure()?.errorText ?? ""}`));
    page.on("request", request => {
      const pathname = new URL(request.url()).pathname;
      if (pathname === "/images/sparkland-logo.webp" || pathname === "/images/sparkland-logo.png") logoRequests.push(pathname);
    });
    page.on("response", response => {
      if (new URL(response.url()).pathname === "/images/sparkland-logo.webp") logoResponses.push({ status: response.status(), ok: response.ok(), contentType: response.headers()["content-type"], url: response.url() });
      if (response.status() >= 400) failedResponses.push({ status: response.status(), url: response.url(), resourceType: response.request().resourceType() });
    });

    // Diagnose the actual WebP bytes independently of the loader/React image node.
    await page.goto("/images/sparkland-logo.webp");
    const directAsset = await page.locator("img").evaluate(img => ({ complete: img.complete, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, currentSrc: img.currentSrc }));
    const independent = await page.evaluate(async () => {
      const img = new Image();
      img.src = "/images/sparkland-logo.webp";
      let decode = "success";
      try { await img.decode(); } catch (error) { decode = `failure: ${error.name}: ${error.message}`; }
      const response = await fetch("/images/sparkland-logo.webp");
      const contentLength = response.headers.get("content-length");
      const blob = await response.blob();
      let bitmap = null;
      let bitmapError = null;
      if ("createImageBitmap" in window) {
        try { const decoded = await createImageBitmap(blob); bitmap = { width: decoded.width, height: decoded.height }; decoded.close(); }
        catch (error) { bitmapError = `${error.name}: ${error.message}`; }
      }
      return { complete: img.complete, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, decode, fetch: { status: response.status, contentType: response.headers.get("content-type"), contentLength, bodyBytes: blob.size }, bitmap, bitmapError };
    });
    await page.screenshot({ path: info.outputPath("loader-logo-direct-asset.png") });
    // Direct image-document navigation causes Chrome to probe /favicon.ico; keep that diagnostic
    // separate from the storefront document's own console/runtime checks.
    const directAssetConsole = errors.splice(0);
    console.log("SIGNAL_DIRECT_ASSET_CONSOLE", JSON.stringify(directAssetConsole));

    // Observe image node identity and lifecycle in the actual reduced-motion document.
    await page.addInitScript(() => {
      window.__logoLifecycle = [];
      window.__resolvedLogoSnapshot = null;
      let nextId = 0;
      const ids = new WeakMap();
      const record = (img, event) => {
        if (!(img instanceof HTMLImageElement) || !img.src.includes("/images/sparkland-logo.webp")) return;
        if (!ids.has(img)) ids.set(img, ++nextId);
        const loader = img.closest("[data-sparkland-initial-loader]");
        const loaderStyle = loader ? getComputedStyle(loader) : null;
        const imageStyle = getComputedStyle(img);
        window.__logoLifecycle.push({ t: Math.round(performance.now()), id: ids.get(img), event, src: img.getAttribute("src"), currentSrc: img.currentSrc, complete: img.complete, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, connected: img.isConnected, loaderState: loader?.getAttribute("data-loader-state") ?? null, loaderVisible: Boolean(loader && loader.isConnected && loaderStyle.visibility !== "hidden" && Number(loaderStyle.opacity) > 0), imageVisible: imageStyle.visibility !== "hidden" && Number(imageStyle.opacity) > 0 });
      };
      document.addEventListener("load", event => record(event.target, "load"), true);
      document.addEventListener("error", event => record(event.target, "error"), true);
      const scan = node => {
        if (node instanceof HTMLImageElement) record(node, "inserted");
        node.querySelectorAll?.("img").forEach(img => record(img, "inserted"));
      };
      new MutationObserver(records => records.forEach(recordMutation => {
        recordMutation.addedNodes.forEach(scan);
        if (recordMutation.type === "attributes" && recordMutation.target instanceof HTMLImageElement) record(recordMutation.target, `attribute:${recordMutation.attributeName}`);
        if (recordMutation.type === "attributes" && recordMutation.target.matches?.("[data-sparkland-initial-loader]")) {
          const loaderNode = recordMutation.target;
          document.querySelectorAll("[data-sparkland-initial-loader] img").forEach(img => record(img, `loader:${recordMutation.attributeName}:${loaderNode.getAttribute("data-loader-state")}`));
          if (loaderNode.getAttribute("data-loader-state") === "resolved") {
            const img = loaderNode.querySelector("img");
            const imageStyle = img ? getComputedStyle(img) : null;
            const loaderStyle = getComputedStyle(loaderNode);
            const canvas = loaderNode.querySelector("canvas");
            const canvasClear = !canvas || canvas.width === 0 || canvas.height === 0 || !canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 3 && value > 0);
            const box = img?.getBoundingClientRect();
            window.__resolvedLogoSnapshot = img ? { src: img.getAttribute("src"), currentSrc: img.currentSrc, complete: img.complete, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, connected: img.isConnected, loaderState: loaderNode.getAttribute("data-loader-state"), loaderVisible: loaderNode.isConnected && loaderStyle.visibility !== "hidden" && Number(loaderStyle.opacity) > 0, imageVisible: imageStyle.visibility !== "hidden" && Number(imageStyle.opacity) > 0, imageBox: { width: box.width, height: box.height }, canvasClear } : null;
          }
        }
      })).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "data-loader-state"] });
    });
    // Force a fresh loader request, independent of the diagnostic page's warm cache.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    logoRequests.length = 0;
    logoResponses.length = 0;
    const loaderResponsePromise = page.waitForResponse(response => new URL(response.url()).pathname === "/images/sparkland-logo.webp");
    await page.goto("/");
    const loader = page.locator("[data-sparkland-initial-loader]");
    const logo = loader.locator("img");
    const logoResponse = await loaderResponsePromise;
    const resolvedSnapshot = await page.waitForFunction(() => window.__resolvedLogoSnapshot, null, { timeout: 12_000 }).then(handle => handle.jsonValue());
    const loaderImageState = resolvedSnapshot;
    const loaderResponse = logoResponses.at(-1) ?? { status: logoResponse.status(), ok: logoResponse.ok(), contentType: logoResponse.headers()["content-type"], url: logoResponse.url() };
    console.log("SIGNAL_LOGO_DIAGNOSTIC", JSON.stringify({ directAsset, independent, loaderResponse, loaderImageState, resolvedSnapshot }));
    expect(independent.decode).toBe("success");
    expect(independent.complete).toBeTruthy();
    expect(independent.naturalWidth).toBe(941);
    expect(independent.naturalHeight).toBe(449);
    expect(independent.fetch.status).toBe(200);
    expect(independent.fetch.contentType).toMatch(/^image\//);
    expect(independent.bitmap).toEqual({ width: 941, height: 449 });
    expect(logoResponse.status()).toBe(200);
    expect(logoResponse.ok()).toBeTruthy();
    expect(logoResponse.headers()["content-type"]).toBe("image/webp");
    expect(new URL(logoResponse.url()).pathname).toBe("/images/sparkland-logo.webp");
    expect(logoRequests).toEqual(["/images/sparkland-logo.webp"]);
    expect(logoResponses).toHaveLength(1);
    // The resolved snapshot is captured atomically in the browser before the short reveal unmounts the loader.
    expect(resolvedSnapshot.loaderState).toBe("resolved");
    expect(resolvedSnapshot.connected).toBeTruthy();
    expect(resolvedSnapshot.loaderVisible).toBeTruthy();
    expect(resolvedSnapshot.imageVisible).toBeTruthy();
    expect(resolvedSnapshot.complete).toBeTruthy();
    expect(resolvedSnapshot.naturalWidth).toBe(941);
    expect(resolvedSnapshot.naturalHeight).toBe(449);
    expect(resolvedSnapshot.canvasClear).toBeTruthy();
    await expect(page.locator("[data-sparkland-initial-loader]")).toBeHidden({ timeout: 5000 });
    await expect(logo).toHaveCount(0);
    await expect(page.locator("#sparkland-app-shell")).toBeVisible();
    await expect(page.getByRole("button", { name: /open shopping bag/i })).toBeVisible();
    await page.screenshot({ path: info.outputPath("loader-reduced-motion-home.png") });
    const lifecycle = await page.evaluate(() => window.__logoLifecycle);
    console.log("SIGNAL_LOGO_LIFECYCLE", JSON.stringify(lifecycle));
    console.log("SIGNAL_NETWORK_FAILURES", JSON.stringify(failedResponses));
    expect(lifecycle.some(item => item.event === "loader:data-loader-state:resolved" && item.naturalWidth === 941 && item.connected && item.loaderVisible && item.imageVisible)).toBeTruthy();
    // The Navbar has its own logo. Confirm one loader image node and no replacement node inside the overlay.
    const loaderNodeIds = new Set(lifecycle.filter(item => item.loaderState !== null).map(item => item.id));
    expect(loaderNodeIds.size).toBe(1);
    expect(errors).toEqual([]);
  });
});
