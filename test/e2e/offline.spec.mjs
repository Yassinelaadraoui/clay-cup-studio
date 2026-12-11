import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";

// Serves dist/ with the same script as "Open on Tablet.cmd", then checks the installable offline copy.
let server;
const port = 8500 + Math.floor(Math.random() * 400);
test.beforeAll(async () => {
  server = spawn(process.execPath, ["scripts/serve.mjs", String(port)], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((ok) => server.stdout.on("data", (d) => String(d).includes("running") && ok()));
});
test.afterAll(() => server?.kill());

test("LAN server works and the app keeps working offline after the first visit", async ({
  page,
  context,
}) => {
  await page.goto(`http://localhost:${port}/`);
  await page.waitForSelector("html[data-ready]");
  expect(
    await page.evaluate(() =>
      fetch("manifest.webmanifest")
        .then((r) => r.json())
        .then((m) => m.name),
    ),
  ).toBe("Clay Cup Studio");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForSelector("html[data-ready]");
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("html[data-ready]");
  await expect(page.locator("#stage canvas")).toBeVisible();
  // Paths outside dist/ are refused.
  await context.setOffline(false);
  const res = await page.request.get(`http://localhost:${port}/../package.json`);
  expect(res.status()).toBeGreaterThanOrEqual(400);
});
