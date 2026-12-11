// Find every class combination in a Tailwind v3 or v4 project's markup, with its element and
// component, and resolve each through the project's Tailwind. Reads the project, writes nothing.
//
//   node inventory.mjs <project-root> <css-entry> [--config <tailwind.config.*>] > inventory.jsonl
//
// On v3, the config is the one `--config` names, the entry's `@config`, or the nearest
// tailwind.config.* above the entry. Needs oxc-parser installed next to this script. One JSON
// record per line:
//   {type:"meta"}          the Tailwind version and entry, and on v3 the config
//   {type:"theme"}         a theme type token: the project's (v4 @theme, v3 config) or Tailwind's default
//   {type:"class"}         a class that sets a type, color or decoration property: Tailwind's own, or the
//                          project's and where it's defined; `container` when it styles the elements inside it
//   {type:"occurrence"}    a class site: its tag, component, and the combinations of type classes it can produce
//   {type:"unattributed"}  a type class Tailwind's own scanner finds outside every class site read
//   {type:"error"}         a file that didn't parse
//   {type:"breakpoint"}    a theme breakpoint and its width in rem
//   {type:"inline"}        an inline tag in the markup (`<a>`, `<strong>`, …), with or without classes
//   {type:"tagrule"}       a rule in the project's CSS for inline tags, as written
//   {type:"rich"}          a combination with a container class: the rules for the elements inside it
//   {type:"html"}          an element that renders HTML or Markdown it's given (`dangerouslySetInnerHTML`)
//   {type:"call"}          a component's call in JSX (`<Button size="lg">`): its props' values, null where not literal
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { parseSync } from "oxc-parser";
import { INLINE_TAGS, richPx } from "./css-lib.mjs";
import { load } from "./resolve.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--config");
const config = at >= 0 ? args.splice(at, 2)[1] : undefined;
const [rootArg, entryArg] = args;
if (!rootArg || !entryArg)
  throw new Error("usage: node inventory.mjs <project-root> <css-entry> [--config <file>]");
const root = realpathSync(path.resolve(rootArg));
const tw = await load(entryArg, { config });
const rel = (f) => path.relative(root, f);
const print = (o) => console.log(JSON.stringify(o));

// typesail's lint defaults (its `attributes`, `callees` and `variables` settings), so this inventory
// covers what the lint will read, plus size, variant and style maps.
const glob = (ps) => {
  const res = ps.map(
    (p) =>
      new RegExp(
        `^${p
          .split("*")
          .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*")}$`,
        "i",
      ),
  );
  return (n) => res.some((r) => r.test(n));
};
const isAttr = glob(["class", "classlist", "*classname"]);
const isCallee = glob(["cn", "cx", "clsx", "twMerge", "twJoin", "cva", "tv"]);
const isClassVar = glob(["*class*", "*size*", "*variant*", "*style*"]);
// Components that render Markdown.
const MARKDOWN = /^(ReactMarkdown|Markdown|MDXProvider|MDXRemote|MDXContent)$/;

// The project's Tailwind's own scanner, for the file list and the completeness check.
const scanner = tw.scanner(root);
// Sorted, since Tailwind's scanner lists them in a different order each run.
const files = scanner.files
  .filter((f) => /\.(m?[jt]sx?|html|vue|svelte|astro|mdx?)$/.test(f))
  .sort();

