import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.js",
  timeout: 90_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:8123",
    launchOptions: { executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" },
    trace: "retain-on-failure",
    video: "on-first-retry",
    screenshot: "only-on-failure",
    ignoreHTTPSErrors: true,
  },
  projects: [
    { name: "mobile-320", use: { viewport: { width: 320, height: 844 }, isMobile: true, deviceScaleFactor: 1 } },
    { name: "mobile-375", use: { viewport: { width: 375, height: 844 }, isMobile: true, deviceScaleFactor: 1 } },
    { name: "mobile-390", use: { viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1 } },
    { name: "mobile-430", use: { viewport: { width: 430, height: 932 }, isMobile: true, deviceScaleFactor: 1 } },
    { name: "desktop-1440", use: { viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 1 } },
  ],
});
