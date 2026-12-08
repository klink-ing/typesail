import {
  WEIGHTS,
  type Face,
  type Fluid,
  type SizeConfig,
  type StyleFields,
  type TypesailConfig,
  type UseConfig,
  type WeightName,
} from "./config";

const DEFAULT_WEIGHT_NUMBERS: Record<WeightName, number> = {
  thin: 100,
  xlight: 200,
  light: 300,
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  xbold: 800,
  black: 900,
};

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

/** The three configurable prefixes, and helpers built on them. */
export interface Names {
  type: string;
  mod: string;
  rich: string;
  cls: (rest: string) => string;
  v: (rest: string) => string;
}

export function names(cfg: TypesailConfig): Names {
  const type = cfg.prefix?.type ?? "type";
  const mod = cfg.prefix?.mod ?? "mod";
  const rich = cfg.prefix?.rich ?? "rich";
  for (const [k, val] of Object.entries({ type, mod, rich })) {
    if (!/^[a-z][a-z0-9]*$/.test(val)) {
      throw new TypesailError(`prefix.${k} "${val}" must be lowercase letters and digits`);
    }
  }
  return { type, mod, rich, cls: (r) => `${type}-${r}`, v: (r) => `--${type}-${r}` };
}

export interface ResolvedFace {
  weight: number;
  family?: string;
  variation?: string;
}

export interface ResolvedStyle {
  className: string;
  use: string;
  step: number;
  weightName: WeightName;
  isDefaultWeight: boolean;
  family: string;
  size: string;
  leading: string;
  tracking: string;
  transform?: string | undefined;
  face: ResolvedFace;
  strongName: WeightName;
  strong: ResolvedFace;
  em: { style: string; face: ResolvedFace } | false;
  css: Record<string, string>;
}

export class TypesailError extends Error {}

const rank = (w: WeightName) => WEIGHTS.indexOf(w);

function resolveFace(
  name: WeightName,
  globalFaces: TypesailConfig["faces"],
  useFaces: StyleFields["faces"],
): ResolvedFace {
  const norm = (f: Face | undefined): Partial<ResolvedFace> =>
    f === undefined ? {} : typeof f === "number" ? { weight: f } : f;
  return {
    weight: DEFAULT_WEIGHT_NUMBERS[name],
    ...norm(globalFaces?.[name]),
    ...norm(useFaces?.[name]),
  };
}

function fluidSize(f: Fluid, cfg: TypesailConfig, where: string): string {
  const from = f.from ?? cfg.fluid?.from;
  const to = f.to ?? cfg.fluid?.to;
  if (from === undefined || to === undefined) {
    throw new TypesailError(`${where}: fluid size needs from/to (or a global \`fluid\` range)`);
  }
  const unit = f.unit ?? "vw";
  const slope = (f.max - f.min) / (to - from);
  const intercept = f.min - slope * from;
  const r = (n: number) => Math.round(n * 10000) / 10000;
  const sign = intercept < 0 ? "-" : "+";
  return `clamp(${r(f.min)}rem, calc(${r(slope * 100)}${unit} ${sign} ${r(Math.abs(intercept))}rem), ${r(f.max)}rem)`;
}

const lengthOrEm = (v: string | number) => (typeof v === "number" ? `${v}em` : v);
const unitless = (v: string | number) => String(v);

/** Merge use → size → size.weights[w], each layer overriding the last. */
function layer(use: UseConfig, size: SizeConfig, weight: WeightName | undefined): StyleFields {
  const { weights: _w, ...sizeFields } = size;
  const weightFields = weight ? (size.weights?.[weight] ?? {}) : {};
  const merged: StyleFields = { ...use, ...sizeFields, ...weightFields };
  merged.faces = { ...use.faces, ...size.faces, ...weightFields.faces };
  merged.css = { ...use.css, ...size.css, ...weightFields.css };
  return merged;
}