print({
  type: "meta",
  tailwind: tw.version,
  entry: rel(tw.entry),
  ...(tw.config ? { config: rel(tw.config) } : {}),
  files: files.length,
});
for (const b of tw.breakpoints()) print({ type: "breakpoint", ...b });
for (const r of tw.tagRules()) print({ type: "tagrule", ...r, file: rel(r.file) });
// A size the project names itself, such as `--text-heading-1` (`fontSize.heading-1` in a v3 config), is
// a step of its own scale: resolve the utility it makes, so the scale's values are known even where the
// markup doesn't use it alone.
const scaleUtility = (t) => {
  if (t.source !== "project" || t.stock) return undefined;
  if (/^--text-(?!.*--)/.test(t.name)) return `text-${t.name.slice("--text-".length)}`;
  if (/^fontSize\.(?!DEFAULT$)[^.]+$/.test(t.name))
    return `text-${t.name.slice("fontSize.".length)}`;
};
const theme = [...tw.themeTokens()].map((t) => ({ t, utility: scaleUtility(t) }));
const scale = theme.flatMap((s) => s.utility ?? []);
// v3 resolves only the classes it has built.
if (scale.length) await tw.prepare(scale);
for (const { t, utility } of theme) {
  print({
    type: "theme",
    ...t,
    ...(t.file ? { file: rel(t.file) } : {}),
    ...(utility ? { utility, resolved: tw.resolveCombo([utility]).resolved } : {}),
  });
}

const out = [];
const loose = []; // scanner candidates outside every class site
for (const file of files) {
  const src = readFileSync(file, "utf8");
  const lineOf = (i) => src.slice(0, i).split("\n").length;
  const spans = []; // [start, end) of every string read as classes
  const where = /\.(m?[jt]sx?)$/.test(file)
    ? scanJs(src, rel(file), lineOf, spans, file)
    : scanMarkup(src, rel(file), lineOf, spans);
  // Completeness: candidates Tailwind finds outside any span read.
  const extension = path.extname(file).slice(1);
  for (const { candidate, position } of scanner.getCandidatesWithPositions({
    content: src,
    extension,
  })) {
    if (spans.some(([s, e]) => position >= s && position < e)) continue;
    loose.push({
      type: "unattributed",
      file: rel(file),
      line: lineOf(position),
      candidate,
      ...where(position),
    });
  }
}

