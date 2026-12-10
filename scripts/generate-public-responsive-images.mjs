import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const sources = [
  "/images/collections-demo/collection-01.png",
  "/images/collections-demo/collection-02.png",
  "/images/collections-demo/collection-03.png",
  "/images/collections-demo/collection-04.png",
  "/images/collections-demo/editorial-architecture.png",
  "/images/collections-demo/editorial-blackwhite.png",
  "/images/collections-demo/hero-main.png",
  "/images/glasses-angle.png",
  "/images/glasses-front.png",
  "/images/shop-demo/detail-action.png",
  "/images/shop-demo/editorial-dark.png",
  "/images/shop-demo/featured-collection.png",
  "/images/shop-demo/hero-main.png",
  "/images/shop-demo/hero-side.png",
  "/images/home-v2/home-hero.webp",
  "/images/home-v2/shop-all-frames.webp",
  "/images/home-v2/explore-collections.webp",
];
const widths = [320, 480, 768, 960, 1440];
const baseUrl = (process.env.SPARKLAND_MEDIA_SOURCE_BASE_URL || "http://127.0.0.1:8123").replace(/\/$/, "");
const root = process.cwd();
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
const manifest = {};

try {
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  for (const source of sources) {
    const result = await page.evaluate(async ({ baseUrl, source, widths }) => {
      const response = await fetch(`${baseUrl}${source}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Could not read ${source}: HTTP ${response.status}`);
      const bitmap = await createImageBitmap(await response.blob());
      const candidates = [];
      for (const width of widths.filter((candidate) => candidate < bitmap.width).concat(bitmap.width)) {
        if (candidates.some((candidate) => candidate.width === width)) continue;
        const height = Math.max(1, Math.round(bitmap.height * width / bitmap.width));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { alpha: true });
        context.drawImage(bitmap, 0, 0, width, height);
        const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("WebP encoding is unavailable.")), "image/webp", 0.94));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        candidates.push({ width, height, base64: btoa(binary), bytes: bytes.length });
      }
      return { originalWidth: bitmap.width, originalHeight: bitmap.height, candidates };
    }, { baseUrl, source, widths });

    const parsed = path.posix.parse(source);
    const candidates = result.candidates.map(({ width, height, base64, bytes }) => {
      const relativePath = path.posix.join("images", "responsive", parsed.dir.replace(/^\/images\/?/, ""), `${parsed.name}-${width}.webp`);
      const absolutePath = path.join(root, "public", ...relativePath.split("/"));
      mkdirSync(path.dirname(absolutePath), { recursive: true });
      writeFileSync(absolutePath, Buffer.from(base64, "base64"));
      return { url: `/${relativePath}`, width, height, bytes };
    });
    manifest[source] = { width: result.originalWidth, height: result.originalHeight, webp: candidates.map(({ bytes, ...item }) => item) };
    console.log(`${source}: ${result.originalWidth}x${result.originalHeight}; ${candidates.map(({ width, bytes }) => `${width}px=${bytes}`).join(", ")}`);
  }

  const manifestSource = `// Generated from the tracked public image masters by scripts/generate-public-responsive-images.mjs.\nexport const publicResponsiveImages = ${JSON.stringify(manifest, null, 2)};\n`;
  writeFileSync(path.join(root, "resources/js/Components/PublicResponsiveImageManifest.js"), manifestSource);
} finally {
  await browser.close();
}
