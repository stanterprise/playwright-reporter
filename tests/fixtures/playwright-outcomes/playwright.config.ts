import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "outcomes.spec.ts",
  retries: 0,
  workers: 4,
  timeout: 500,
  reporter: [["./outcome-capture-reporter.ts"]],
});
