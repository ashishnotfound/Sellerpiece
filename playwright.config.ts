import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:5174",
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
  },
  webServer: [
    {
      command: "npm run server:test",
      url: "http://127.0.0.1:3002/api/health",
      reuseExistingServer: true,
    },
    {
      command: "npm run dev:test",
      url: "http://127.0.0.1:5174",
      reuseExistingServer: true,
    },
  ],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.015 } },
});