export function resolveStyles(cfg: TypesailConfig): ResolvedStyle[] {
  const n = names(cfg);
  const out: ResolvedStyle[] = [];
  for (const [useName, use] of Object.entries(cfg.uses)) {
    if (!/^[a-z][a-z0-9-]*$/.test(useName) || WEIGHTS.some((w) => useName.endsWith(`-${w}`))) {
      throw new TypesailError(`use name "${useName}" must be kebab-case and not end in a weight`);
    }
    if (useName === n.mod || useName === n.rich) {
      throw new TypesailError(
        `use name "${useName}" is reserved by prefix.${useName === n.mod ? "mod" : "rich"}`,
      );
    }
    for (const [stepKey, size] of Object.entries(use.sizes)) {
      const step = Number(stepKey);
      const base = layer(use, size, undefined);
      const defaultWeight = base.weight ?? "regular";
      const variants: WeightName[] = [
        defaultWeight,
        ...(use.offers ?? []).filter((w) => w !== defaultWeight),
      ];
      for (const weightName of variants) {
        const isDefault = weightName === defaultWeight;
        const where = `${useName}-${step}${isDefault ? "" : `-${weightName}`}`;
        const f = layer(use, size, isDefault ? undefined : weightName);
        if (f.family === undefined) throw new TypesailError(`${where}: no family`);
        if (f.size === undefined) throw new TypesailError(`${where}: no size`);

        const explicitStrong = isDefault
          ? f.strong
          : (size.weights?.[weightName]?.strong ?? undefined);
        let strongName: WeightName;
        if (explicitStrong !== undefined) {
          if (rank(explicitStrong) < rank(weightName)) {
            throw new TypesailError(
              `${where}: strong "${explicitStrong}" is lighter than the text weight "${weightName}"`,
            );
          }
          strongName = explicitStrong;
        } else {
          // Inherited strong: keep it if it's heavier, else go one step above the text.
          const inherited = f.strong ?? "bold";
          strongName =
            rank(inherited) > rank(weightName)
              ? inherited
              : WEIGHTS[Math.min(rank(weightName) + 1, WEIGHTS.length - 1)]!;
        }

        const em =
          f.em === false
            ? (false as const)
            : {
                style: f.em?.style ?? "italic",
                face: resolveFace(f.em?.weight ?? weightName, cfg.faces, f.faces),
              };

        out.push({
          className: n.cls(where),
          use: useName,
          step,
          weightName,
          isDefaultWeight: isDefault,
          family: f.family,
          size: typeof f.size === "string" ? f.size : fluidSize(f.size, cfg, where),
          leading: unitless(f.leading ?? "normal"),
          tracking: lengthOrEm(f.tracking ?? 0),
          transform: f.transform,
          face: resolveFace(weightName, cfg.faces, f.faces),
          strongName,
          strong: resolveFace(strongName, cfg.faces, f.faces),
          em,
          css: f.css ?? {},
        });
      }
    }
  }
  return out;
}

function styleDecls(s: ResolvedStyle, n: Names, indent: string): string {
  const fam = s.face.family ?? s.family;
  const emFace = s.em ? s.em.face : s.face;
  const decls: [string, string][] = [
    ["font-family", `var(${n.v("f")}, ${fam})`],
    ["font-size", s.size],
    ["line-height", s.leading],
    ["letter-spacing", s.tracking],
    ["font-weight", `var(${n.v("w")}, ${s.face.weight})`],
    ["font-variation-settings", `var(${n.v("v")}, ${s.face.variation ?? "normal"})`],
    ["font-style", `var(${n.v("s")}, normal)`],
    ["text-transform", s.transform ?? "none"],
    [n.v("strong-family"), s.strong.family ?? fam],
    [n.v("strong-weight"), String(s.strong.weight)],
    [n.v("strong-variation"), s.strong.variation ?? "normal"],
    [n.v("em-style"), s.em ? s.em.style : "normal"],
    [n.v("em-family"), emFace.family ?? fam],
    [n.v("em-weight"), String(emFace.weight)],
    [n.v("em-variation"), emFace.variation ?? "normal"],
  ];
  for (const [k, v] of Object.entries(s.css)) decls.push([k, v]);
  return decls.map(([k, v]) => `${indent}${k}: ${v};`).join("\n");
}

