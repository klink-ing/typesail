// Tailwind v4: the project's own @tailwindcss/node, its design system for utilities and plugin
// classes, and a build of the entry for plain-CSS classes. Reads the project, writes nothing.
import { createRequire } from "node:module";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  findPackage,
  parseCss,
  walk,
  classesInAst,
  descendantPart,
  esc,
  cascade,
  variantsOf,
  TYPE,
  EXTRA,
  WATCH,
} from "./css-lib.mjs";

/** The theme namespaces that set type. */
export const THEME_NAMESPACES = ["--text", "--font", "--font-weight", "--leading", "--tracking"];
const isThemeVar = (name) => /^--(text|font|font-weight|leading|tracking)-/.test(name);

export async function loadTw4(entryArg) {
  const entry = realpathSync(path.resolve(entryArg));
  const base = path.dirname(entry);
  // @tailwindcss/node directly (npm, yarn, bun hoist it), or through the integration that depends on it (pnpm).
  let nodeEntry;
  const tries = [() => createRequire(entry).resolve("@tailwindcss/node")];
  for (const via of [
    "@tailwindcss/vite",
    "@tailwindcss/postcss",
    "@tailwindcss/cli",
    "@tailwindcss/webpack",
  ]) {
    tries.push(() =>
      createRequire(path.join(findPackage(via, base), "package.json")).resolve("@tailwindcss/node"),
    );
  }
  for (const t of tries) {
    try {
      nodeEntry = t();
      break;
    } catch {}
  }
  if (!nodeEntry) {
    throw new Error(
      `no @tailwindcss/node reachable from ${base}; install the project's dependencies first`,
    );
  }
  const version = JSON.parse(
    readFileSync(createRequire(nodeEntry).resolve("tailwindcss/package.json"), "utf8"),
  ).version;
  const { __unstable__loadDesignSystem, compile } = await import(pathToFileURL(nodeEntry).href);
  const source = readFileSync(entry, "utf8");
  const ds = await __unstable__loadDesignSystem(source, { base });
  // Tailwind with nothing of the project's: a class it parses is one of Tailwind's own utilities.
  const stock = await __unstable__loadDesignSystem('@import "tailwindcss";', { base });
  const compiler = await compile(source, { base, onDependency() {} });
  const built = parseCss(compiler.build([]));
  const custom = classesInAst(built);
  const rootVars = new Map();
  walk(built, (d, ctx) => {
    if (
      d.property.startsWith("--") &&
      !ctx.at.length &&
      ctx.sel.length === 1 &&
      /^(:root|html|:host)/.test(ctx.sel[0])
    ) {
      rootVars.set(d.property, d.value);
    }
  });
  const lookup = (name) => ds.resolveThemeValue(name, true) ?? rootVars.get(name);
  const inStock = (name) => stock.resolveThemeValue(name, true) !== undefined;
  const sources = cssSources(entry);
  console.error(`tailwindcss ${version} via ${nodeEntry}`);

  function classRules(cls) {
    const out = [];
    const clsSel = `.${esc(cls)}`;
    let kind = "none";
    const [ast] = ds.candidatesToAst([cls]);
    if (ast?.length) {
      kind = "utility";
      const parsed = ds.parseCandidate(cls)[0];
      const variants = parsed
        ? parsed.variants
            .map((v) => ds.printVariant(v))
            .reverse()
            .join(":")
        : "";
      let i = 0;
      walk(ast, (d, ctx) => {
        // Nested rules (prose's `:where(p)`) and selectors whose subject isn't the class
        // (`prose-headings:` → `.x :is(:where(h1, …))`) style descendants, not the element.
        const descendant =
          ctx.sel.length > 1
            ? ctx.sel.slice(1).join(" ")
            : ctx.sel[0]
              ? descendantPart(ctx.sel[0], clsSel)
              : null;
        // A descendant rule's variant picks the descendant; only its at-rules gate it.
        const cond = descendant !== null ? ctx.at.join(" ") : variants || ctx.at.join(" ");
        out.push({
          property: d.property,
          value: d.value,
          important: d.important,
          cond,
          descendant,
          layer: "utilities",
          sub: i++,
        });
      });
    }
    // Plain CSS that names the class (`.eyebrow {…}` in @layer components, `.prose h2 {…}`).
    for (const h of custom.get(cls) ?? []) {
      if (kind === "none") kind = "custom";
      const descendant = descendantPart(h.selector, clsSel);
      const extra = descendant === null && h.selector !== clsSel ? `selector ${h.selector}` : "";
      const cond = [...h.at, extra].filter(Boolean).join(" ");
      h.decls.forEach((d, i) =>
        out.push({ ...d, cond, descendant, layer: h.layer, sub: h.index * 1000 + i }),
      );
    }
    return { kind, rules: out };
  }

  /** Where the project defines a class: `@utility`, plain CSS (with or without `@apply`), or a plugin. */
  function definition(cls) {
    const bare = cls
      .slice(variantsOf(cls).length ? variantsOf(cls).length + 1 : 0)
      .replace(/!$/, "");
    for (const s of sources) {
      for (const u of s.utilities) {
        if (u.name === bare || (u.name.endsWith("-*") && bare.startsWith(u.name.slice(0, -1)))) {
          return { kind: "@utility", file: s.file, line: u.line };
        }
      }
    }
    for (const s of sources) {
      const hit = findRule(s.text, bare);
      if (hit) return { kind: hit.apply ? "@apply" : "css", file: s.file, line: hit.line };
    }
    if (custom.has(bare)) return { kind: "css" };
    const plugins = sources.flatMap((s) => s.plugins.map((p) => ({ ...p, file: s.file })));
    return { kind: "plugin", plugins };
  }

  // The theme's colors by value, to name the utility that gives a class's color.
  let colors;
  const norm = (v) => v.trim().replace(/\s+/g, " ").toLowerCase();
  const UTILITY_PREFIX = { color: "text", "text-decoration-color": "decoration" };
  /** The utility that sets `property` to `value`: a theme color's by name, otherwise an arbitrary one. */
  function utilityFor(property, value) {
    if (!colors) {
      colors = new Map();
      for (const key of ds.theme.keysInNamespaces(["--color"])) {
        const v = lookup(`--color-${key}`);
        if (v !== undefined && !colors.has(norm(v))) colors.set(norm(v), key);
      }
    }
    const prefix = UTILITY_PREFIX[property];
    const key = prefix && colors.get(norm(value));
    if (key) return `${prefix}-${key}`;
    const arbitrary = value.trim().replace(/\s+/g, "_");
    return prefix ? `${prefix}-[${arbitrary}]` : `[${property}:${arbitrary}]`;
  }

  return {
    version,
    entry,
    findPackage: (name) => findPackage(name, base),
    async prepare() {},
    /** The properties a class sets: its own, and `descendant <property>` for the elements inside it. */
    typeProps(cls) {
      return [
        ...new Set(
          classRules(cls)
            .rules.filter((d) => WATCH.has(d.property))
            .map((d) => (d.descendant !== null ? `descendant ${d.property}` : d.property)),
        ),
      ];
    },
    /** What a type class is: one of Tailwind's own utilities (`core`), or the project's, and where it's defined. */
    classInfo(cls) {
      const bare = cls
        .slice(variantsOf(cls).length ? variantsOf(cls).length + 1 : 0)
        .replace(/!$/, "");
      const { rules } = classRules(cls);
      const sets = [...new Set(rules.filter((d) => WATCH.has(d.property)).map((d) => d.property))];
      const theme = new Set();
      for (const d of rules) {
        for (const m of d.value.matchAll(/var\((--[\w-]+)/g)) {
          if (isThemeVar(m[1]) && lookup(m[1]) !== undefined) theme.add(m[1]);
        }
      }
      const core = stock.parseCandidate(bare).length > 0;
      return {
        class: cls,
        base: bare,
        core,
        sets,
        setsType: sets.some((p) => TYPE.includes(p)),
        theme: [...theme],
        ...(core ? {} : { definition: definition(cls), extras: this.extras(cls) }),
      };
    },
    /** The color and decoration values a project class sets on its own text, each with the utility that gives it. */
    extras(cls) {
      const base = this.resolveCombo([cls]).resolved?.base ?? {};
      return EXTRA.filter((p) => base[p]).map((p) => ({
        property: p,
        value: base[p].css,
        utility: utilityFor(p, base[p].css),
      }));
    },
    resolveCombo(classes) {
      // Utilities sort by Tailwind's own order (property order, then variants); custom rules by place in the build.
      const order = new Map(
        ds.getClassOrder(classes).map(([c, o]) => [c, o === null ? -1 : Number(o)]),
      );
      const rules = [];
      const perClass = {};
      const unknown = [];
      for (const c of classes) {
        const r = classRules(c);
        if (r.kind === "none") unknown.push(c);
        perClass[c] = {
          kind: r.kind,
          sets: [
            ...new Set(
              r.rules
                .filter((d) => d.descendant === null && WATCH.has(d.property))
                .map((d) => d.property),
            ),
          ],
        };
        for (const d of r.rules) {
          rules.push({
            ...d,
            cls: c,
            order: d.layer === "utilities" ? order.get(c) * 1e3 + d.sub : d.sub,
          });
        }
      }
      return { classes, unknown, perClass, ...cascade(rules, lookup) };
    },
    /**
     * The theme's type tokens, each marked with where it's set: the project's `@theme`, or Tailwind's
     * default. A token the project sets says whether Tailwind's own theme has the name too (`stock`).
     */
    *themeTokens() {
      const own = new Map();
      for (const s of sources) for (const v of s.theme) own.set(v.name, { ...v, file: s.file });
      const seen = new Set();
      for (const ns of THEME_NAMESPACES) {
        for (const key of ds.theme.keysInNamespaces([ns])) {
          const name = `${ns}-${key}`;
          // `--font-weight-*` keys also list under `--font`.
          if (seen.has(name) || (ns === "--font" && key.startsWith("weight-"))) continue;
          seen.add(name);
          const set = own.get(name);
          yield {
            name,
            value: lookup(name),
            source: set ? "project" : "default",
            ...(set ? { file: set.file, line: set.line, stock: inStock(name) } : {}),
          };
          if (ns !== "--text") continue;
          for (const sub of ["line-height", "letter-spacing", "font-weight"]) {
            const subName = `${name}--${sub}`;
            const value = lookup(subName);
            if (value === undefined) continue;
            const subSet = own.get(subName);
            yield {
              name: subName,
              value,
              source: subSet ? "project" : "default",
              ...(subSet ? { file: subSet.file, line: subSet.line, stock: inStock(subName) } : {}),
            };
          }
        }
      }
    },
    /** The plain-CSS classes the project defines, each with the type properties it sets. */
    *customClasses() {
      for (const [cls, hits] of custom) {
        const sets = [
          ...new Set(
            hits.flatMap((h) => h.decls.map((d) => d.property)).filter((p) => WATCH.has(p)),
          ),
        ];
        if (sets.length)
          yield { class: cls, sets, rules: hits.map(({ index: _index, ...h }) => h) };
      }
    },
    /** `@utility` names in the project's CSS. */
    utilities: () => sources.flatMap((s) => s.utilities.map((u) => ({ ...u, file: s.file }))),
    // What the project's Tailwind scans, as its Vite plugin builds it: auto-detection from the project
    // root unless `source(none)` or `source(…)` says otherwise, plus every `@source` (negated ones too).
    scanSources(projectRoot) {
      const r = compiler.root;
      const auto =
        r === "none"
          ? []
          : r === null
            ? [{ base: projectRoot, pattern: "**/*", negated: false }]
            : [{ ...r, negated: false }];
      return [...auto, ...compiler.sources];
    },
  };
}

/** The entry and the local CSS files it imports, each with its `@theme` variables, `@utility` names and `@plugin`s. */
function cssSources(entry) {
  const out = [];
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    const lineAt = (i) => text.slice(0, i).split("\n").length;
    const theme = [];
    for (const block of text.matchAll(/@theme\b[^{]*\{/g)) {
      const start = block.index + block[0].length;
      const end = matchBrace(text, start - 1);
      const body = text.slice(start, end);
      for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
        theme.push({ name: m[1], value: m[2].trim(), line: lineAt(start + m.index) });
      }
    }
    const utilities = [...text.matchAll(/@utility\s+([\w-]+(?:-\*)?)\s*\{/g)].map((m) => ({
      name: m[1],
      line: lineAt(m.index),
    }));
    const plugins = [...text.matchAll(/@plugin\s+["']([^"']+)["']/g)].map((m) => ({
      name: m[1],
      line: lineAt(m.index),
    }));
    out.push({ file, text, theme, utilities, plugins });
    for (const m of text.matchAll(/@import\s+["'](\.{1,2}\/[^"']+)["']/g)) {
      visit(path.resolve(path.dirname(file), m[1]));
    }
  };
  visit(entry);
  return out;
}

/** The index of the `}` that closes the `{` at `open`. */
function matchBrace(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i;
  }
  return text.length;
}

/** The first rule in a CSS source whose selector names `.cls`, and whether its block uses `@apply`. */
function findRule(text, cls) {
  const name = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\.${name}(?![\\w-])[^;{}]*\\{`, "g");
  const m = re.exec(text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")));
  if (!m) return undefined;
  const open = m.index + m[0].length - 1;
  return {
    line: text.slice(0, m.index).split("\n").length,
    apply: /@apply\b/.test(text.slice(open, matchBrace(text, open))),
  };
}
