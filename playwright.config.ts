import { defineConfig } from "@playwright/test";
export default defineConfig({
  forbidOnly: true,
  use: { baseURL: "http://127.0.0.1:4817", reducedMotion: "reduce" },
  webServer: {
    command: "node dist/server/index.js",
    env: { PORT: "4817" },
    url: "http://127.0.0.1:4817/api/health",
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