function findStyle(styles: ResolvedStyle[], n: Names, ref: string, where: string): ResolvedStyle {
  const s = styles.find((x) => x.className === n.cls(ref));
  if (!s) throw new TypesailError(`${where}: unknown style "${ref}"`);
  return s;
}

function elementVars(cfg: TypesailConfig, n: Names): string[] {
  const e = cfg.elements ?? {};
  const vars: [string, string | undefined][] = [
    ["link-color", e.link?.color],
    ["link-hover-color", e.link?.hoverColor],
    ["link-decoration", e.link?.decoration],
    ["link-hover-decoration", e.link?.hoverDecoration],
    ["link-thickness", e.link?.thickness],
    ["link-offset", e.link?.offset],
    ["underline-thickness", e.underline?.thickness],
    ["underline-offset", e.underline?.offset],
    ["small-size", e.small?.size],
    ["mark-background", e.mark?.background],
    ["mark-color", e.mark?.color],
    ["mark-padding", e.mark?.padding],
    ["code-family", e.code?.family],
    ["code-size", e.code?.size],
    ["code-background", e.code?.background],
    ["code-color", e.code?.color],
    ["code-padding", e.code?.padding],
    ["code-radius", e.code?.radius],
  ];
  return vars.filter(([, v]) => v !== undefined).map(([k, v]) => `    ${n.v(k)}: ${v};`);
}

/**
 * The value-independent part of the system: inline element rules and the two
 * built-in modifiers.
 *
 * Every style sets the strong-* and em-* variables for its text, so <b> and <i>
 * resolve per context. The element rules read them, with fallbacks that match
 * plain browser behaviour where no style applies.
 *
 * The f/w/v/s variables don't inherit. The modifiers set them and every style reads
 * them first, so `type-body-300 type-mod-strong` works in either class order and
 * never leaks into children.
 */
function coreCss(n: Names): string {
  const v = n.v;
  const strong = `${n.cls(n.mod)}-strong`;
  const em = `${n.cls(n.mod)}-em`;
  return `${["f", "w", "v", "s"].map((k) => `@property ${v(k)} { syntax: "*"; inherits: false; }`).join("\n")}

@layer base {
  b,
  strong {
    font-family: var(${v("strong-family")}, inherit);
    font-weight: var(${v("strong-weight")}, bolder);
    font-variation-settings: var(${v("strong-variation")}, inherit);
  }

  i,
  em {
    font-family: var(${v("em-family")}, inherit);
    font-style: var(${v("em-style")}, italic);
    font-weight: var(${v("em-weight")}, inherit);
    font-variation-settings: var(${v("em-variation")}, inherit);
  }

  a {
    color: var(${v("link-color")}, inherit);
    text-decoration-line: var(${v("link-decoration")}, underline);
    text-decoration-thickness: var(${v("link-thickness")}, auto);
    text-underline-offset: var(${v("link-offset")}, auto);
  }

  a:hover {
    color: var(${v("link-hover-color")}, var(${v("link-color")}, inherit));
    text-decoration-line: var(${v("link-hover-decoration")}, var(${v("link-decoration")}, underline));
  }

  u {
    text-decoration-line: underline;
    text-decoration-thickness: var(${v("underline-thickness")}, auto);
    text-underline-offset: var(${v("underline-offset")}, auto);
  }

  small {
    font-size: var(${v("small-size")}, 0.8em);
  }

  mark {
    background-color: var(${v("mark-background")}, mark);
    color: var(${v("mark-color")}, marktext);
    padding: var(${v("mark-padding")}, 0);
  }

  :where(code, kbd, samp):not(pre *) {
    font-family: var(${v("code-family")}, ui-monospace, monospace);
    font-size: var(${v("code-size")}, 0.9em);
    background-color: var(${v("code-background")}, transparent);
    color: var(${v("code-color")}, inherit);
    padding: var(${v("code-padding")}, 0);
    border-radius: var(${v("code-radius")}, 0);
  }
}

@utility ${strong} {
  ${v("f")}: var(${v("strong-family")});
  ${v("w")}: var(${v("strong-weight")});
  ${v("v")}: var(${v("strong-variation")});
  font-family: var(${v("strong-family")}, inherit);
  font-weight: var(${v("strong-weight")}, bold);
  font-variation-settings: var(${v("strong-variation")}, inherit);
}

@utility ${em} {
  ${v("f")}: var(${v("em-family")});
  ${v("w")}: var(${v("em-weight")});
  ${v("v")}: var(${v("em-variation")});
  ${v("s")}: var(${v("em-style")});
  font-family: var(${v("em-family")}, inherit);
  font-style: var(${v("em-style")}, italic);
  font-weight: var(${v("em-weight")}, inherit);
  font-variation-settings: var(${v("em-variation")}, inherit);
}
`;
}

