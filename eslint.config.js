import js from "@eslint/js";
import ts from "typescript-eslint";
export default ts.config(
  {
    ignores: [
      "dist/**",
      "dist-server/**",
      "node_modules/**",
      "Sellerpiece-staging-r3.4/**",
      ".repair-backup/**",
      // Separately installed skills contain vendor examples, not app source.
      ".agents/**",
      "artifacts/**",
      "test-results/**",
      "playwright-report/**",
      ".testdata/**",
      "data/**",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        fetch: "readonly",
        URL: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        Buffer: "readonly",
        document: "readonly",
        window: "readonly",
        localStorage: "readonly",
        Blob: "readonly",
        crypto: "readonly",
        FormData: "readonly",
        HTMLDialogElement: "readonly",
        HTMLInputElement: "readonly",
        RequestInit: "readonly",
        Response: "readonly",
        AbortSignal: "readonly",
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
);
