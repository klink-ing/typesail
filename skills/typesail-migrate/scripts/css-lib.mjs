// Shared by tw4.mjs and tw3.mjs: a small CSS parser, selector tests, var()/calc() resolution and the
// per-element cascade. Also the helpers the other scripts share: rounding, formatting and the Tailwind
// version. No dependencies.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

/** The type properties: the eight a typesail style sets. A class that sets one is a type class. */
export const TYPE = [
  "font-size",
  "line-height",
  "letter-spacing",
  "font-weight",
  "font-family",
  "font-variation-settings",
  "font-style",
  "text-transform",
];
/** The text properties beside type that the inventory also reads: color, decoration and the rest, for mods and elements. */
export const EXTRA = [
  "color",
  "text-decoration-line",
  "text-decoration-color",
  "text-decoration-thickness",
  "text-decoration-style",
  "text-underline-offset",
  "font-feature-settings",
  "text-wrap",
];
/** Every property the inventory reads: TYPE and EXTRA. A class that sets none of them isn't in the inventory. */
export const WATCH = new Set([...TYPE, ...EXTRA]);
/** Tags that sit inside text, which elements style. */
export const INLINE_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "cite",
  "code",
  "del",
  "dfn",
  "em",
  "i",
  "ins",
  "kbd",
  "mark",
  "q",
  "s",
  "samp",
  "small",
  "strong",
  "sub",
  "sup",
  "u",
  "var",
]);
export const ROOT_PX = 16;