/** Class name for a rich preset. The key `default` gets the bare `type-rich`. */
export function richClass(n: Names, preset: string): string {
  return preset === "default" ? n.cls(n.rich) : `${n.cls(n.rich)}-${preset}`;
}

const STRONG_EM_VARS = [
  "strong-family",
  "strong-weight",
  "strong-variation",
  "em-family",
  "em-style",
  "em-weight",
  "em-variation",
];

/**
 * A rich-text preset ("prose" in Tailwind's typography plugin), in the components
 * layer, so any type-* utility on the element, on a styled child, or through a
 * `[&_h1]:` variant wins. `scoping` decides how it stops at boundaries.
 */
function richCss(
  styles: ResolvedStyle[],
  n: Names,
  cfg: TypesailConfig,
  preset: string,
  rc: NonNullable<TypesailConfig["rich"]>[string],
): string[] {
  const where = `rich.${preset}`;
  const base = findStyle(styles, n, rc.base ?? cfg.default ?? "body-300", `${where}.base`);
  let baseDecls = styleDecls(base, n, "    ");
  if (rc.plain) {
    const plainVars = STRONG_EM_VARS.map(n.v);
    baseDecls = baseDecls
      .split("\n")
      .filter((l) => !plainVars.some((pv) => l.trimStart().startsWith(`${pv}:`)))
      .concat(plainVars.map((pv) => `    ${pv}: initial;`))
      .join("\n");
  }
  const gap = rc.gap ?? "1em";
  // [child selector, declarations]; selectors are relative to the preset element.
  const rules: [string, string][] = [
    [
      ":where(p, ul, ol, blockquote, pre, table, figure, hr, h1, h2, h3, h4, h5, h6) + :where(*)",
      `margin-top: ${gap};`,
    ],
    [":where(ul)", "list-style: disc; padding-inline-start: 1.5em;"],
    [":where(ol)", "list-style: decimal; padding-inline-start: 1.5em;"],
    [
      ":where(blockquote)",
      "border-inline-start: 3px solid currentColor; padding-inline-start: 1em; opacity: 0.8;",
    ],
  ];
  if (rc.headings) {
    for (const h of HEADINGS) {
      const ref = rc.headings[h];
      if (!ref) continue;
      const hs = findStyle(styles, n, ref, `${where}.headings.${h}`);
      rules.push([`:where(${h})`, "\n" + styleDecls(hs, n, "    ")]);
    }
  }

  const self = `.${richClass(n, preset)}`;
  const boundary = `.${n.cls(n.rich)}-none`;
  const block = (sel: string, decls: string, indent: string) =>
    decls.startsWith("\n")
      ? `${indent}${sel} {${decls.replace(/\n {4}/g, `\n${indent}  `)}\n${indent}}`
      : `${indent}${sel} { ${decls} }`;
  const scoping = typeof cfg.scoping === "object" ? cfg.scoping.mode : (cfg.scoping ?? "compat");
  const depth = typeof cfg.scoping === "object" ? (cfg.scoping.depth ?? 1) : 1;
  if (!Number.isInteger(depth) || depth < 0) {
    throw new TypesailError(`scoping.depth must be a whole number ≥ 0, got ${depth}`);
  }
  // Where this preset stops: the boundary, and any other preset nested inside it.
  const others = [
    boundary,
    ...Object.keys(cfg.rich ?? {})
      .filter((p) => p !== preset)
      .map((p) => `.${richClass(n, p)}`),
  ].join(", ");

  if (scoping === "native") {
    return [
      `  @scope (${self}) to (${others}) {`,
      `    :scope {`,
      baseDecls.replace(/^ {4}/gm, "      "),
      "    }",
      ...rules.map(([sel, d]) => block(sel, d, "    ")),
      "  }",
      "",
    ];
  }

  const out = [`  ${self} {`, baseDecls.replace(/^ {4}/gm, "    "), "  }"];
  if (scoping === "off") {
    out.push(...rules.map(([sel, d]) => block(`${self} ${sel}`, d, "  ")));
  } else {
    // Apply when the nearest rich ancestor (preset or boundary) is this preset. Read
    // the chain of rich ancestors from the root: it must end in this preset. Selector j
    // matches chains that switch away from this preset and back exactly j times, so
    // j = 0…depth is exact to that depth, and deeper chains fall through unstyled.
    const o = `:is(${others})`;
    for (const [sel, d] of rules) {
      const selectors = Array.from({ length: depth + 1 }, (_, j) => {
        const chain = [self, ...Array.from({ length: j }, () => `${o} ${self}`)].join(" ");
        return `:where(${chain}) ${sel}:not(:where(${chain} ${o} *))`;
      });
      out.push(block(selectors.join(",\n  "), d, "  "));
    }
  }
  out.push("");
  return out;
}