// ---- Resolve: keep only the classes that set a type, color or decoration property in each combination.
// v3 builds every class it resolves in one run, so it gets them all first.
await tw.prepare([
  ...new Set([
    ...out.flatMap((o) => [
      ...(o.always ?? []),
      ...(o.optional ?? []),
      ...(o.groups ?? []).flatMap((g) => g.options.flatMap((opt) => opt.classes)),
    ]),
    ...loose.map((l) => l.candidate),
  ]),
]);
const infos = new Map();
const info = (cls) => {
  if (!infos.has(cls)) {
    const sets = tw.typeProps(cls);
    // A container styles the elements inside it, as `prose` does.
    const container = sets.some((p) => p.startsWith("descendant "));
    infos.set(
      cls,
      sets.length ? { ...tw.classInfo(cls), ...(container ? { container } : {}) } : null,
    );
  }
  return infos.get(cls);
};
const rich = new Set();
/** A container's insides, once per combination: raw CSS by selector, the same in px, and color names. */
function printRich(classes) {
  const key = [...classes].sort().join(" ");
  if (rich.has(key) || !classes.some((cls) => info(cls)?.container)) return;
  rich.add(key);
  const r = tw.resolveCombo(classes);
  const colors = {};
  const values = [
    r.resolved.base?.color?.css,
    ...Object.values(r.descendants).flatMap((d) =>
      Object.entries(d)
        .filter(([p]) => p.endsWith("color"))
        .map(([, v]) => v),
    ),
  ];
  for (const v of values) if (v && tw.colorKey(v)) colors[v] = tw.colorKey(v);
  print({
    type: "rich",
    key,
    classes,
    descendants: r.descendants,
    px: richPx(r),
    colors,
    style: r.style,
  });
}
// Unattributed classes on one line of one element read as one combination.
const looseSites = new Map();
for (const l of loose) {
  if (!info(l.candidate)) continue;
  const key = [l.file, l.line, l.tag, l.attr].join("\0");
  const site = looseSites.get(key) ?? { ...l, candidate: undefined, classes: [] };
  if (!site.classes.includes(l.candidate)) site.classes.push(l.candidate);
  looseSites.set(key, site);
}
for (const { candidate: _candidate, classes, ...site } of looseSites.values()) {
  printRich(classes);
  print({
    ...site,
    classes,
    typeCombos: [{ classes, resolved: tw.resolveCombo(classes).resolved }],
  });
}
/** More combinations than this at one site, and each variant's options get rows of their own. */
const MAX_COMBINATIONS = 24;
const cache = new Map();
for (const o of out) {
  if (o.type !== "occurrence") {
    print(o);
    continue;
  }
  const typed = (classes) => classes.filter((cls) => info(cls));
  // Each group's options by the type classes they add: options that add the same ones are one option.
  const groups = o.groups.map((g) => {
    const byClasses = new Map();
    for (const opt of g.options) {
      const classes = typed(opt.classes);
      const e = byClasses.get(classes.join(" ")) ?? { keys: [], classes };
      e.keys.push(opt.key);
      byClasses.set(classes.join(" "), e);
    }
    const { options: _options, ...meta } = g;
    return { ...meta, options: [...byClasses.values()] };
  });
  // Each combination is the always classes and one option of each group. With too many, each group's
  // options go with the always classes alone, and the tally says so under Not read.
  const count = groups.reduce((n, g) => n * g.options.length, 1);
  const picks =
    count <= MAX_COMBINATIONS
      ? groups.reduce(
          (acc, g) => acc.flatMap((p) => g.options.map((opt) => [...p, [g, opt]])),
          [[]],
        )
      : groups
          .filter((g) => g.options.length > 1)
          .flatMap((g) => g.options.map((opt) => [[g, opt]]));
  if (count > MAX_COMBINATIONS) {
    o.unlisted = { groups: groups.filter((g) => g.options.length > 1).map((g) => g.via), count };
  }
  o.typeCombos = [];
  for (const p of picks) {
    const classes = [...new Set([...typed(o.always), ...p.flatMap(([, opt]) => opt.classes)])];
    if (!classes.length) continue;
    const key = classes.join(" ");
    if (!cache.has(key)) cache.set(key, tw.resolveCombo(classes).resolved);
    printRich(classes);
    // The options that pick it, from the groups with more than one, each with the prop that picks it.
    const options = p
      .filter(([g]) => g.options.length > 1)
      .map(([{ options: _options, ...g }, opt]) => ({ ...g, keys: opt.keys }));
    o.typeCombos.push({
      classes,
      resolved: cache.get(key),
      ...(options.length ? { options } : {}),
    });
  }
  o.optionalType = o.optional.filter((cls) => info(cls));
  // Optional classes that set a type property make a style of their own when they apply.
  if (o.optionalType.some((cls) => info(cls).setsType)) {
    for (const c of o.typeCombos.slice()) {
      const classes = [...new Set([...c.classes, ...o.optionalType])];
      const key = classes.join(" ");
      if (!cache.has(key)) cache.set(key, tw.resolveCombo(classes).resolved);
      o.typeCombos.push({ ...c, classes, resolved: cache.get(key), optional: true });
    }
  }
  // A site with only dynamic parts stays, so its parts can be traced (tally.mjs links imported constants).
  if (o.typeCombos.length || o.optionalType.length || o.dynamic.length) print(o);
}
// The project's own type classes, used or not, and every class the combinations above use.
for (const c of tw.customClasses()) info(c.class);
for (const u of tw.utilities()) if (!u.name.endsWith("-*")) info(u.name);
for (const i of infos.values()) {
  if (!i) continue;
  const d = i.definition;
  const relDef = d && {
    ...d,
    ...(d.file ? { file: rel(d.file) } : {}),
    ...(d.plugins ? { plugins: d.plugins.map((p) => ({ ...p, file: rel(p.file) })) } : {}),
  };
  // A project class that sets a size is a style of its own: its values, for a system of classes.
  const resolved =
    !i.core && i.class === i.base && i.sets.includes("font-size")
      ? { resolved: tw.resolveCombo([i.class]).resolved }
      : {};
  print({ type: "class", ...i, ...(relDef ? { definition: relDef } : {}), ...resolved });
}

