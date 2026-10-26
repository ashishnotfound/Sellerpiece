import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["benchmarks/r325/application.test.ts"],
    maxWorkers: 1,
    testTimeout: 300000,
    hookTimeout: 300000,
  },
});
