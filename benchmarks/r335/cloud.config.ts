import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["benchmarks/r335/cloud.test.ts"],
    maxWorkers: 1,
    testTimeout: 300000,
    hookTimeout: 300000,
  },
});
