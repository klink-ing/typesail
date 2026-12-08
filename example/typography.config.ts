// In a project this is `import { defineConfig } from "@klinking/typesail"`. The example
// imports the type directly so it runs from the repo without a build.
import type { TypesailConfig } from "../package/src/config";

// Example values only. Each project owns its values; typesail owns the shape.
export default {
  fluid: { from: 28, to: 80 },
  faces: {
    // A display font sold as separate files per weight.
  },
  elements: {
    link: { color: "var(--color-primary)", offset: "0.15em" },
    code: {
      size: "0.9em",
      background: "var(--color-muted)",
      padding: "0.1em 0.3em",
      radius: "0.25em",
    },
  },
  // Rich text: what Tailwind's typography plugin calls "prose". One preset per context.
  rich: {
    prose: {
      base: "paragraph-300",
      headings: { h1: "title-400", h2: "title-300", h3: "title-200", h4: "title-100" },
    },
    chat: { base: "body-200", headings: false, gap: "0.5em" },
    mail: { base: "body-300", plain: true },
  },
  uses: {
    body: {
      purpose: "UI text: controls, lists, table cells.",
      family: "var(--font-sans)",
      weight: "regular",
      strong: "medium",
      offers: ["medium", "semibold"],
      sizes: {
        100: { size: "var(--text-xs)", leading: 1.4 },
        200: { size: "var(--text-sm)", leading: 1.45 },
        300: { size: "var(--text-base)", leading: 1.5 },
      },
    },
    paragraph: {
      purpose: "Long-form reading text.",
      family: "var(--font-sans)",
      strong: "semibold",
      sizes: {
        200: { size: "var(--text-sm)", leading: 1.625 },
        300: { size: "var(--text-base)", leading: 1.75 },
      },
    },
    title: {
      purpose: "Titles of pages, dialogs, cards and sections.",
      family: "var(--font-sans)",
      weight: "semibold",
      strong: "bold",
      offers: ["bold"],
      leading: 1.25,
      tracking: -0.01,
      sizes: {
        100: { size: "var(--text-base)" },
        200: { size: "var(--text-lg)" },
        300: { size: "var(--text-2xl)", leading: 1.2, tracking: -0.02 },
        // Fully customised member of the family: fluid, and tighter when bold.
        400: {
          size: { min: 2, max: 3 },
          leading: 1.1,
          tracking: -0.025,
          weights: { bold: { tracking: -0.03 } },
        },
      },
    },
    label: {
      purpose: "Small uppercase labels and eyebrows.",
      family: "var(--font-sans)",
      weight: "semibold",
      em: false,
      transform: "uppercase",
      tracking: 0.05,
      sizes: { 100: { size: "var(--text-xs)", leading: 1.3 } },
    },
    code: {
      purpose: "Code blocks and monospace UI.",
      family: "var(--font-mono)",
      strong: "semibold",
      sizes: { 200: { size: "0.8125rem", leading: 1.6 } },
    },
  },
} satisfies TypesailConfig;