/** A package's real directory, walking up node_modules as Node does (package.json isn't always exported). */
export function findPackage(name, from) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const p = path.join(dir, "node_modules", name, "package.json");
    if (existsSync(p)) return realpathSync(path.dirname(p));
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** `md:hover:text-sm` → `md:hover` (the last `:` outside brackets, as typesail's parseClass). */
export function variantsOf(token) {
  let depth = 0,
    last = -1;
  for (let i = 0; i < token.length; i++) {
    const c = token[i];
    if (c === "[" || c === "(") depth++;
    else if ((c === "]" || c === ")") && depth > 0) depth--;
    else if (c === ":" && depth === 0) last = i;
  }
  return last < 0 ? "" : token.slice(0, last);
}

/** Minimal nested-CSS parser for Tailwind's output: rules, at-rules, declarations. */
export function parseCss(css) {
  let i = 0;
  const decl = (s) => {
    s = s.trim();
    const k = s.indexOf(":");
    let v = s.slice(k + 1).trim();
    const important = v.endsWith("!important");
    if (important) v = v.replace(/\s*!important$/, "");
    return { kind: "declaration", property: s.slice(0, k).trim(), value: v, important };
  };
  const block = () => {
    const nodes = [];
    let buf = "";
    while (i < css.length) {
      const c = css[i];
      if (c === "/" && css[i + 1] === "*") {
        i = css.indexOf("*/", i + 2) + 2;
        continue;
      }
      if (c === '"' || c === "'") {
        const j = css.indexOf(c, i + 1);
        buf += css.slice(i, j + 1);
        i = j + 1;
        continue;
      }
      if (c === "\\") {
        buf += css.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === "(" || c === "[") {
        const open = c,
          close = c === "(" ? ")" : "]";
        let d = 0,
          j = i;
        for (; j < css.length; j++) {
          if (css[j] === "\\") {
            j++;
            continue;
          }
          if (css[j] === open) d++;
          else if (css[j] === close && --d === 0) break;
        }
        buf += css.slice(i, j + 1);
        i = j + 1;
        continue;
      }
      if (c === "{") {
        i++;
        const head = buf.trim();
        buf = "";
        const kids = block();
        nodes.push(
          head.startsWith("@")
            ? {
                kind: "at-rule",
                name: head.split(/\s/)[0],
                params: head.replace(/^@\S+\s*/, ""),
                nodes: kids,
              }
            : { kind: "rule", selector: head, nodes: kids },
        );
        continue;
      }
      if (c === "}") {
        i++;
        if (buf.trim()) nodes.push(decl(buf));
        return nodes;
      }
      if (c === ";") {
        i++;
        if (buf.trim() && !buf.trim().startsWith("@")) nodes.push(decl(buf));
        buf = "";
        continue;
      }
      buf += c;
      i++;
    }
    return nodes;
  };
  return block();
}

/** Walk an AST: fn(decl, ctx) with the at-rule chain, layer and selector chain above each declaration. */
export function walk(nodes, fn, ctx = { at: [], layer: "unlayered", sel: [] }) {
  for (const n of nodes) {
    if (n.kind === "declaration") fn(n, ctx);
    else if (n.kind === "rule") walk(n.nodes, fn, { ...ctx, sel: [...ctx.sel, n.selector] });
    else if (n.kind === "at-rule") {
      if (n.name === "@property" || n.name === "@keyframes" || n.name === "@font-face") continue;
      if (n.name === "@layer") walk(n.nodes, fn, { ...ctx, layer: n.params });
      else walk(n.nodes, fn, { ...ctx, at: [...ctx.at, `${n.name} ${n.params}`] });
    } else if (n.nodes) walk(n.nodes, fn, ctx);
  }
}

export function splitTop(sel, seps) {
  const parts = [];
  let d = 0,
    from = 0;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "(" || c === "[") d++;
    else if (c === ")" || c === "]") d--;
    else if (d === 0 && seps.includes(c)) {
      parts.push(sel.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(sel.slice(from));
  return parts.map((x) => x.trim()).filter(Boolean);
}
/** Whether a selector's subject (its last compound, looking inside :is()/:where()) holds `cls`. */
export function targetsSelf(sel, cls) {
  return splitTop(sel, ",").some((alt) => {
    const last = splitTop(alt, " >+~").pop() ?? "";
    if (last.includes(cls)) return true;
    const m = /^:(?:is|where)\((.*)\)$/.exec(last);
    return m ? targetsSelf(m[1], cls) : false;
  });
}
/** `.prose h2` → `h2`; null when the class is the subject. */
export function descendantPart(sel, clsSel) {
  if (targetsSelf(sel, clsSel)) return null;
  const parts = splitTop(splitTop(sel, ",")[0], " >+~");
  const i = parts.findIndex((p) => p.includes(clsSel));
  return i < 0 ? null : parts.slice(i + 1).join(" ");
}
/** `:where(h2):not(:where([class~="not-prose"], [class~="not-prose"] *))` → `h2`, and a nested `& h2` too. */
export const cleanSelector = (sel) =>
  sel
    .replace(/^&\s+/, "")
    .replace(/:not\(:where\(\[class~="not-[\w-]+"\],\s*\[class~="not-[\w-]+"\] \*\)\)/g, "")
    .replace(/:where\(([^()]*)\)/g, "$1")
    .trim();
/** A class as it appears in a selector. */
export const esc = (cls) =>
  cls.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`).replace(/^(\d)/, "\\3$1 ");

/** Every class in an AST, with the rules that name it: class → [{ selector, at, layer, decls, index }]. */
export function classesInAst(ast, skipLayers = ["theme", "base", "properties"]) {
  const out = new Map();
  let index = 0;
  const visit = (nodes, ctx) => {
    for (const n of nodes) {
      if (n.kind === "at-rule") {
        if (n.name === "@property" || n.name === "@keyframes" || n.name === "@font-face") continue;
        const next =
          n.name === "@layer"
            ? { ...ctx, layer: n.params }
            : { ...ctx, at: [...ctx.at, `${n.name} ${n.params}`] };
        if (skipLayers.includes(next.layer)) continue;
        visit(n.nodes, next);
      } else if (n.kind === "rule") {
        const decls = n.nodes
          .filter((x) => x.kind === "declaration")
          .map(({ property, value, important }) => ({ property, value, important }));
        const selector = [...ctx.sel, n.selector].join(" ");
        const i = index++;
        if (decls.length) {
          const seen = new Set();
          for (const m of n.selector.matchAll(/\.((?:\\.|[a-zA-Z0-9_-])+)/g)) {
            const cls = m[1].replace(/\\3(\d) /g, "$1").replace(/\\(.)/g, "$1");
            if (seen.has(cls)) continue;
            seen.add(cls);
            if (!out.has(cls)) out.set(cls, []);
            out.get(cls).push({ selector, at: ctx.at, layer: ctx.layer, decls, index: i });
          }
        }
        visit(
          n.nodes.filter((x) => x.kind !== "declaration"),
          { ...ctx, sel: [...ctx.sel, n.selector] },
        );
      }
    }
  };
  visit(ast, { at: [], layer: "unlayered", sel: [] });
  return out;
}

function topComma(s) {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") d++;
    else if (s[i] === ")") d--;
    else if (s[i] === "," && d === 0) return i;
  }
  return -1;
}
/** Replace var(--x, fallback) from the element's custom properties, then `lookup` (theme, :root). */
export function substitute(value, vars, lookup, depth = 0) {
  if (depth > 20 || !value.includes("var(")) return value;
  let out = "",
    i = 0;
  while (i < value.length) {
    const k = value.indexOf("var(", i);
    if (k < 0) {
      out += value.slice(i);
      break;
    }
    out += value.slice(i, k);
    let d = 0,
      j = k + 3;
    for (; j < value.length; j++) {
      if (value[j] === "(") d++;
      else if (value[j] === ")" && --d === 0) break;
    }
    const inner = value.slice(k + 4, j);
    const comma = topComma(inner);
    const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma < 0 ? undefined : inner.slice(comma + 1).trim();
    let v = vars.has(name) ? vars.get(name) : lookup(name);
    if (v === undefined || v === "initial" || v === "") v = fallback;
    out += v === undefined ? `var(${name})` : substitute(v, vars, lookup, depth + 1);
    i = j + 1;
  }
  return out;
}

/** calc() over numbers, px, rem (as px) and em. { n, unit } or undefined. */
export function evalLength(v) {
  const s = v.replace(/calc\(/g, "(");
  const toks = s.match(/-?\d*\.?\d+(?:e-?\d+)?(?:px|rem|em|%)?|[-+*/()]/g);
  if (!toks || toks.join("") !== s.replace(/\s/g, "")) return undefined;
  let p = 0;
  const num = (t) => {
    const m = /^(-?\d*\.?\d+(?:e-?\d+)?)(px|rem|em|%)?$/.exec(t);
    return (
      m && { n: +m[1] * (m[2] === "rem" ? ROOT_PX : 1), unit: m[2] === "rem" ? "px" : (m[2] ?? "") }
    );
  };
  const atom = () => {
    const t = toks[p++];
    if (t === "(") {
      const r = expr();
      p++;
      return r;
    }
    if (t === "-") {
      const r = atom();
      return r && { n: -r.n, unit: r.unit };
    }
    return num(t);
  };
  const term = () => {
    let a = atom();
    while (a && (toks[p] === "*" || toks[p] === "/")) {
      const op = toks[p++];
      const b = atom();
      if (!b) return undefined;
      a =
        op === "*"
          ? { n: a.n * b.n, unit: a.unit || b.unit }
          : { n: a.n / b.n, unit: a.unit === b.unit ? "" : a.unit };
    }
    return a;
  };
  const expr = () => {
    let a = term();
    while (a && (toks[p] === "+" || toks[p] === "-")) {
      const op = toks[p++];
      const b = term();
      if (!b || a.unit !== b.unit) return undefined;
      a = { n: op === "+" ? a.n + b.n : a.n - b.n, unit: a.unit };
    }
    return a;
  };
  const r = expr();
  return p === toks.length ? r : undefined;
}
export const round = (n) => Math.round(n * 10000) / 10000;
/** `"Inter Display", ui-sans-serif` → `Inter Display`. */
export const firstFamily = (css) =>
  css
    .split(",")[0]
    .trim()
    .replace(/^["']|["']$/g, "");
/** The uses at some sites: an option's site counts the calls that pick it, any other site one. */
export const usesOf = (sites) => sites.reduce((n, s) => n + (s.n ?? 1), 0);
/** A Markdown code span. */
export const code = (s) => `\`${s}\``;
/** A Tailwind version's major number: `3` for `3.4.19`. */
export const tailwindMajor = (version) => Number(String(version ?? "").split(".")[0]);

/** `13px / 1.35, 600, uppercase`, then `md: 36px / 1.1111` for each variant that changes type. */
export function describe(resolved) {
  const one = (v) => {
    const parts = [];
    const size = v["font-size"];
    const lh = v["line-height"];
    const leading = lh
      ? lh.ratio !== undefined
        ? `${lh.ratio}${lh.px !== undefined ? ` (${lh.px}px)` : ""}`
        : lh.css
      : undefined;
    if (size)
      parts.push(
        `${size.px !== undefined ? `${size.px}px` : size.css}${leading ? ` / ${leading}` : " / inherited leading"}`,
      );
    else if (leading) parts.push(`leading ${leading}`);
    if (v["font-weight"]) parts.push(v["font-weight"].css);
    if (v["letter-spacing"])
      parts.push(
        v["letter-spacing"].em !== undefined
          ? `${v["letter-spacing"].em}em`
          : v["letter-spacing"].css,
      );
    for (const p of ["text-transform", "font-style"]) if (v[p]) parts.push(v[p].css);
    if (v["font-family"]) parts.push(firstFamily(v["font-family"].css));
    if (v["font-variation-settings"]) parts.push(`variation ${v["font-variation-settings"].css}`);
    return parts.join(", ");
  };
  const base = one(resolved?.base ?? {});
  const conds = Object.entries(resolved ?? {})
    .filter(([k, v]) => k !== "base" && Object.keys(v).some((p) => TYPE.includes(p)))
    .map(([k, v]) => `${k}: ${one(v)}`);
  return [base || "sets no type property", ...conds].join("<br>");
}

/** Add px / ratio / em readings to resolved CSS values. */
export function normalize(resolved) {
  const out = {};
  const fs = resolved["font-size"] && evalLength(resolved["font-size"]);
  const fontPx = fs && fs.unit === "px" ? fs.n : undefined;
  for (const [p, v] of Object.entries(resolved)) {
    const entry = { css: v };
    const l = evalLength(v);
    if (p === "font-size" && l?.unit === "px") entry.px = round(l.n);
    if (p === "line-height" && l) {
      if (l.unit === "") entry.ratio = round(l.n);
      else if (l.unit === "px") {
        entry.px = round(l.n);
        if (fontPx) entry.ratio = round(l.n / fontPx);
      } else if (l.unit === "%") entry.ratio = round(l.n / 100);
      else if (l.unit === "em") entry.ratio = round(l.n);
    }
    if (p === "letter-spacing" && l) {
      if (l.unit === "em") entry.em = round(l.n);
      else if (l.unit === "px" && fontPx) entry.em = round(l.n / fontPx);
      else if (l.n === 0) entry.em = 0;
    }
    out[p] = entry;
  }
  return out;
}

const LAYER_RANK = { base: 1, components: 2, utilities: 3, unlayered: 4 };
/**
 * The cascade on one element. `rules` are { cls, property, value, important, cond, descendant, layer, order }
 * where `order` is the rule's place within its layer. Returns resolved values per condition ("base" is
 * no condition; the others list only what they change) and descendant rules (prose) in cascade order.
 */
export function cascade(rules, lookup) {
  const rank = (d) => [d.important ? 1 : 0, LAYER_RANK[d.layer] ?? 3, d.cond ? 1 : 0, d.order];
  const cmp = (a, b) => {
    const x = rank(a),
      y = rank(b);
    for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] - y[k];
    return 0;
  };
  const own = rules.filter((d) => d.descendant === null).sort(cmp);
  const conds = ["", ...new Set(own.map((d) => d.cond).filter(Boolean))];
  const resolved = {};
  // The element's own CSS beside its type, such as a container's max-width.
  const style = {};
  for (const cond of conds) {
    const winners = new Map();
    for (const d of own) if (d.cond === "" || d.cond === cond) winners.set(d.property, d.value);
    const vars = new Map([...winners].filter(([p]) => p.startsWith("--")));
    const values = {};
    for (const [p, v] of winners) if (WATCH.has(p)) values[p] = substitute(v, vars, lookup);
    if (cond === "") {
      for (const [p, v] of winners)
        if (!WATCH.has(p) && !p.startsWith("--")) style[p] = substitute(v, vars, lookup);
    }
    if (cond === "") resolved.base = normalize(values);
    else {
      const changed = Object.fromEntries(
        Object.entries(normalize(values)).filter(([p, v]) => resolved.base?.[p]?.css !== v.css),
      );
      if (Object.keys(changed).length) resolved[cond] = changed;
    }
  }
  const elVars = new Map();
  for (const d of own)
    if (d.cond === "" && d.property.startsWith("--")) elVars.set(d.property, d.value);
  const descendants = {};
  for (const d of rules.filter((d) => d.descendant !== null && d.cond === "").sort(cmp)) {
    if (d.property.startsWith("--")) continue;
    const key = cleanSelector(d.descendant);
    const m = /^:is\((.*)\)$/.exec(key);
    for (const k of m ? splitTop(m[1], ",") : [key])
      (descendants[k] ??= {})[d.property] = substitute(d.value, elVars, lookup);
  }
  return { resolved, descendants, style };
}

/**
 * What tw4.mjs and tw3.mjs share, over their own lookups:
 * - `classRules(cls)`: { kind, rules }, each rule { property, value, important, cond, descendant, layer, … };
 * - `ruleOrder(classes)`: a function (rule, cls) → the rule's place in its layer, for one combination;
 * - `lookup(name)`: a theme or `:root` variable's value;
 * - `colorKey(value)`: the theme color with that value, by name;
 * - `classHits()`: [class, its rules in the project's CSS] for each class the project's CSS defines.
 */
export function sharedLoader({ classRules, ruleOrder, lookup, colorKey, classHits }) {
  const UTILITY_PREFIX = { color: "text", "text-decoration-color": "decoration" };
  /** The utility that sets `property` to `value`: a theme color's by name, otherwise an arbitrary one. */
  function utilityFor(property, value) {
    const prefix = UTILITY_PREFIX[property];
    const key = prefix && colorKey(value);
    if (key) return `${prefix}-${key}`;
    const arbitrary = value.trim().replace(/\s+/g, "_");
    return prefix ? `${prefix}-[${arbitrary}]` : `[${property}:${arbitrary}]`;
  }
  function resolveCombo(classes) {
    const orderOf = ruleOrder(classes);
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
      for (const d of r.rules) rules.push({ ...d, cls: c, order: orderOf(d, c) });
    }
    return { classes, unknown, perClass, ...cascade(rules, lookup) };
  }
  return {
    resolveCombo,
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
    /** The color and decoration values a project class sets on its own text, each with the utility that gives it. */
    extras(cls) {
      const base = resolveCombo([cls]).resolved?.base ?? {};
      return EXTRA.filter((p) => base[p]).map((p) => ({
        property: p,
        value: base[p].css,
        utility: utilityFor(p, base[p].css),
      }));
    },
    /** The plain-CSS classes the project defines, each with the type properties it sets. */
    *customClasses() {
      for (const [cls, hits] of classHits()) {
        const sets = [
          ...new Set(
            hits.flatMap((h) => h.decls.map((d) => d.property)).filter((p) => WATCH.has(p)),
          ),
        ];
        if (sets.length)
          yield { class: cls, sets, rules: hits.map(({ index: _index, ...h }) => h) };
      }
    },
    colorKey,
  };
}

