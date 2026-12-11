import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["dist/", "node_modules/", "test-results/", "playwright-report/"] },
  js.configs.recommended,
  {
    files: ["src/**/*.mjs"],
    languageOptions: { globals: { ...globals.browser, __APP_VERSION__: "readonly" } },
    rules: { "no-empty": ["error", { allowEmptyCatch: true }] },
  },
  {
    files: ["src/sw.template.js"],
    languageOptions: {
      globals: { ...globals.serviceworker, __VERSION__: "readonly", __ASSETS__: "readonly" },
    },
  },
  {
    files: ["scripts/**", "test/**", "*.config.*"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
