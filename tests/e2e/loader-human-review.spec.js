import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

test("normal-speed Signal Build perceptibility capture", async ({ browser }, info) => {
  test.setTimeout(45_000);
  const viewportName = info.project.name === "mobile-390" ? "390" : "1440";
  const viewport = viewportName === "390" ? { width: 390, height: 844 } : { width: 1440, height: 1200 };
  const output = info.outputPath("signal-human-review");
  await mkdir(output, { recursive: true });
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewportName === "390", hasTouch: viewportName === "390", reducedMotion: "no-preference", recordVideo: { dir: output, size: viewport } });
  const qaPage = await context.newPage();
  // Playwright starts recording when the page is created; timestamp immediately
  // after creation so extracted frame times align with the actual video start.
  const recordingStartAt = Date.now();

  const events = [];
  const logoRequests = [];
  let resolveUnmount;
  const unmounted = new Promise(resolve => { resolveUnmount = resolve; });

  await qaPage.exposeBinding("__recordSignalHumanEvent", async (source, event) => {
    const captured = { ...event, url: source.frame.url(), observedAt: Date.now() };
    events.push(captured);
    if (event.name === "loader-unmount") resolveUnmount(captured);
  });

  qaPage.on("request", request => {
    if (new URL(request.url()).pathname === "/images/sparkland-logo.webp") logoRequests.push({ event: "request", url: request.url(), at: Date.now() });
  });
  qaPage.on("response", async response => {
    if (new URL(response.url()).pathname === "/images/sparkland-logo.webp") logoRequests.push({ event: "response", url: response.url(), status: response.status(), contentType: response.headers()["content-type"] ?? null, at: Date.now() });
  });
  qaPage.on("requestfailed", request => {
    if (new URL(request.url()).pathname === "/images/sparkland-logo.webp") logoRequests.push({ event: "failed", url: request.url(), failure: request.failure()?.errorText ?? null, at: Date.now() });
  });

  await qaPage.addInitScript(() => {
    window.__signalTimeline = [];
    const marks = new Set();
    const mark = (name, details = {}) => {
      if (marks.has(name)) return;
      marks.add(name);
      const event = { name, t: Number(performance.now().toFixed(1)), wallAt: Date.now(), ...details };
      window.__signalTimeline.push(event);
      window.__recordSignalHumanEvent?.(event);
    };
    const category = width => width <= 16 ? "coarse" : width <= 40 ? "structure" : width <= 100 ? "fine" : width < 941 ? "intermediate" : "full";
    const originalDrawImage = CanvasRenderingContext2D.prototype.drawImage;
    let previousCategory = null;
    CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
      const target = this.canvas;
      if (source instanceof HTMLCanvasElement && target.closest?.("[data-sparkland-initial-loader]")) {
        const phase = category(source.width);
        if (phase !== previousCategory) {
          previousCategory = phase;
          mark(`stage:${phase}`, { sourceWidth: source.width, sourceHeight: source.height });
        }
        mark("first-signal-draw", { sourceWidth: source.width, sourceHeight: source.height });
      }
      return originalDrawImage.call(this, source, ...args);
    };

    const seeLoader = loader => {
      if (!loader || !loader.matches?.("[data-sparkland-initial-loader]")) return;
      mark("loader-mount");
      if (getComputedStyle(loader).visibility !== "hidden" && loader.getBoundingClientRect().width > 0) mark("first-visible-loader-frame");
    };
    const observer = new MutationObserver(records => records.forEach(record => {
      record.addedNodes.forEach(node => {
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        seeLoader(node.matches?.("[data-sparkland-initial-loader]") ? node : node.querySelector?.("[data-sparkland-initial-loader]"));
      });
      record.removedNodes.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE && (node.matches?.("[data-sparkland-initial-loader]") || node.querySelector?.("[data-sparkland-initial-loader]"))) mark("loader-unmount");
      });
      if (record.type !== "attributes") return;
      const target = record.target;
      if (target.matches?.("[data-sparkland-initial-loader]") && record.attributeName === "data-loader-state") {
        mark(`loader-state:${target.getAttribute("data-loader-state")}`);
      }
      if (target.matches?.("[data-sparkland-initial-loader]") && record.attributeName === "style") {
        const clipPath = getComputedStyle(target).clipPath;
        if (clipPath && !clipPath.includes("150%")) mark("reveal-start", { clipPath });
      }
    }));
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "data-loader-state"] });

    document.addEventListener("load", event => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement) || !img.src.includes("/images/sparkland-logo.webp")) return;
      const loader = img.closest("[data-sparkland-initial-loader]");
      if (!loader) return;
      const canvas = loader.querySelector("canvas");
      const box = img.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width * .5, box.top + box.height * .8);
      mark("loader-logo-load", { complete: img.complete, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight, loaderConnected: loader.isConnected, loaderState: loader.getAttribute("data-loader-state"), imageOpacity: getComputedStyle(img).opacity, imageAfterCanvasInDom: Boolean(canvas?.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING), elementAtLogoPointInsideImage: hit === img });
    }, true);
  });

  // Video is active from page/context creation; this is an unthrottled fresh navigation.
  await qaPage.goto("/");
  await expect(qaPage.getByRole("navigation", { name: "Primary navigation" })).toBeVisible({ timeout: 15_000 });
  await Promise.race([unmounted, qaPage.waitForTimeout(12_000)]);
  // Keep the settled Home scene in the evidence after the overlay is gone.
  await qaPage.waitForTimeout(700);
  await expect(qaPage.locator("#sparkland-app-shell")).toBeVisible();
  const video = qaPage.video();
  await qaPage.close();
  if (video) await video.saveAs(`${output}/loader-signal-${viewportName}.webm`);
  await context.close();

  const measurement = (() => {
    const mount = events.find(event => event.name === "loader-mount");
    const t0 = mount?.t;
    const key = new Set(["loader-mount", "first-visible-loader-frame", "first-signal-draw", "stage:coarse", "stage:structure", "stage:fine", "stage:intermediate", "stage:full", "loader-logo-load", "loader-state:resolved", "reveal-start", "loader-unmount"]);
    const milestones = events.filter(event => key.has(event.name)).map(event => ({ ...event, msFromRecordingStart: Number((event.wallAt - recordingStartAt).toFixed(1)), msFromMount: t0 == null ? null : Number((event.t - t0).toFixed(1)) }));
    const logoLoad = milestones.find(event => event.name === "loader-logo-load");
    const reveal = milestones.find(event => event.name === "reveal-start");
    const unmount = milestones.find(event => event.name === "loader-unmount");
  return { milestones, logoRequests, totalVisibleMs: unmount?.msFromMount ?? null, sharpLogoToRevealMs: logoLoad && reveal ? Number((reveal.msFromMount - logoLoad.msFromMount).toFixed(1)) : null, revealToUnmountMs: reveal && unmount ? Number((unmount.msFromMount - reveal.msFromMount).toFixed(1)) : null };
  })();
  console.log(`SIGNAL_HUMAN_${viewportName}`, JSON.stringify(measurement));
  await writeFile(`${output}/loader-human-${viewportName}-timing.json`, JSON.stringify(measurement, null, 2));
  expect(measurement.milestones.some(event => event.name === "loader-mount")).toBeTruthy();
  expect(measurement.milestones.some(event => event.name === "loader-unmount")).toBeTruthy();
});
