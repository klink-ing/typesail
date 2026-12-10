// Tailwind v3: the project's own tailwindcss and postcss, run once over the CSS entry with every class
// as its content (v3's equivalent of `@source inline()`), then the output split per class. The theme
// comes from the project's tailwind.config.*, and v3's own content globs and extractor find the class
// candidates. Reads the project, writes nothing.
import { createRequire } from "node:module";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import {
  findPackage,
  parseCss,
  walk,
  classesInAst,
  descendantPart,
  esc,
  cascade,
  variantsOf,
  cssSources,
  findRule,
  matchBrace,
  evalLength,
  tagRules,
  TYPE,
  EXTRA,
  WATCH,
} from "./css-lib.mjs";

const CONFIG_NAMES = ["js", "cjs", "mjs", "ts", "cts", "mts"].map((e) => `tailwind.config.${e}`);
/** The theme keys that set type, each with the prefix of the utilities that read it. */
const NAMESPACES = {
  fontSize: "text",
  fontFamily: "font",
  fontWeight: "font",
  lineHeight: "leading",
  letterSpacing: "tracking",
};
const FONT_SIZE_OPTIONS = ["lineHeight", "letterSpacing", "fontWeight"];

export async function loadTw3(entryArg, configArg) {
  const entry = realpathSync(path.resolve(entryArg));
  const base = path.dirname(entry);
  const twDir = findPackage("tailwindcss", base);
  if (!twDir) throw new Error(`no tailwindcss reachable from ${base}`);
  const req = createRequire(path.join(twDir, "package.json"));
  const version = req("./package.json").version;
  const sources = cssSources(entry);
  const source = inline(entry);

  // The config: --config, the entry's `@config`, or the nearest tailwind.config.* above the entry.
  let configPath = configArg && path.resolve(configArg);
  const at = /@config\s+["']([^"']+)["']/.exec(source);
  if (!configPath && at) configPath = path.resolve(base, at[1]);
  for (let dir = base; !configPath; dir = path.dirname(dir)) {
    configPath = CONFIG_NAMES.map((n) => path.join(dir, n)).find(existsSync);
    if (path.dirname(dir) === dir) break;
  }
  if (!configPath) {
    throw new Error(`no tailwind.config.* in ${base} or above it; name it with --config`);
  }
  configPath = realpathSync(configPath);
  const configText = readFileSync(configPath, "utf8");
  const loadConfig = req("./loadConfig.js"); // jiti inside: TS and ESM configs load
  const resolveConfig = req("./resolveConfig.js");
  const tailwind = req("./lib/index.js");
  const postcss = req("postcss");
  const config = loadConfig(configPath);
  const resolved = resolveConfig(config);
  const theme = resolved.theme;
  // Tailwind's default theme, to tell the project's values from Tailwind's own.
  const stock = resolveConfig({ content: [{ raw: "" }] }).theme;
  console.error(`tailwindcss ${version} at ${twDir}, config ${configPath}`);

  // The classes the project's CSS names. v3 drops `@layer` rules whose class isn't in its content.
  const own = new Set();
  const collect = (nodes) => {
    for (const n of nodes) {
      if (n.kind === "rule") {
        for (const m of n.selector.matchAll(/\.((?:\\.|[a-zA-Z0-9_-])+)/g)) {
          own.add(m[1].replace(/\\(.)/g, "$1"));
        }
      }
      if (n.nodes) collect(n.nodes);
    }
  };
  for (const s of sources) collect(parseCss(s.text));

  let custom = new Map();
  let core = new Set();
  let rootVars = new Map();
  let prepared;
  // An `@config` in the entry would load the config again from its file, without the content below.
  const css = source.replace(/@config\s+["'][^"']+["']\s*;?/g, "");
  const build = async (css, cfg, classes) =>
    (
      await postcss([
        tailwind({
          ...cfg,
          content: [{ raw: classes.join("\n"), extension: "html" }],
          safelist: [],
        }),
      ]).process(css, { from: entry })
    ).css;
  const bare = (cls) =>
    cls.slice(variantsOf(cls).length ? variantsOf(cls).length + 1 : 0).replace(/^!|!$/g, "");

  function classRules(cls) {
    if (!prepared?.has(cls)) throw new Error(`prepare() didn't get ${cls}`);
    const out = [];
    const clsSel = `.${esc(cls)}`;
    const variants = variantsOf(cls);
    for (const h of custom.get(cls) ?? []) {
      // `.prose :where(h2)` styles a descendant; a variant's selector (`.hover\:x:hover`) is the class.
      const descendant = descendantPart(h.selector, clsSel);
      const extra =
        descendant === null && h.selector !== clsSel && !variants ? `selector ${h.selector}` : "";
      const cond =
        descendant !== null
          ? h.at.join(" ")
          : variants || [...h.at, extra].filter(Boolean).join(" ");
      // v3's output has no layers: its order is the cascade's.
      h.decls.forEach((d, i) =>
        out.push({ ...d, cond, descendant, layer: "unlayered", order: h.index * 1000 + i }),
      );
    }
    const kind = !out.length ? "none" : core.has(bare(cls)) ? "utility" : "custom";
    return { kind, rules: out };
  }

  // ---- The theme: each type key, the utilities that read it, and where the config sets it.
  const lineAt = (i) => configText.slice(0, i).split("\n").length;
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /** The line in the config that sets `ns.key`, or the namespace's line, or none. */
  function keyLine(ns, key) {
    const nsAt = configText.search(new RegExp(`\\b${ns}\\b`));
    if (nsAt < 0) return undefined;
    const m = new RegExp(`(^|[\\s{,])["'\`]?${reEsc(key)}["'\`]?\\s*:`, "m").exec(
      configText.slice(nsAt),
    );
    return lineAt(m ? nsAt + m.index + m[1].length : nsAt);
  }
  const flat = (v) => (Array.isArray(v) ? (Array.isArray(v[0]) ? v[0] : v).join(", ") : String(v));
  const fontSizeParts = (v) => {
    const [size, opts] = Array.isArray(v) ? v : [v];
    return { size, ...(typeof opts === "string" ? { lineHeight: opts } : (opts ?? {})) };
  };
  const tokens = [];
  const byUtility = new Map(); // utility → token names
  for (const [ns, prefix] of Object.entries(NAMESPACES)) {
    for (const [key, v] of Object.entries(theme[ns] ?? {})) {
      if (v === undefined || v === null) continue;
      const names = [];
      const add = (name, value, stockValue) => {
        const project = JSON.stringify(value) !== JSON.stringify(stockValue);
        const line = project ? keyLine(ns, key) : undefined;
        tokens.push({
          name,
          value,
          source: project ? "project" : "default",
          ...(project
            ? { file: configPath, ...(line ? { line } : {}), stock: stockValue !== undefined }
            : {}),
        });
        names.push(name);
      };
      if (ns === "fontSize") {
        const parts = fontSizeParts(v);
        const def = stock.fontSize?.[key] && fontSizeParts(stock.fontSize[key]);
        add(`fontSize.${key}`, parts.size, def?.size);
        for (const o of FONT_SIZE_OPTIONS) {
          if (parts[o] !== undefined) add(`fontSize.${key}.${o}`, String(parts[o]), def?.[o]);
        }
      } else {
        const s = stock[ns]?.[key];
        add(`${ns}.${key}`, flat(v), s === undefined ? undefined : flat(s));
      }
      if (key === "DEFAULT") continue;
      for (const u of [`${prefix}-${key}`, `-${prefix}-${key}`]) {
        byUtility.set(u, [...(byUtility.get(u) ?? []), ...names]);
      }
    }
  }
  const tokenNames = new Set(tokens.map((t) => t.name));
  /** The theme tokens a class draws on: a utility's own, and what a project class `@apply`s or `theme()`s. */
  function themeOf(cls, seen = new Set()) {
    if (seen.has(cls)) return [];
    seen.add(cls);
    const out = new Set(byUtility.get(cls) ?? []);
    for (const block of ruleBlocks(cls)) {
      for (const m of block.matchAll(/@apply\s+([^;}]+)/g)) {
        for (const c of m[1].trim().split(/\s+/)) {
          if (c !== "!important") for (const t of themeOf(bare(c), seen)) out.add(t);
        }
      }
      for (const m of block.matchAll(/theme\(\s*["']?([\w.-]+)/g)) {
        for (const t of [m[1], `${m[1]}.lineHeight`]) if (tokenNames.has(t)) out.add(t);
      }
    }
    return [...out];
  }
  /** The blocks of the project's CSS rules whose selector names `.cls`. */
  function ruleBlocks(cls) {
    const re = new RegExp(`\\.${reEsc(cls)}(?![\\w-])[^;{}]*\\{`, "g");
    const out = [];
    for (const s of sources) {
      for (const m of s.text.matchAll(re)) {
        const open = m.index + m[0].length - 1;
        out.push(s.text.slice(open, matchBrace(s.text, open)));
      }
    }
    return out;
  }

  // ---- The plugins in the config's `plugins`, with the package each comes from.
  const plugins = [];
  const pm = /\bplugins\s*:\s*\[/.exec(configText);
  if (pm) {
    const open = pm.index + pm[0].length - 1;
    for (const { text, start } of topLevel(configText, open)) {
      const id = /^([A-Za-z_$][\w$]*)/.exec(text)?.[1];
      const spec =
        /require\(\s*["']([^"']+)["']\s*\)/.exec(text)?.[1] ??
        (id &&
          (new RegExp(`import\\s+${reEsc(id)}\\s+from\\s+["']([^"']+)["']`).exec(configText)?.[1] ??
            new RegExp(
              `(?:const|let|var)\\s+${reEsc(id)}\\s*=\\s*require\\(\\s*["']([^"']+)["']\\s*\\)`,
            ).exec(configText)?.[1]));
      const name = spec ?? text.replace(/\s+/g, " ").slice(0, 60);
      plugins.push({ name, text: name, file: configPath, line: lineAt(start) });
    }
  }
  function definition(cls) {
    for (const s of sources) {
      const hit = findRule(s.text, cls);
      if (hit) return { kind: hit.apply ? "@apply" : "css", file: s.file, line: hit.line };
    }
    return { kind: "plugin", plugins };
  }

  // ---- Colors by value, to name the utility that gives a class's color.
  let colors;
  const UTILITY_PREFIX = { color: "text", "text-decoration-color": "decoration" };
  /** `#6b7280`, `rgb(107 114 128 / 1)` and `rgb(107, 114, 128)` → `107 114 128`, for opaque colors. */
  const rgb = (v) => {
    const s = String(v).trim().toLowerCase();
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s)?.[1];
    if (hex) {
      const h = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(" ");
    }
    const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[/,]\s*([\d.]+%?)\s*)?\)$/.exec(s);
    if (m && (m[4] === undefined || m[4] === "1" || m[4] === "100%"))
      return m.slice(1, 4).join(" ");
    return s.replace(/\s+/g, " ");
  };
  /** The theme color whose value is `value`, by name (`gray-500`). */
  function colorKey(value) {
    if (!colors) {
      colors = new Map();
      const visit = (obj, prefix) => {
        for (const [k, v] of Object.entries(obj ?? {})) {
          const name = k === "DEFAULT" ? prefix.slice(0, -1) : `${prefix}${k}`;
          if (typeof v === "string") {
            if (!colors.has(rgb(v))) colors.set(rgb(v), name);
          } else if (v && typeof v === "object") visit(v, `${name}-`);
        }
      };
      visit(theme.colors, "");
    }
    return colors.get(rgb(value));
  }
  /** The utility that sets `property` to `value`: a theme color's by name, otherwise an arbitrary one. */
  function utilityFor(property, value) {
    const prefix = UTILITY_PREFIX[property];
    const key = prefix && colorKey(value);
    if (key) return `${prefix}-${key}`;
    const arbitrary = value.trim().replace(/\s+/g, "_");
    return prefix ? `${prefix}-[${arbitrary}]` : `[${property}:${arbitrary}]`;
  }

  return {
    version,
    entry,
    config: configPath,
    /** Build every class to resolve in one run of the project's Tailwind, and once more without its CSS and plugins to tell Tailwind's own utilities. */
    async prepare(classes) {
      const all = [...new Set([...classes, ...classes.map(bare), ...own])];
      const full = parseCss(await build(css, config, all));
      custom = classesInAst(full, []);
      rootVars = new Map();
      walk(full, (d, ctx) => {
        if (
          d.property.startsWith("--") &&
          !ctx.at.length &&
          ctx.sel.length === 1 &&
          /(^|,\s*)(\*|:root|html)/.test(ctx.sel[0])
        ) {
          rootVars.set(d.property, d.value);
        }
      });
      // Without `presets`, v3 takes its own default config: an empty list would drop it.
      const noPlugins = {
        ...config,
        plugins: [],
        ...(config.presets ? { presets: config.presets.map((p) => ({ ...p, plugins: [] })) } : {}),
      };
      const stockBuild = parseCss(
        await build("@tailwind components;\n@tailwind utilities;", noPlugins, all),
      );
      core = new Set(classesInAst(stockBuild, []).keys());
      prepared = new Set(all);
    },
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
      const b = bare(cls);
      const { rules } = classRules(cls);
      const sets = [...new Set(rules.filter((d) => WATCH.has(d.property)).map((d) => d.property))];
      const isCore = core.has(b) && !own.has(b);
      return {
        class: cls,
        base: b,
        core: isCore,
        sets,
        setsType: sets.some((p) => TYPE.includes(p)),
        theme: themeOf(b),
        ...(isCore ? {} : { definition: definition(b), extras: this.extras(cls) }),
      };
    },
    /** The color and decoration values a project class sets on its own text, each with the utility that gives it. */
    extras(cls) {
      const values = this.resolveCombo([cls]).resolved?.base ?? {};
      return EXTRA.filter((p) => values[p]).map((p) => ({
        property: p,
        value: values[p].css,
        utility: utilityFor(p, values[p].css),
      }));
    },
    resolveCombo(classes) {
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
        for (const d of r.rules) rules.push({ ...d, cls: c });
      }
      return { classes, unknown, perClass, ...cascade(rules, (name) => rootVars.get(name)) };
    },
    /**
     * The theme's type tokens (`fontSize.sm`, `fontSize.sm.lineHeight`), each marked with where it's set:
     * the project's config, or Tailwind's default. A token the project sets says whether Tailwind's own
     * theme has the name too (`stock`).
     */
    *themeTokens() {
      yield* tokens;
    },
    /** The plain-CSS classes the project defines, each with the type properties it sets. */
    *customClasses() {
      for (const cls of own) {
        const hits = custom.get(cls) ?? [];
        const sets = [
          ...new Set(
            hits.flatMap((h) => h.decls.map((d) => d.property)).filter((p) => WATCH.has(p)),
          ),
        ];
        if (sets.length)
          yield { class: cls, sets, rules: hits.map(({ index: _index, ...h }) => h) };
      }
    },
    /** v3 has no `@utility`: the project's utilities are CSS in `@layer utilities`. */
    utilities: () => [],
    colorKey,
    /** The project's own CSS rules for inline tags (`code {…}`, `a:hover {…}`), as written. */
    tagRules: () => tagRules(sources),
    /** The config's screens, `md` and the rest, with their widths in rem: those that are one width. */
    breakpoints() {
      return Object.entries(theme.screens ?? {})
        .filter(([, value]) => typeof value === "string")
        .map(([name, value]) => ({ name, value, length: evalLength(value) }))
        .filter((b) => b.length?.unit === "px")
        .map((b) => ({ name: b.name, value: b.value, rem: b.length.n / 16 }));
    },
    // The files the config's `content` globs match, from the project's root (v3 reads them from the
    // directory it runs in), or from the config's when `relative` is set, with v3's own extractor.
    scanner(projectRoot) {
      const fg = req("fast-glob");
      const { files: globs, relative, extract, transform } = resolved.content;
      const cwd = relative ? path.dirname(configPath) : projectRoot;
      const patterns = globs.filter((f) => typeof f === "string");
      const files = [
        ...new Set(fg.sync(patterns, { cwd, absolute: true }).map((f) => realpathSync(f))),
      ].sort();
      const { defaultExtractor } = req("./lib/lib/defaultExtractor.js");
      const fallback = defaultExtractor({ tailwindConfig: resolved });
      const svelte = (content) => content.replace(/(?:^|\s)class:/g, " ");
      return {
        files,
        /** The candidates v3 extracts from each line, at each place in the line they stand alone. */
        getCandidatesWithPositions({ content, extension }) {
          const extractor = extract[extension] ?? extract.DEFAULT ?? fallback;
          const transformer =
            transform[extension] ??
            transform.DEFAULT ??
            (extension === "svelte" ? svelte : (c) => c);
          const out = [];
          const edge = /[\s"'`<>=,;{}()]/;
          let offset = 0;
          for (const line of content.split("\n")) {
            for (const candidate of new Set(extractor(transformer(line)))) {
              if (typeof candidate !== "string" || !candidate) continue;
              for (let i = line.indexOf(candidate); i >= 0; i = line.indexOf(candidate, i + 1)) {
                const after = i + candidate.length;
                if (i > 0 && !edge.test(line[i - 1])) continue;
                if (after < line.length && !edge.test(line[after])) continue;
                out.push({ candidate, position: offset + i });
              }
            }
            offset += line.length + 1;
          }
          return out;
        },
      };
    },
  };
}

