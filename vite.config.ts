import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    port: mode === "test" ? 5174 : 5173,
    strictPort: true,
    watch: { ignored: ["**/backups/**", "**/.testdata/**", "**/data/**"] },
    fs: {
      deny: [
        ".env",
        ".env.*",
        "**/.git/**",
        "**/backups/**",
        "**/.testdata/**",
        "**/data/**",
        "**/*.private.*",
      ],
    },
    proxy: {
      "/api":
        mode === "test" ? "http://127.0.0.1:3002" : "http://127.0.0.1:3001",
    },
  },
  test: { include: ["tests/**/*.test.ts"] },
}));
