# The Panda target

`@klinking/typesail/panda` builds the same typography system for [Panda CSS](https://panda-css.com) from the same `typography.config.ts`. It needs Panda 2.6 or later. Nothing is generated into the repo: Panda evaluates `panda.config.ts` on every build, and typesail resolves the config then.

```ts
// panda.config.ts
import { defineConfig } from "@pandacss/dev";
import { typesailPreset } from "@klinking/typesail/panda";
import typography from "./typography.config";

export default defineConfig({
  presets: ["@pandacss/preset-base", typesailPreset(typography)],
});
```

`typesail generate --target panda` writes `typography.md` and nothing else.

## Names are style objects

In Tailwind, `type-body-300` is a class. In Panda it's a style object, and `css()` merges it with everything else in the call. `typesailStyles(config)` returns the object for every name:

```ts
import { typesailStyles } from "@klinking/typesail/panda";

const styles = typesailStyles(typography);

styles["type-body-300"];
// {
//   typeContext: "body-300",
//   fontFamily: "var(--font-sans)", fontSize: "1rem", lineHeight: "1.5", letterSpacing: "Normal",
//   fontWeight: "400", fontVariationSettings: "normal", fontStyle: "normal", textTransform: "none",
//   textWrap: "revert-layer", …
// }

styles["type-mod-strong"];
// { fontFamily: "var(--type-strong-font-family, var(--type-base-font-family, revert-layer))", fontWeight: "var(--type-strong-font-weight, revert-layer)", … }

styles["type-rich-prose"];
// { typeRich: "prose" }
```

Panda only generates CSS for style objects it can read where `css()` is called. So these objects are for a build step that writes them into the call, such as bearbones' shorthand plugin, which turns `css("type-body-300")` into `css({ typeContext: "body-300", … })`. Spreading `styles[…]` into `css()` at runtime produces class names with no CSS behind them.

- **A style** is its eight type properties, plus `typeContext`. `typeContext` is one class (`type_body-300`) that carries the style's variables: its size (`--type-base`) and the values of every element and mod in that style.
- A style also sets every other property that any style sets, with `revert-layer` where it has no value of its own. In the example config `type-title-300` sets `textWrap: "balance"`, so `type-body-300` sets `textWrap: "revert-layer"`. That way a style written after another one replaces all of it.
- **A mod** is the properties it sets, each reading that mod's variable from the nearest style.
- **A rich preset** is a value of the `typeRich` utility. Its class (`type-rich_prose`) does nothing by itself: the preset's rules are global CSS that select it.
- **Elements**, the `html` default and the rich presets are global CSS in Panda's `base` layer, so every class above beats them.

## Later wins

Styles and mods are ordinary Panda properties, so `css()` merges them the way it merges anything: for each property, the last one in the call wins.

```ts
// A mod after a style adjusts it.
css("type-body-300", "type-mod-strong"); // body, with strong's weight

// A style after a mod replaces it.
css("type-mod-strong", "type-body-300"); // plain body

// A property and a mod: the later one.
css({ letterSpacing: "0.1em" }, "type-mod-caps"); // caps' tracking
css("type-mod-caps", { letterSpacing: "0.1em" }); // uppercase, 0.1em tracking

// A style after other type properties replaces them. After a style, a property wins.
css({ fontSize: "12px" }, "type-body-300"); // 1rem
css("type-body-300", { fontSize: "12px" }); // 12px

// Mods that set different properties both apply. Where they overlap, the later one wins.
css("type-mod-strong", "type-mod-small");
css("type-mod-wide", "type-mod-caps"); // caps' tracking

// A style replaces a style, and a rich preset a rich preset.
css("type-title-300", "type-body-300"); // body, without title's text-wrap
css("type-rich-prose", "type-rich-chat"); // chat
```

This holds inside one `css()` call, including `css.raw()` objects passed into it. Two class strings joined with `cx()` aren't merged: there, as with any two Panda classes for one property, the stylesheet's order decides.

Conditions work as they do for any property: `css("type-body-300", { md: "type-title-300" })`. A mod only replaces a property under the same condition.

Panda treats a shorthand and its longhands as different properties. `css({ px: "2" }, "type-mod-code")` keeps both the inline padding and the mod's `padding`, and Panda's stylesheet puts longhands after shorthands, so `px` still applies.

## `keep`

`keep` works as it does in the Tailwind target for elements: in a context that keeps a property, the tag gets Panda's preflight or the browser's own style for it.

For a mod, the property is still one of the mod's keys, so the mod replaces whatever set that property earlier in the call. What it puts there is:

- on an element that also has a style, that style's own value;
- anywhere else, whatever the element would have had without typesail's class: an element rule, the inherited value.

```ts
// Labels keep caps' tracking (`mods: { caps: { letterSpacing: keep } }`).
css("type-label-100", "type-mod-caps"); // uppercase, the label's own 0.05em tracking
```

One consequence needs care. In the example config, `em` lists `face` so that labels can make it bold, and keeps it everywhere else. `em` therefore holds the weight key in every context:

```ts
css("type-mod-em", "type-mod-strong"); // bold italic
css("type-mod-strong", "type-mod-em"); // italic at the text's weight: em's kept weight replaced strong's
```

A property that a mod keeps in every context isn't one of its keys at all. Without the label override, `type-mod-em` is only `{ fontStyle }`, and both orders give bold italic.

## Differences from the Tailwind target

|                                             | Tailwind                                                        | Panda                                                                              |
| ------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Style and mod on one element                | The mod adjusts the style in either class order                 | The later one in the call wins                                                     |
| Two mods setting one property               | The one declared later in the config wins                       | The later one in the call wins                                                     |
| A utility and a mod                         | The utility always wins                                         | The later one in the call wins                                                     |
| A utility and a style                       | tailwind-merge removes earlier font utilities; a later one wins | The same                                                                           |
| `keep` on a mod                             | The mod leaves the property alone                               | The mod sets the style's own value, or reverts to the layers below                 |
| `keep` on an element, and unlisted elements | The browser's own style                                         | Panda's preflight, where it has a rule (`b, strong { font-weight: bolder }`)       |
| Theme reset                                 | `tailwind.reset`                                                | Not typesail's job: see klink-ing/bearbones#35. The `tailwind` options are ignored |
| Variable prefix check                       | Tailwind's theme namespaces                                     | Panda's token namespaces (`--fonts-*`, `--font-sizes-*` …)                         |
| Generated files                             | CSS, docs, manifest, tailwind-merge config                      | `typography.md`                                                                    |

## Panda settings

- **`hash`.** With rich presets, class-name hashing fails the build, because the presets' rules have to name their classes. `hash: { cssVar: true, className: false }` is fine. Without rich presets, any `hash` setting is.
- **`separator` and `prefix`.** The rich presets' selectors follow both: with `separator: "="` and `prefix: "pd"` the class is `pd-type-rich=prose`.
- **Tokens.** Values in the config are CSS, not token names. Panda resolves a bare word that matches a token of the property's category, and preset-panda has a line-height token named `normal`. typesail writes keywords for font family, size, weight, line height and letter spacing with a capital (`Normal`), which CSS reads the same way and Panda doesn't match. Other properties in a style pass through Panda unchanged.
- **Variables.** `--type-base` is the style's size, as in Tailwind. `--type-base-<property>` is the style's own value for a property some mod keeps. Both are registered as non-inheriting. Element and mod names can't start with `base-`.
- **Theme variables.** The example config reads Tailwind's theme (`--font-sans`, `--color-yellow-200`). A Panda project points those values at its own variables.
