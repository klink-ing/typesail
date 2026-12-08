// In a project this is `import { defineConfig, fluid, keep } from "@klinking/typesail"`. The
// example imports the source directly so it runs from the repo without a build.
import { fluid, scale, type TypesailConfig } from "../package/src/config.ts";

// Example values only. Each project owns its values; typesail owns the shape.
export default {
  fluid: {
    default: { from: 28, to: 80 },
    card: { from: 16, to: 36, unit: "cqi" },
  },
  inline: {
    link: { color: "var(--color-primary)", textUnderlineOffset: "0.15em" },
    code: {
      backgroundColor: "var(--color-muted)",
      padding: "0.1em 0.3em",
      borderRadius: "0.25em",
    },
  },
  mods: {
    caps: { textTransform: "uppercase", letterSpacing: "0.05em" },
  },
  snippets: {
    sans: { fontFamily: "var(--font-sans)" },
    tight: { lineHeight: 1.1, letterSpacing: "-0.025em" },
  },
  // Rich text: what Tailwind's typography plugin calls "prose". One preset per context.
  rich: {
    prose: {
      base: "paragraph-300",
      headings: { h1: "title-400", h2: "title-300", h3: "title-200", h4: "title-100" },
    },
    chat: {
      base: "body-200",
      headings: false,
      blockSpacing: "0.5em",
      inline: { link: { color: "currentColor" } },
    },
    mail: { base: "body-300", plain: true },
  },
  uses: {
    body: {
      purpose: "UI text: controls, lists, table cells.",
      extends: ["sans"],
      face: "regular",
      inline: { strong: { face: "medium" } },
      offers: ["medium", "semibold"],
      sizes: {
        100: { fontSize: "var(--text-xs)", lineHeight: 1.4 },
        200: { fontSize: "var(--text-sm)", lineHeight: 1.45 },
        300: { fontSize: "var(--text-base)", lineHeight: 1.5 },
      },
    },
    paragraph: {
      purpose: "Long-form reading text.",
      extends: ["sans"],
      inline: { strong: { face: "semibold" } },
      sizes: {
        200: { fontSize: "var(--text-sm)", lineHeight: 1.625 },
        300: { fontSize: "var(--text-base)", lineHeight: 1.75 },
      },
    },
    title: {
      purpose: "Titles of pages, dialogs, cards and sections.",
      extends: ["sans"],
      face: "semibold",
      inline: { strong: { face: "bold" } },
      mods: { caps: { letterSpacing: "0.08em" } },
      offers: ["bold"],
      style: { lineHeight: 1.25, letterSpacing: "-0.01em" },
      sizes: {
        100: { fontSize: "var(--text-base)" },
        200: { fontSize: "var(--text-lg)" },
        300: { fontSize: "var(--text-2xl)", lineHeight: 1.2, letterSpacing: "-0.02em" },
        // Fully customised member of the family: fluid, tight, and tighter still when bold.
        400: {
          extends: ["tight"],
          style: { fontSize: fluid(2, 3) },
          weights: { bold: { letterSpacing: "-0.03em" } },
        },
      },
    },
    label: {
      purpose: "Small uppercase labels and eyebrows.",
      extends: ["sans"],
      face: "semibold",
      inline: { em: { fontStyle: "normal" } },
      style: { textTransform: "uppercase", letterSpacing: "0.05em" },
      sizes: { 100: { fontSize: "var(--text-xs)", lineHeight: 1.3 } },
    },
    code: {
      purpose: "Code blocks and other monospaced text.",
      style: { fontFamily: "var(--font-mono)" },
      inline: { code: { fontSize: scale(1), backgroundColor: "transparent", padding: 0 } },
      sizes: {
        200: { fontSize: "var(--text-sm)", lineHeight: 1.6 },
        300: { fontSize: "var(--text-base)", lineHeight: 1.6 },
      },
    },
  },
} satisfies TypesailConfig;