// ---- JS/TS/JSX: an ESTree walk with parents.
function scanJs(src, rel, lineOf, spans, file) {
  const { program, errors } = parseSync(file, src);
  const nowhere = () => ({});
  if (errors.length && !program.body.length) {
    out.push({ type: "error", file: rel, message: errors[0].message });
    return nowhere;
  }
  const consts = new Map(); // name -> init node (file-wide; shadowing ignored)
  const walkAll = (n, fn, parent) => {
    if (!n || typeof n.type !== "string") return;
    fn(n, parent);
    for (const k in n) {
      if (k === "parent") continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === "string" && walkAll(c, fn, n));
      else if (v && typeof v.type === "string") walkAll(v, fn, n);
    }
  };
  const elements = []; // JSX opening elements and attributes, to place unattributed classes
  walkAll(program, (n, p) => {
    n.parent = p;
    if (
      n.type === "VariableDeclarator" &&
      n.id?.type === "Identifier" &&
      p?.kind === "const" &&
      n.init
    ) {
      consts.set(n.id.name, n.init);
    }
    if (n.type === "JSXOpeningElement" || n.type === "JSXAttribute") elements.push(n);
  });

  const tokens = (text) => text.split(/\s+/).filter(Boolean);
  // `follows` names the constants, maps and cva calls a site's classes come from.
  const empty = () => ({ always: [], optional: [], groups: [], dynamic: [], follows: [] });
  const merge = (a, b) => ({
    always: [...a.always, ...b.always],
    optional: [...a.optional, ...b.optional],
    groups: [...a.groups, ...b.groups],
    dynamic: [...a.dynamic, ...b.dynamic],
    follows: [...a.follows, ...b.follows],
  });
  const flat = (r) => [
    ...r.always,
    ...r.optional,
    ...r.groups.flatMap((g) => g.options.flatMap((o) => o.classes)),
  ];
  const following = new Set();
  const unwrap = (n) => {
    while (
      n &&
      /^(TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|TSTypeAssertion|ParenthesizedExpression|ChainExpression|JSXExpressionContainer)$/.test(
        n.type,
      )
    ) {
      n = n.expression;
    }
    return n;
  };
  const snippet = (n) => src.slice(n.start, Math.min(n.end, n.start + 60));

  // The classes an expression can produce.
  function read(n) {
    n = unwrap(n);
    const r = empty();
    if (!n || n.type === "JSXEmptyExpression") return r;
    switch (n.type) {
      case "Literal":
        if (typeof n.value === "string") {
          spans.push([n.start, n.end]);
          r.always.push(...tokens(n.value));
        }
        return r;
      case "TemplateLiteral": {
        n.quasis.forEach((q, i) => {
          spans.push([q.start, q.end]);
          const text = q.value.cooked ?? "";
          const ts = tokens(text);
          // A token glued to `${…}` is only part of a class.
          if (i > 0 && ts.length && !/^\s/.test(text)) r.dynamic.push(`${ts.shift()}…`);
          if (i < n.quasis.length - 1 && ts.length && !/\s$/.test(text))
            r.dynamic.push(`…${ts.pop()}`);
          r.always.push(...ts);
        });
        return n.expressions.reduce((acc, e) => merge(acc, read(e)), r);
      }
      case "ConditionalExpression":
        r.groups.push({
          via: src.slice(n.test.start, n.test.end),
          name: src.slice(n.test.start, n.test.end),
          kind: "condition",
          ...propOf(n.test, n),
          options: [
            { key: "true", classes: flat(read(n.consequent)) },
            { key: "false", classes: flat(read(n.alternate)) },
          ],
        });
        return r;
      case "LogicalExpression":
        if (n.operator === "&&") {
          r.optional.push(...flat(read(n.right)));
          return r;
        }
        r.groups.push({
          via: n.operator,
          name: src.slice(n.start, n.end),
          options: [
            { key: "left", classes: flat(read(n.left)) },
            { key: "right", classes: flat(read(n.right)) },
          ],
        });
        return r;
      case "ArrayExpression":
        return n.elements.reduce(
          (acc, e) => merge(acc, read(e?.type === "SpreadElement" ? e.argument : e)),
          r,
        );
      case "ObjectExpression": // clsx object: keys are classes, values conditions
        for (const p of n.properties) {
          if (p.type !== "Property") continue;
          if (p.key.type === "Literal") {
            spans.push([p.key.start, p.key.end]);
            r.optional.push(...tokens(String(p.key.value)));
          } else if (p.key.type === "Identifier" && !p.computed) {
            spans.push([p.key.start, p.key.end]);
            r.optional.push(p.key.name);
          }
        }
        return r;
      case "Identifier": {
        const init = consts.get(n.name);
        if (!init || following.has(init)) {
          r.dynamic.push(n.name);
          return r;
        }
        following.add(init);
        const inner = read(init);
        following.delete(init);
        return merge(inner, { ...empty(), follows: [n.name] });
      }
      case "MemberExpression": {
        // sizes[size] or sizes.lg: one of a const map's values
        const obj = unwrap(n.object);
        const init = obj.type === "Identifier" && unwrap(consts.get(obj.name));
        if (init?.type === "ObjectExpression") {
          const key = n.computed
            ? n.property.type === "Literal"
              ? String(n.property.value)
              : undefined
            : n.property.name;
          const props = init.properties.filter((p) => p.type === "Property");
          const pick =
            key === undefined
              ? props
              : props.filter((p) => (p.key.name ?? String(p.key.value)) === key);
          r.groups.push({
            via: src.slice(n.start, n.end),
            name: n.computed ? src.slice(n.property.start, n.property.end) : n.property.name,
            kind: "map",
            ...(n.computed ? propOf(n.property, n) : {}),
            options: pick.map((p) => ({
              key: p.key.name ?? String(p.key.value),
              classes: flat(read(p.value)),
            })),
          });
          r.follows.push(obj.name);
          return r;
        }
        r.dynamic.push(src.slice(n.start, n.end));
        return r;
      }
      case "CallExpression": {
        const callee = unwrap(n.callee);
        const name =
          callee.type === "Identifier"
            ? callee.name
            : callee.type === "MemberExpression" && !callee.computed
              ? callee.property.name
              : undefined;
        if (name && isCallee(name) && !/^(cva|tv)$/.test(name)) {
          return n.arguments.reduce((acc, a) => merge(acc, read(a)), r);
        }
        const def = name && unwrap(consts.get(name));
        if (def?.type === "CallExpression" && /^(cva|tv)$/.test(def.callee.name)) {
          return merge(readCva(def, name, n), { ...empty(), follows: [name] });
        }
        r.dynamic.push(snippet(n));
        return r;
      }
      default:
        r.dynamic.push(snippet(n));
        return r;
    }
  }
  const keyOf = (p) =>
    p.key?.name ?? (p.key?.value === undefined ? undefined : String(p.key.value));
  const fnOf = (n) => {
    for (let p = n.parent; p; p = p.parent)
      if (/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(p.type))
        return p;
  };
  // The function's props: its first parameter, and any `const { … } = props` in its body.
  const propsOf = (fn) => {
    const param = fn?.params[0];
    const first = param?.type === "AssignmentPattern" ? param.left : param;
    if (!first) return { patterns: [] };
    const patterns = first.type === "ObjectPattern" ? [first] : [];
    const names = new Set(first.type === "Identifier" ? [first.name] : []);
    for (const p of first.type === "ObjectPattern" ? first.properties : []) {
      if (p.type === "RestElement") names.add(p.argument.name);
    }
    for (const st of fn.body?.body ?? []) {
      for (const d of st.type === "VariableDeclaration" ? st.declarations : []) {
        if (d.id.type === "ObjectPattern" && names.has(d.init?.name)) patterns.push(d.id);
      }
    }
    return { patterns, names };
  };
  // The prop an expression reads, `size` or `props.size`, with the default its destructuring gives.
  function propOf(e, at) {
    e = unwrap(e);
    const { patterns, names } = propsOf(fnOf(at));
    if (e?.type === "MemberExpression" && !e.computed && names?.has(e.object.name)) {
      return { prop: e.property.name };
    }
    if (e?.type !== "Identifier") return {};
    for (const pat of patterns) {
      for (const p of pat.properties) {
        if (p.type !== "Property") continue;
        const v = p.value;
        if (v.type === "Identifier" && v.name === e.name) return { prop: keyOf(p) };
        if (v.type === "AssignmentPattern" && v.left.name === e.name) {
          return {
            prop: keyOf(p),
            ...(v.right.type === "Literal" ? { default: String(v.right.value) } : {}),
          };
        }
      }
    }
    return {};
  }
  // cva(base, { variants, compoundVariants }) or tv({ base, variants }): base always, one group per
  // variant. `use`, the call that picks the variants, gives each variant's prop, or its one option.
  function readCva(call, name, use) {
    const [a0, a1] = call.arguments;
    const cfg = unwrap(call.callee.name === "tv" ? a0 : a1);
    let r = call.callee.name === "tv" ? empty() : read(a0);
    const dv = cfg?.properties?.find((p) => keyOf(p) === "defaultVariants");
    const defaults = new Map(
      (dv?.value.properties ?? []).map((p) => [keyOf(p), String(unwrap(p.value).value)]),
    );
    const arg = unwrap(use?.arguments[0]);
    const props = use ? propsOf(fnOf(use)) : {};
    const isProps = (e) => unwrap(e)?.type === "Identifier" && props.names?.has(unwrap(e).name);
    for (const p of cfg?.properties ?? []) {
      const k = keyOf(p);
      if (k === "base") r = merge(r, read(p.value));
      if (k === "variants") {
        for (const v of p.value.properties ?? []) {
          const vname = keyOf(v);
          let options = (v.value.properties ?? []).map((o) => ({
            key: keyOf(o),
            classes: flat(read(o.value)),
          }));
          // Without a default, a variant can be left out.
          if (!defaults.has(vname)) options.push({ key: "(none)", classes: [] });
          const given =
            arg?.type === "ObjectExpression"
              ? arg.properties.find((q) => q.type === "Property" && keyOf(q) === vname)
              : undefined;
          let pick = {};
          if (given && unwrap(given.value).type === "Literal") {
            options = options.filter((o) => o.key === String(unwrap(given.value).value));
          } else if (given) pick = propOf(given.value, use);
          else if (
            isProps(arg) ||
            arg?.properties?.some((q) => q.type === "SpreadElement" && isProps(q.argument))
          )
            pick = { prop: vname };
          r.groups.push({
            via: `${name}.${vname}`,
            name: vname,
            kind: "cva",
            ...pick,
            ...((pick.default ?? defaults.get(vname))
              ? { default: pick.default ?? defaults.get(vname) }
              : {}),
            options,
          });
        }
      }
      if (k === "compoundVariants") {
        for (const item of p.value.elements ?? []) {
          for (const q of item.properties ?? []) {
            if (/^(class|className)$/.test(q.key.name ?? q.key.value))
              r.optional.push(...flat(read(q.value)));
          }
        }
      }
    }
    return r;
  }

  const component = (n) => {
    for (let p = n.parent; p; p = p.parent) {
      if (p.type === "FunctionDeclaration" && p.id) return p.id.name;
      if (
        (p.type === "ArrowFunctionExpression" || p.type === "FunctionExpression") &&
        p.parent?.type === "VariableDeclarator"
      ) {
        return p.parent.id.name;
      }
      if (p.type === "ClassDeclaration" && p.id) return p.id.name;
      if (p.type === "ExportDefaultDeclaration") return "default";
    }
    return null;
  };
  const tagName = (o) => src.slice(o.name.start, o.name.end);
  const inAttr = (n) => {
    for (let p = n.parent; p; p = p.parent) if (p.type === "JSXAttribute") return true;
    return false;
  };
  const record = (kind, n, r, extra) => {
    if (!r.always.length && !r.optional.length && !r.groups.length && !r.dynamic.length) return;
    out.push({
      type: "occurrence",
      kind,
      file: rel,
      line: lineOf(n.start),
      ...extra,
      always: r.always,
      optional: r.optional,
      groups: r.groups,
      dynamic: r.dynamic,
      follows: [...new Set(r.follows)],
    });
  };

  walkAll(program, (n) => {
    if (
      n.type === "JSXAttribute" &&
      n.name.type === "JSXIdentifier" &&
      isAttr(n.name.name) &&
      n.value
    ) {
      const el = n.parent; // JSXOpeningElement
      record("jsx", n, read(n.value), {
        tag: tagName(el),
        component: component(el),
        attr: n.name.name,
      });
    } else if (n.type === "CallExpression") {
      const callee = unwrap(n.callee);
      const name = callee.type === "Identifier" ? callee.name : undefined;
      if (name && /^(cva|tv)$/.test(name)) {
        const owner = n.parent?.type === "VariableDeclarator" ? n.parent.id.name : name;
        record("cva", n, readCva(n, owner), {
          definition: true,
          name: owner,
          component: component(n),
        });
      } else if (name && isCallee(name) && !inAttr(n) && !(n.parent?.type === "CallExpression")) {
        record(
          "call",
          n,
          n.arguments.reduce((acc, a) => merge(acc, read(a)), empty()),
          {
            callee: name,
            component: component(n),
          },
        );
      }
    } else if (
      n.type === "VariableDeclarator" &&
      n.id?.type === "Identifier" &&
      n.parent?.kind === "const" &&
      n.init
    ) {
      const init = unwrap(n.init);
      // Class constants and maps: by name (*class*, *size*, …), defined where they're written.
      if (
        isClassVar(n.id.name) &&
        /^(Literal|TemplateLiteral|ObjectExpression|ArrayExpression)$/.test(init.type)
      ) {
        if (init.type === "ObjectExpression") {
          for (const p of init.properties) {
            if (p.type !== "Property" || !p.value) continue;
            const v = unwrap(p.value);
            if (
              v.type === "Literal" ||
              v.type === "TemplateLiteral" ||
              v.type === "ArrayExpression"
            ) {
              record("map", p, read(v), {
                definition: true,
                name: `${n.id.name}.${p.key.name ?? p.key.value}`,
                component: component(n),
              });
            }
          }
        } else {
          record("const", n, read(init), {
            definition: true,
            name: n.id.name,
            component: component(n),
          });
        }
      }
    }
  });

  // A JSX attribute's value as a string, or null when it isn't a literal.
  const valueOf = (v) => {
    if (!v) return "true";
    const e = unwrap(v);
    if (e.type === "Literal") return String(e.value);
    if (e.type === "TemplateLiteral" && !e.expressions.length) return e.quasis[0].value.cooked;
    return null;
  };
  for (const el of elements) {
    if (el.type !== "JSXOpeningElement") continue;
    if (el.name.type === "JSXIdentifier" && /^[A-Z]/.test(el.name.name)) {
      const props = {};
      for (const a of el.attributes) {
        if (a.type === "JSXAttribute" && a.name.type === "JSXIdentifier")
          props[a.name.name] = valueOf(a.value);
      }
      out.push({
        type: "call",
        component: el.name.name,
        file: rel,
        line: lineOf(el.start),
        props,
        ...(el.attributes.some((a) => a.type === "JSXSpreadAttribute") ? { spread: true } : {}),
      });
    }
    const html = el.attributes.find(
      (a) =>
        a.type === "JSXAttribute" && /^(dangerouslySetInnerHTML|innerHTML)$/.test(a.name?.name),
    );
    if (html || MARKDOWN.test(tagName(el))) {
      const cls = el.attributes.find(
        (a) => a.type === "JSXAttribute" && a.name.type === "JSXIdentifier" && isAttr(a.name.name),
      );
      out.push({
        type: "html",
        how: html ? html.name.name : `<${tagName(el)}>`,
        tag: tagName(el),
        file: rel,
        line: lineOf(el.start),
        ...(cls ? { classLine: lineOf(cls.start) } : {}),
        component: component(el),
      });
    }
    if (!INLINE_TAGS.has(tagName(el))) continue;
    out.push({
      type: "inline",
      tag: tagName(el),
      file: rel,
      line: lineOf(el.start),
      component: component(el),
      classed: el.attributes.some(
        (a) => a.type === "JSXAttribute" && a.name.type === "JSXIdentifier" && isAttr(a.name.name),
      ),
    });
  }

  // Where an unattributed class sits: the innermost JSX element and attribute around it.
  return (position) => {
    let el;
    let attr;
    for (const n of elements) {
      if (position < n.start || position >= n.end) continue;
      if (n.type === "JSXOpeningElement" && (!el || n.start >= el.start)) el = n;
      if (n.type === "JSXAttribute" && (!attr || n.start >= attr.start)) attr = n;
    }
    const at = el ?? attr;
    return {
      ...(el ? { tag: tagName(el) } : {}),
      ...(attr?.name?.type === "JSXIdentifier" ? { attr: attr.name.name } : {}),
      ...(at ? { component: component(at) } : {}),
    };
  };
}

