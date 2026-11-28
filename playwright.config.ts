import { defineConfig, devices } from "@playwright/test";

/** E2E_PORT moves the test server when 3100 is taken (another checkout's server, say). */
const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * End-to-end smoke test of the no-key path: the app as a judge sees it after `docker compose up`.
 * It builds the app and starts the production server on a throwaway database with both keys forced
 * blank, so a local `.env` cannot change the result. Stop `npm run dev` first: the build writes
 * to the same `.next` folder.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "phone",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    // Start from an empty database every run, so one run cannot leak orders into the next.
    command: `node -e "require('fs').rmSync('data/e2e',{recursive:true,force:true})" && npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 420_000,
    env: {
      DATA_DIR: "./data/e2e",
      SARVAM_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