/** The breakpoints ({ name, value }) that are one width in px, with that width in rem. */
export function breakpointsIn(list) {
  return list
    .map((b) => ({ ...b, length: b.value && evalLength(b.value) }))
    .filter((b) => b.length?.unit === "px")
    .map((b) => ({ name: b.name, value: b.value, rem: b.length.n / ROOT_PX }));
}

/** Descendant values in px: em font sizes against the container's, em margins against the element's own. */
export function richPx(r) {
  const containerPx = r.resolved.base?.["font-size"]?.px ?? ROOT_PX;
  const len = (v, emPx) => {
    const l = evalLength(v.replace(/(-?\d*\.?\d+)em\b/g, (_, n) => `${n * emPx}px`));
    return l && (l.unit === "px" || l.n === 0) ? round(l.n) : undefined;
  };
  const out = {};
  for (const [sel, decls] of Object.entries(r.descendants ?? {})) {
    const fs = decls["font-size"] ? len(decls["font-size"], containerPx) : containerPx;
    const row = { fontPx: fs };
    for (const [p, v] of Object.entries(decls)) {
      if (p === "font-size") continue;
      if (p === "line-height") {
        const l = evalLength(v);
        row[p] = l?.unit === "" ? round(l.n) : len(v, fs) !== undefined ? `${len(v, fs)}px` : v;
        continue;
      }
      const px = /^(margin|padding|text-underline-offset|border)/.test(p) ? len(v, fs) : undefined;
      row[p] = px !== undefined ? `${px}px` : v;
    }
    out[sel] = row;
  }
  return out;
}

