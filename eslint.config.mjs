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
    // The engine is pure: no UI, database, filesystem or network code (spec 7), whether it is
    // reached by alias, by a relative path or through the global `fetch`.
    files: ["src/engine/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/db/*",
                "@/server/*",
                "@/app/*",
                "@/components/*",
                "@/speech/*",
                "@/understanding/*",
                "@/voice/*",
                "react",
                "next/*",
              ],
              message: "src/engine must stay pure.",
            },
            {
              // The same folders by a relative path, e.g. "../db/client".
              regex: "^\\.\\.?/(.*/)?(db|server|app|components|speech|understanding|voice)(/|$)",
              message: "src/engine must stay pure.",
            },
            {
              group: [
                "node:fs",
                "fs",
                "node:fs/*",
                "fs/*",
                "node:child_process",
                "child_process",
                "node:http",
                "http",
                "node:https",
                "https",
                "node:net",
                "net",
                "better-sqlite3",
              ],
              message: "src/engine must stay pure.",
            },
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "src/engine must stay pure: no network." },
        { name: "XMLHttpRequest", message: "src/engine must stay pure: no network." },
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
