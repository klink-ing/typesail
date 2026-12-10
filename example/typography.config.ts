// In a project this is `import { base, defineConfig, fluid, keep, scale } from "@klinking/typesail"`.
// The example imports the source directly so it runs from the repo without a build.
import { base, defineConfig, fluid, keep, scale } from "../package/src/config.ts";

// Block styles for the rich presets below. typesail writes none of its own: a preset
// without `blocks` leaves lists and quotes to the browser and Tailwind's preflight.
// Every preset here shares these.
const blocks = {
  ul: { listStyle: "disc", paddingInlineStart: "1.5em" },
  ol: { listStyle: "decimal", paddingInlineStart: "1.5em" },
  blockquote: {
    borderInlineStart: "3px solid currentColor",
    paddingInlineStart: "1em",
    opacity: 0.8,
  },
};

// Example values only. Each project owns its values; typesail owns the shape. This file
// uses every option at least once.
export default defineConfig({
  // Class and variable names, written out with their defaults. `rich: "prose"` would
  // give `type-prose-*`, Tailwind's word for rich text. `var` names the CSS variables
  // (--type-base) and defaults to the `type` prefix.
  prefix: { type: "type", mod: "mod", rich: "rich", var: "type" },

  // The style on `html`. Defaults to body-300.
  default: "body-300",

  // Weight names map to 100–900. Here `black` comes from a separate display family.
  faces: { black: { weight: 900, family: "var(--font-display, var(--font-sans))" } },

  // Named ranges for fluid() sizes, in rem. `default` follows the page; `card` follows the
  // nearest container.
  fluid: {
    default: { from: 28, to: 80 },
    card: { from: 16, to: 36, unit: "cqi" },
  },

  // How rich presets stop at `type-rich-none` and at each other. compat is the default;
  // `native` uses @scope, `off` skips boundaries.
  scoping: { mode: "compat", depth: 1 },

  // `css` is the project's Tailwind entry. Generate reads it to learn which Tailwind classes
  // set type properties, so the lint knows font-display is a family. `reset` removes
  // Tailwind's text-*, leading-*, tracking-* and font-<weight> scale utilities, so type-*
  // classes are the way to set them. `font` stays: the families below read Tailwind's
  // --font-sans and --font-mono.
  tailwind: { css: "./app.css", reset: ["text", "leading", "tracking", "fontWeight"] },

  // Text-level elements: only the ones listed here are generated. Each styles its tags
  // and makes a type-mod-<name> class from the same values, so `type-mod-code` looks like
  // <code> in every context. The values here also fix each element's properties: deeper
  // layers change them but can't add properties.
  elements: {
    // `face` sets family, weight and variation. With a face, <strong> goes one step
    // above heavier text and is never lighter than it.
    strong: { face: "bold" },
    // `keep` leaves the weight to the browser: em is italic at the text's weight.
    em: { face: keep, style: { fontStyle: "italic" } },
    link: {
      color: "var(--color-primary)",
      textDecorationLine: "underline",
      textUnderlineOffset: "0.15em",
      textDecorationColor: "color-mix(in oklab, currentColor 40%, transparent)",
      "&:hover": { textDecorationColor: "currentColor" },
    },
    // Built-ins style default tags; `tags` replaces them. Here <kbd> moves to its own
    // element. Long form, because it also extends a snippet.
    code: {
      tags: ["code:not(pre *)", "samp:not(pre *)"],
      extends: ["mono"],
      style: {
        fontSize: scale(0.9),
        backgroundColor: "var(--color-muted)",
        padding: "0.1em 0.3em",
        borderRadius: "0.25em",
      },
    },
    // Any other name styles the tags it lists: keycaps, with a type-mod-kbd class too.
    kbd: {
      tags: ["kbd:not(pre *)"],
      extends: ["mono"],
      style: {
        fontSize: scale(0.85),
        padding: "0.1em 0.35em",
        border: "1px solid color-mix(in oklab, currentColor 30%, transparent)",
        borderBottomWidth: "2px",
        borderRadius: "0.3em",
      },
    },
    // `base` is the nearest style's size: smaller text, but never under 12px.
    small: { fontSize: `max(${base} * 0.8, 0.75rem)` },
    // `mod: false` styles the tag without making a class: no type-mod-u.
    u: {
      mod: false,
      style: {
        textDecorationLine: "underline",
        textDecorationStyle: "wavy",
        textDecorationColor: "var(--color-red-500)",
      },
    },
  },

  // Mods only make a class. A built-in name works here too: type-mod-mark exists, and
  // <mark> keeps the browser's look. Where two mods set the same property, the later
  // one wins: elements as written, then these.
  mods: {
    mark: { backgroundColor: "var(--color-yellow-200)", color: "var(--color-yellow-950)" },
    caps: { textTransform: "uppercase", letterSpacing: "0.05em" },
    quiet: { color: "var(--color-gray-500)", "&:hover": { color: "currentColor" } },
  },

  // Reusable pieces, pulled in with `extends`. They generate nothing on their own.
  snippets: {
    sans: { fontFamily: "var(--font-sans)" },
    mono: { fontFamily: "var(--font-mono)" },
    tight: { lineHeight: 1.1, letterSpacing: "-0.025em" },
    // A snippet can extend snippets and carry element and mod values.
    display: {
      extends: ["sans", "tight"],
      elements: { strong: { face: "black" } },
      mods: { caps: { letterSpacing: "0.08em" } },
    },
  },

  // Rich text: what Tailwind's typography plugin calls "prose". One preset per context.
  rich: {
    // `default` is the bare `type-rich` class. Without `base`, it uses the page default.
    // `blocks` styles lists, quotes and any other block, keyed by selector.
    default: { headings: { h1: "title-300", h2: "title-200", h3: "title-100" }, blocks },
    prose: {
      base: "paragraph-300",
      headings: { h1: "title-400", h2: "title-300", h3: "title-200", h4: "title-100" },
      blocks,
    },
    chat: {
      base: "body-200",
      headings: false,
      blockSpacing: "0.5em",
      blocks,
      // Long URLs wrap instead of widening the bubble.
      style: { overflowWrap: "anywhere" },
      elements: { link: { color: "currentColor" } },
    },
    // Outgoing mail: plain browser <b> and <i>.
    mail: { base: "body-300", plain: true, blocks },
  },

  // Old class names from before typesail. The lint's legacy-class rule flags them: a string
  // is the replacement it autofixes to, `{ message }` only explains.
  legacy: {
    "heading-xl": "type-title-400 type-mod-caps",
    caption: { message: "use type-label-100, or type-body-100 for sentences" },
  },

  roles: {
    body: {
      purpose: "UI text: controls, lists, table cells.",
      extends: ["sans"],
      face: "regular",
      elements: { strong: { face: "medium" } },
      offers: ["medium", "semibold"],
      sizes: {
        // At the smallest size, inline code keeps the text's size instead of shrinking.
        100: {
          style: { fontSize: "0.75rem", lineHeight: 1.4 },
          elements: { code: { fontSize: scale(1) } },
        },
        200: { fontSize: "0.875rem", lineHeight: 1.45 },
        300: { fontSize: "1rem", lineHeight: 1.5 },
      },
    },
    paragraph: {
      purpose: "Long-form reading text.",
      extends: ["sans"],
      elements: { strong: { face: "semibold" } },
      // A custom property layouts can read for line length.
      style: { "--measure": "65ch" },
      sizes: {
        200: { fontSize: "0.875rem", lineHeight: 1.625 },
        300: { fontSize: "1rem", lineHeight: 1.75 },
      },
    },
    title: {
      purpose: "Titles of pages, dialogs, cards and sections.",
      extends: ["display"],
      face: "semibold",
      offers: ["bold"],
      style: { lineHeight: 1.25, letterSpacing: "-0.01em", textWrap: "balance" },
      sizes: {
        100: { fontSize: "1rem" },
        200: { fontSize: "1.125rem" },
        300: { fontSize: "1.5rem", lineHeight: 1.2, letterSpacing: "-0.02em" },
        // Fluid over the page range, tight again, wider caps, and tighter still when bold.
        400: {
          extends: ["tight"],
          style: { fontSize: fluid(2, 3) },
          mods: { caps: { letterSpacing: "0.12em" } },
          weights: { bold: { letterSpacing: "-0.03em" } },
        },
        // A hero headline with a one-off range.
        500: { extends: ["tight"], style: { fontSize: fluid(2.5, 4.5, { from: 40, to: 90 }) } },
      },
    },
    label: {
      purpose: "Small uppercase labels and eyebrows.",
      extends: ["sans"],
      face: "semibold",
      // This font's semibold is a little heavier in labels.
      faces: { semibold: 650 },
      // Italic reads badly in capitals, so emphasis is bold instead.
      elements: { em: { face: "bold", style: { fontStyle: "normal" } } },
      // Labels already track out; type-mod-caps keeps the label's tracking.
      mods: { caps: { letterSpacing: keep } },
      style: { textTransform: "uppercase", letterSpacing: "0.05em" },
      sizes: { 100: { fontSize: "0.75rem", lineHeight: 1.3 } },
    },
    code: {
      purpose: "Code blocks and other monospaced text.",
      extends: ["mono"],
      // Inline code inside code text: the same size, and no chip. `keep` leaves the
      // browser's own background, padding and radius.
      elements: {
        code: { fontSize: scale(1), backgroundColor: keep, padding: keep, borderRadius: keep },
      },
      style: { "&::selection": { backgroundColor: "var(--color-sky-200)" } },
      sizes: {
        200: { fontSize: "0.875rem", lineHeight: 1.6 },
        300: { fontSize: "1rem", lineHeight: 1.6 },
      },
    },
    stat: {
      purpose: "Big numbers in dashboard cards, sized by the card rather than the page.",
      extends: ["display"],
      fluid: "card",
      face: "semibold",
      style: { fontVariantNumeric: "tabular-nums" },
      sizes: {
        300: { fontSize: fluid(1.5, 2.25) },
        400: { fontSize: fluid(2, 3) },
      },
    },
  },
});
