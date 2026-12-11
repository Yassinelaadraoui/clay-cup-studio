import { defineConfig, devices } from "@playwright/test";

// Tests run against the built app in dist/ (npm run build first), opened as a local file,
// the same way Open Studio.cmd launches it.
const executablePath = process.env.CHROME_PATH || undefined;
const launchOptions = { executablePath, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] };

export default defineConfig({
  testDir: "test/e2e",
  timeout: 60_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: { acceptDownloads: true, launchOptions },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions } },
    {
      name: "tablet",
      use: {
        viewport: { width: 1180, height: 820 },
        hasTouch: true,
        isMobile: false,
        deviceScaleFactor: 2,
        launchOptions,
      },
    },
    {
      name: "tablet-portrait",
      use: { viewport: { width: 820, height: 1180 }, hasTouch: true, deviceScaleFactor: 2, launchOptions },
    },
  ],
});
