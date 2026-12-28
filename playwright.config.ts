import { defineConfig } from "@playwright/test";
// Parallel worktrees must each exercise their own build.
const port = process.env["E2E_PORT"] ?? "4817";
const live = process.env["RELAY_URL"];
const baseURL = live ?? `http://127.0.0.1:${port}`;
export default defineConfig({
  timeout: live ? 60000 : 30000,
  forbidOnly: true,
  use: { baseURL, reducedMotion: "reduce" },
  webServer: live
    ? []
    : {
        command: "pg_virtualenv -v 16 -t bash db/browser.sh",
        env: { PORT: port },
        url: `${baseURL}/api/health`,
      },
  testDir: "e2e",
  projects: [
    {
      name: "light",
      use: { viewport: { width: 1440, height: 900 }, colorScheme: "light" },
    },
    {
      name: "dark",
      use: { viewport: { width: 1280, height: 720 }, colorScheme: "dark" },
    },
    {
      name: "phone",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