/**
 * The entry with its local `@import`s inlined, as Vite's postcss-import does before Tailwind runs,
 * and `@import "tailwindcss/base"` and its siblings as the `@tailwind` directives they hold.
 */
function inline(file, seen = new Set()) {
  if (seen.has(file) || !existsSync(file)) return "";
  seen.add(file);
  return readFileSync(file, "utf8")
    .replace(
      /@import\s+["']tailwindcss\/(base|components|utilities|variants)(?:\.css)?["']\s*;/g,
      "@tailwind $1;",
    )
    .replace(/@import\s+["'](\.{1,2}\/[^"']+)["']\s*;/g, (_, rel) =>
      inline(path.resolve(path.dirname(file), rel), seen),
    );
}

/** The top-level entries of the JS array whose `[` is at `open`, each with its offset. */
function topLevel(text, open) {
  const out = [];
  let depth = 0;
  let from = open + 1;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") {
      const end = text.indexOf(c, i + 1);
      i = end < 0 ? text.length : end;
      continue;
    }
    if (c === "[" || c === "(" || c === "{") depth++;
    else if (c === "]" || c === ")" || c === "}") {
      if (--depth === 0) {
        out.push({ text: text.slice(from, i), start: from });
        break;
      }
    } else if (c === "," && depth === 1) {
      out.push({ text: text.slice(from, i), start: from });
      from = i + 1;
    }
  }
  return out
    .map(({ text: t, start }) => {
      const lead = t.length - t.trimStart().length;
      return { text: t.trim(), start: start + lead };
    })
    .filter((e) => e.text && !e.text.startsWith("//"));
}
