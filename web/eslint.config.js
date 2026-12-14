import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "dist-e2e-*", "dist-before-trade-ledger-build-*", "dev-dist", "test-results", "playwright-report"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: globals.node,
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  // Hooks v7 adds compiler diagnostics. Track existing findings as warnings
  // during migration, keeping the recommended errors for all other files.
  {
    files: [
      "src/components/FilterSheet.tsx",
      "src/components/TradeDrawer.tsx",
      "src/lib/coach.ts",
      "src/lib/useCountUp.ts",
      "src/screens/Settings.tsx",
      "src/shader/SapphireAurora.tsx",
    ],
    rules: { "react-hooks/set-state-in-effect": "warn" },
  },
  {
    files: ["src/components/charts/BrushScatter.tsx", "src/lib/useChart.ts", "src/screens/Import.tsx"],
    rules: { "react-hooks/refs": "warn" },
  },
);
