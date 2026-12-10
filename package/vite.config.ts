import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
  },
  pack: {
    entry: {
      // The config types and defineConfig, imported by each project's typography.config.ts.
      index: "./src/config.ts",
      cli: "./src/cli.ts",
      // The oxlint and ESLint plugin: `@klinking/typesail/lint`.
      lint: "./src/lint/index.ts",
      // The Panda preset: `@klinking/typesail/panda`.
      panda: "./src/panda.ts",
    },
    format: "esm",
    dts: true,
  },
  run: {
    tasks: {
      typecheck: {
        command: "vp exec tsc --noEmit -p ../tsconfig.json",
      },
      test: {
        command: "vp test run",
      },
      "test:browser": {
        // Generates the example config, compiles it with Tailwind and checks computed
        // styles in real browsers. CI installs the browsers first.
        command: "playwright test --config tests/playwright.config.ts",
        cache: false,
      },
      build: {
        command: "vp pack",
      },
      // Regenerates example/ with the built CLI, the way a project runs it.
      example: {
        command: "node dist/cli.mjs generate --config ../example/typography.config.ts",
        dependsOn: ["build"],
        cache: false,
      },
      // Fails when example/ isn't what the current code generates.
      "example:check": {
        command: "node dist/cli.mjs generate --config ../example/typography.config.ts --check",
        dependsOn: ["build"],
        cache: false,
      },
    },
  },
});