export function generateCss(cfg: TypesailConfig, styles = resolveStyles(cfg)): string {
  const n = names(cfg);
  const parts: string[] = [
    "/* Generated by typesail from typography.config.ts. Do not edit. */",
    "",
    coreCss(n),
  ];

  const def = findStyle(styles, n, cfg.default ?? "body-300", "default");
  parts.push("@layer base {", "  :root {", ...elementVars(cfg, n), "  }", "");
  parts.push("  html {", styleDecls(def, n, "    "), "  }", "}", "");

  for (const s of styles) {
    parts.push(`@utility ${s.className} {`, styleDecls(s, n, "  "), "}", "");
  }

  const presets = Object.entries(cfg.rich ?? {});
  if (presets.length) {
    parts.push("@layer components {");
    for (const [preset, rc] of presets) {
      if (preset === "none" || !/^[a-z][a-z0-9-]*$/.test(preset)) {
        throw new TypesailError(`rich preset "${preset}" must be kebab-case and not "none"`);
      }
      parts.push(...richCss(styles, n, cfg, preset, rc));
    }
    parts.push("}", "");
  }
  return parts.join("\n");
}

export function generateMarkdown(cfg: TypesailConfig, styles = resolveStyles(cfg)): string {
  const n = names(cfg);
  const mod = n.cls(n.mod);
  const lines = [
    "<!-- Generated by typesail from typography.config.ts. Do not edit. -->",
    "# Typography",
    "",
    `Page default: \`${n.cls(cfg.default ?? "body-300")}\`.`,
    "",
    `Modifiers adjust whichever style is active: \`${mod}-strong\` and \`${mod}-em\` apply that context's \`<strong>\` and \`<em>\` look without the tag.`,
    "",
  ];
  for (const [useName, use] of Object.entries(cfg.uses)) {
    lines.push(`## ${useName}`, "");
    if (use.purpose) lines.push(use.purpose, "");
    lines.push(
      "| Class | Size | Leading | Tracking | Weight | `<strong>` |",
      "|---|---|---|---|---|---|",
    );
    for (const s of styles.filter((x) => x.use === useName)) {
      lines.push(
        `| \`${s.className}\` | \`${s.size}\` | ${s.leading} | ${s.tracking} | ${s.weightName} (${s.face.weight}) | ${s.strongName} (${s.strong.weight}) |`,
      );
    }
    lines.push("");
  }
  const presets = Object.entries(cfg.rich ?? {});
  if (presets.length) {
    lines.push(
      "## Rich text",
      "",
      `Rich-text presets style rendered markdown or HTML: what Tailwind's typography plugin calls "prose". Each sets a base style and styles the elements inside it. Any \`${n.type}-*\` class wins over a preset, whether it's on the container, on a child, or applied through a \`[&_h1]:\` variant.` +
        (cfg.scoping === "off"
          ? ""
          : ` Presets stop at a \`${n.cls(n.rich)}-none\` boundary and at other presets nested inside them.`),
      "",
      "| Class | Base | Headings | Gap | `<b>`/`<i>` |",
      "|---|---|---|---|---|",
    );
    for (const [preset, rc] of presets) {
      const hs = rc.headings
        ? Object.entries(rc.headings)
            .map(([h, r]) => `${h}→${r}`)
            .join(", ")
        : "unstyled";
      lines.push(
        `| \`${richClass(n, preset)}\` | \`${n.cls(rc.base ?? cfg.default ?? "body-300")}\` | ${hs} | ${rc.gap ?? "1em"} | ${rc.plain ? "plain browser" : "context strong/em"} |`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

/** Every class typesail generates, for the lint allowlist and tailwind-merge. */
export function generateManifest(cfg: TypesailConfig, styles = resolveStyles(cfg)) {
  const n = names(cfg);
  return {
    styles: styles.map((s) => s.className),
    mods: ["strong", "em"].map((m) => `${n.cls(n.mod)}-${m}`),
    rich: Object.keys(cfg.rich ?? {}).map((p) => richClass(n, p)),
    boundaries: cfg.scoping === "off" ? [] : [`${n.cls(n.rich)}-none`],
  };
}

/** Font utilities that a `type-*` style replaces, as tailwind-merge group ids. */
const STYLE_CONFLICTS = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "leading",
  "tracking",
  "text-transform",
];

/**
 * A tailwind-merge config for `extendTailwindMerge`. Styles conflict with each other
 * and with raw font utilities. Rich presets conflict with each other, and each
 * modifier is its own group, so neither knocks out the style it sits beside.
 */
export function mergeConfig(cfg: TypesailConfig, styles = resolveStyles(cfg)) {
  const m = generateManifest(cfg, styles);
  const classGroups: Record<string, string[]> = {
    "typesail-style": m.styles,
    "typesail-rich": m.rich,
  };
  for (const mod of m.mods) classGroups[`typesail-${mod}`] = [mod];
  return {
    extend: {
      classGroups,
      conflictingClassGroups: { "typesail-style": STYLE_CONFLICTS } as Record<string, string[]>,
    },
  };
}

/** `typography.merge.js`: `extendTailwindMerge(typesailMerge)`. */
export function generateMergeModule(cfg: TypesailConfig, styles = resolveStyles(cfg)): string {
  return [
    "// Generated by typesail from typography.config.ts. Do not edit.",
    `export const typesailMerge = ${JSON.stringify(mergeConfig(cfg, styles), null, 2)};`,
    "",
  ].join("\n");
}