// ---- HTML-like files: class attributes on tags. Vue/Svelte/Astro bindings are left to the unattributed check.
function scanMarkup(src, rel, lineOf, spans) {
  const comp = path.basename(rel).replace(/\.[^.]+$/, "");
  for (const m of src.matchAll(/<([A-Za-z][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    if (INLINE_TAGS.has(m[1])) {
      out.push({
        type: "inline",
        tag: m[1],
        file: rel,
        line: lineOf(m.index),
        component: comp,
        classed: /(?:^|\s)(class|className)\s*=/.test(m[2]),
      });
    }
    const html = /(?:^|\s)(v-html|set:html|innerHTML|dangerouslySetInnerHTML)\s*=/.exec(m[2]);
    if (html) {
      const cls = /(?:^|\s)(?:class|className)\s*=\s*["']/.exec(m[2]);
      out.push({
        type: "html",
        how: html[1],
        tag: m[1],
        file: rel,
        line: lineOf(m.index),
        ...(cls
          ? { classLine: lineOf(m.index + 1 + m[1].length + cls.index + cls[0].length) }
          : {}),
        component: comp,
      });
    }
    for (const a of m[2].matchAll(/(?:^|\s)(class|className)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
      const value = a[3] ?? a[4];
      const start = m.index + 1 + m[1].length + a.index + a[0].indexOf(a[2]) + 1;
      spans.push([start, start + value.length]);
      const always = value.split(/\s+/).filter(Boolean);
      out.push({
        type: "occurrence",
        kind: "markup",
        file: rel,
        line: lineOf(start),
        tag: m[1],
        component: comp,
        attr: a[1],
        always,
        optional: [],
        groups: [],
        dynamic: [],
      });
    }
  }
  for (const m of src.matchAll(/\{@html\b/g)) {
    out.push({ type: "html", how: "{@html}", file: rel, line: lineOf(m.index), component: comp });
  }
  return () => ({ component: comp });
}