/** The entry and the local CSS files it imports, each with its `@theme` variables, `@utility` names and `@plugin`s. */
export function cssSources(entry) {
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
      // `--text-*: initial` resets a namespace, and `--*: initial` the whole theme.
      for (const m of body.matchAll(/(--[\w-]*\*?)\s*:\s*([^;]+);/g)) {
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

/** The rules in a project's CSS sources for inline tags (`code {…}`, `a:hover {…}`), as written. */
export function tagRules(sources) {
  const out = [];
  for (const s of sources) {
    const text = s.text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
    for (const m of text.matchAll(/(^|[{};])([^{};@]+)\{/g)) {
      const alts = m[2].split(",").map((a) => a.trim());
      if (!alts.every((a) => /^[a-z][a-z0-9]*(?::{1,2}[a-z-]+(?:\([^)]*\))?)*$/.test(a))) continue;
      const tags = [...new Set(alts.map((a) => /^[a-z0-9]+/.exec(a)[0]))];
      if (!tags.some((t) => INLINE_TAGS.has(t))) continue;
      const at = m.index + m[1].length + (m[2].length - m[2].trimStart().length);
      const open = m.index + m[0].length - 1;
      out.push({
        selector: alts.join(", "),
        tags,
        file: s.file,
        line: text.slice(0, at).split("\n").length,
        body: text
          .slice(open + 1, matchBrace(text, open))
          .trim()
          .replace(/\s+/g, " "),
      });
    }
  }
  return out;
}

/** The index of the `}` that closes the `{` at `open`. */
export function matchBrace(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i;
  }
  return text.length;
}

/** The first rule in a CSS source whose selector names `.cls`, and whether its block uses `@apply`. */
export function findRule(text, cls) {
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
