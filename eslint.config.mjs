import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // The engine is pure: no UI, database, filesystem or network imports (spec 7).
    files: ["src/engine/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/db/*", "@/server/*", "@/app/*", "@/components/*", "react", "next/*"],
              message: "src/engine must stay pure.",
            },
            {
              group: ["node:fs", "fs", "node:child_process", "better-sqlite3"],
              message: "src/engine must stay pure.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "node_modules/**",
    "drizzle/**",
    "data/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);
