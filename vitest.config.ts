import { defineConfig } from "vitest/config";
import { TEST_RUNS_ROOT } from "./packages/omkit/tests/support/test-runs.ts";

export default defineConfig({
  test: {
    // Unit tests are colocated with their package; e2e stays at the repo root
    // (shared fixture + global setup, exercising the tskb CLI end-to-end).
    include: ["packages/*/tests/**/*.test.{ts,tsx}", "tests/e2e/**/*.test.ts"],
    testTimeout: 60_000,
    // Runs started by tests write their folders to the system temp directory, not the repo.
    env: { OMKIT_ROOT: TEST_RUNS_ROOT },
    globalSetup: ["tests/e2e/global-setup.ts", "packages/omkit/tests/support/test-runs.ts"],
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.ts"],
      exclude: ["packages/*/src/**/*.d.ts"],
      reporter: ["text", "html"],
      reportsDirectory: "coverage",
    },
  },
});
