// Group inventory.jsonl into what the proposal lists: the theme values and the project's type classes
// with their uses, every combination of classes with its resolved values, uses and sites, and the
// sites the inventory couldn't read.
//
//   node tally.mjs inventory.jsonl [--renders renders.txt] > tally.json
//
// A use is a class site in the markup. Definitions (cva, maps, constants) are listed, not counted; their
// use sites are. A site whose class list names a constant from another file counts as a use of it.
//
// An option's site (one of a cva variant's options, a map's values or a condition's branches) counts
// the component's calls that pick it: by the prop that picks it, by its default when a call leaves the
// prop out, or by its absence. An option no call picks doesn't render: its site is listed with no use.
// Where a call passes a value the scripts can't read, or no call is found, the option is left for the
// agent, who marks it in the renders file, a line each:
//
//   src/Badge.tsx:4 size=sm: renders, src/Home.tsx:16 passes the page's size, always sm
//   src/Badge.tsx:4 size=md: doesn't render, the page's size is always sm
//
// The class site, the option as the draft names it, and `renders` with the calls that pick it, each
// `file:line` one use, or `doesn't render` and why.
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { usesOf } from "./css-lib.mjs";

/** The renders file's marks, by `<file>:<line> <option>`. */
export function readMarks(text) {
  const marks = new Map();
  for (const line of text.split("\n").filter((l) => l.trim())) {
    const m = /^(\S+:\d+) (.+?): (renders|doesn't render)(?:, (.*))?$/.exec(line.trim());
    if (!m) throw new Error(`renders file: can't read "${line}"`);
    const [, site, option, how, why] = m;
    const n = how === "renders" ? Math.max(1, (why ?? "").match(/\S+:\d+/g)?.length ?? 0) : 0;
    marks.set(`${site} ${option}`, { renders: how === "renders", n, ...(why ? { why } : {}) });
  }
  return marks;
}

/** An option's name: `size=lg`, `size=sm tone=primary|quiet` for options that add the same classes. */
const nameOf = (options) =>
  options.map((g) => `${g.prop ?? g.name ?? g.via}=${g.keys.join("|")}`).join(" ");
/** The option a call picks in a group, or undefined where the scripts can't tell. */
const pickOf = (call, g) => {
  if (!g.prop) return undefined;
  const v = call.props[g.prop];
  if (v === null || (v === undefined && call.spread)) return undefined;
  if (v === undefined) return g.default ?? (g.kind === "condition" ? "false" : "(none)");
  if (g.kind === "condition") return /^(false|0|null|undefined|)$/.test(v) ? "false" : "true";
  return v;
};

export function tally(records, marks = new Map()) {
  const meta = records.find((r) => r.type === "meta") ?? {};
  const infos = new Map(records.filter((r) => r.type === "class").map((r) => [r.class, r]));
  // Each component prop's variant keys. Tailwind's scanner reads a key that's also a utility as that
  // class: `overline` in `<Text variant="overline">`, and in the variant's own file, where it's defined
  // and typed. Such a site is the key, not a use of the utility.
  const variantKeys = records.flatMap((r) =>
    r.type === "occurrence" && r.component
      ? r.groups
          .filter((g) => g.prop)
          .map((g) => ({
            component: r.component,
            prop: g.prop,
            file: r.file,
            keys: new Set(g.options.map((o) => o.key)),
          }))
      : [],
  );
  const keyFor = (r) =>
    r.type === "unattributed"
      ? variantKeys.find(
          (k) =>
            r.classes.every((cls) => k.keys.has(cls)) &&
            ((r.tag === k.component && r.attr === k.prop) || r.file === k.file),
        )
      : undefined;
  const utilityKeys = [];
  for (const r of records) {
    const k = keyFor(r);
    if (!k) continue;
    const key = r.classes.join(" ");
    let u = utilityKeys.find(
      (x) => x.component === k.component && x.prop === k.prop && x.key === key,
    );
    if (!u) utilityKeys.push((u = { component: k.component, prop: k.prop, key, sites: [] }));
    if (r.tag === k.component) u.sites.push(`${r.file}:${r.line}`);
  }
  const occurrences = records.filter(
    (r) => r.type === "occurrence" || (r.type === "unattributed" && !keyFor(r)),
  );
  const definitions = occurrences.filter((o) => o.definition);
  const unread = records
    .filter((r) => r.type === "error")
    .map((r) => ({ file: r.file, what: "parse error", note: r.message }));

  const calls = Map.groupBy(
    records.filter((r) => r.type === "call"),
    (c) => c.component,
  );
  const at = (list) => list.map((c) => `${c.file}:${c.line}`);
  // Whether an option renders, and its uses: the calls that pick it, or the agent's mark.
  const rendering = (o, option, options) => {
    const mark = marks.get(`${o.file}:${o.line} ${option}`);
    if (mark) return { option, ...mark };
    const all = (options && calls.get(o.component)) || [];
    const picked = [];
    const maybe = [];
    for (const call of all) {
      const keys = options.map((g) => pickOf(call, g));
      if (options.some((g, i) => keys[i] !== undefined && !g.keys.includes(keys[i]))) continue;
      (keys.includes(undefined) ? maybe : picked).push(call);
    }
    if (all.length && !maybe.length) {
      return picked.length
        ? { option, renders: true, calls: at(picked), n: picked.length }
        : { option, renders: false, n: 0 };
    }
    return { option, ...(options ? { calls: at(picked), maybe: at(maybe) } : {}), n: 1 };
  };
  const groups = new Map();
  const siteOf = (o, extra = {}) => ({
    file: o.file,
    line: o.line,
    ...(o.tag ? { tag: o.tag } : {}),
    ...(o.component ? { component: o.component } : {}),
    ...(o.type === "unattributed" ? { unattributed: o.attr ?? true } : {}),
    ...extra,
  });
  const add = (combo, site, definition) => {
    const key = [...combo.classes].sort().join(" ");
    const g = groups.get(key) ?? {
      key,
      classes: combo.classes,
      resolved: combo.resolved,
      uses: 0,
      sites: [],
      definitions: [],
    };
    if (definition) g.definitions.push(site);
    else {
      g.uses += site.n ?? 1;
      g.sites.push(site);
    }
    groups.set(key, g);
  };
  // Every site, with the combinations it can produce: its own, or a linked constant's.
  const uses = []; // { site, classes } for counting theme and class uses
  for (const o of occurrences) {
    if (o.unlisted) {
      unread.push({
        ...siteOf(o),
        what: o.unlisted.groups.join(" × "),
        note: `${o.unlisted.count} combinations, so each variant's options have rows of their own: read the callers for the combinations they use`,
      });
    }
    // Optional classes that set no type property, such as `dirty && "text-amber-600"`, go with the site.
    const also = (o.optionalType ?? []).filter((cls) => !infos.get(cls)?.setsType);
    for (const c of o.typeCombos) {
      const option = c.options && nameOf(c.options);
      const site = siteOf(o, {
        ...(o.definition ? { name: o.name, ...(option ? { option } : {}) } : {}),
        ...(option && !o.definition ? rendering(o, option, c.options) : {}),
        ...(c.optional ? { optional: true } : also.length ? { also } : {}),
      });
      add(c, site, o.definition);
      if (!o.definition && site.n !== 0) uses.push({ site, classes: c.classes });
    }
    if (o.definition) continue;
    for (const cls of o.optionalType ?? []) uses.push({ site: siteOf(o), classes: [cls] });
    for (const ref of o.dynamic ?? []) {
      // The element's own className prop passed through: its classes are read where it's set.
      if (/^(props\.)?(class|classes|class[nN]ame|\w+ClassName)$/.test(ref)) continue;
      const name = /^([\w$]+)/.exec(ref)?.[1];
      const key = /^[\w$]+(?:\.([\w$-]+)|\[["'`]([^"'`]+)["'`]\])$/.exec(ref);
      const defs = definitions.filter(
        (d) => d.name === name || (d.kind === "map" && d.name.startsWith(`${name}.`)),
      );
      const files = new Set(defs.map((d) => d.file));
      if (!defs.length || files.size > 1 || o.typeCombos.length) {
        unread.push({
          ...siteOf(o),
          what: ref,
          note: !defs.length
            ? "not read"
            : files.size > 1
              ? `defined in ${[...files].join(", ")}`
              : `joins ${name} (${defs[0].file}) to its own classes: resolve the result with resolve.mjs`,
        });
        continue;
      }
      const picked = key ? defs.filter((d) => d.name === `${name}.${key[1] ?? key[2]}`) : defs;
      const options = picked.flatMap((d) => d.typeCombos.map((c) => [d, c]));
      for (const [d, c] of options) {
        const site = siteOf(o, {
          via: `${name} (${defs[0].file})`,
          ...(options.length > 1 ? rendering(o, d.name, undefined) : {}),
        });
        add(c, site, false);
        if (site.n !== 0) uses.push({ site, classes: c.classes });
      }
    }
  }

  // A definition whose classes reach a use site, in its own file or through an import, needs no row
  // of its own: the use site's combination has its classes.
  const used = new Set();
  for (const o of occurrences) {
    if (o.definition) continue;
    for (const name of o.follows ?? []) used.add(`${o.file}\0${name}`);
  }
  for (const g of groups.values()) for (const s of g.sites) if (s.via) used.add(s.via);
  const reached = (d) =>
    used.has(`${d.file}\0${d.name.split(".")[0]}`) ||
    [...used].some((v) => v.startsWith(`${d.name.split(".")[0]} (${d.file})`));
  for (const [key, g] of groups) {
    if (!g.sites.length && g.definitions.every(reached)) groups.delete(key);
  }

  const setsType = (cls) => infos.get(cls)?.setsType;
  const all = [...groups.values()];
  // Classes that set no type property, such as a color, are left over beside the new style.
  for (const g of all) {
    g.typeClasses = g.classes.filter(setsType);
    // A project class that also sets a color or decoration, as `eyebrow` with an @apply'd text-gray-500
    // does: its new style won't, so the value goes beside it.
    g.extras = g.typeClasses.flatMap((cls) =>
      (infos.get(cls)?.extras ?? [])
        .filter((e) => g.resolved?.base?.[e.property]?.css === e.value)
        .map((e) => ({ class: cls, ...e })),
    );
  }
  const combinations = all.filter((g) => g.typeClasses.length);

  // Each use site's variant groups (a cva variant, a map's values, a condition's branches), with each
  // option's type classes and whether they set a size: a text component's variants are among them.
  const variants = [];
  for (const o of occurrences) {
    if (o.definition) continue;
    const all = calls.get(o.component) ?? [];
    for (const g of o.groups ?? []) {
      const options = g.options
        .filter((opt) => opt.key !== "(none)")
        .map((opt) => {
          const classes = opt.classes.filter((cls) => infos.has(cls));
          return {
            key: opt.key,
            classes,
            setsSize: classes.some((cls) => infos.get(cls).sets.includes("font-size")),
            calls: all.filter((call) => pickOf(call, g) === opt.key).length,
          };
        });
      // Whether every call's option is known: none is found, or one passes a value the scripts can't read.
      const read = all.length > 0 && all.every((call) => pickOf(call, g) !== undefined);
      variants.push({ ...siteOf(o), via: g.via, options, read });
    }
  }
  const treatments = all.filter((g) => !g.classes.some(setsType));
  const sizeOf = (g) => g.resolved?.base?.["font-size"]?.px ?? 0;
  combinations.sort(
    (a, b) => sizeOf(a) - sizeOf(b) || b.uses - a.uses || a.key.localeCompare(b.key),
  );

  // Uses of each theme value and project class, by site.
  const siteKey = (s) => `${s.file}:${s.line}`;
  // An option a call picks adds its calls; the site's other uses count once.
  const usedBy = (test) => {
    const seen = new Map();
    for (const u of uses) {
      if (!u.classes.some(test)) continue;
      seen.set(`${siteKey(u.site)}\0${u.site.renders ? u.site.option : ""}`, u.site);
    }
    const sites = [...new Map([...seen.values()].map((s) => [siteKey(s), s])).values()];
    return { uses: usesOf([...seen.values()]), sites };
  };
  const theme = records
    .filter((r) => r.type === "theme")
    .map(({ type: _type, ...t }) => {
      return { ...t, ...usedBy((cls) => infos.get(cls)?.theme.includes(t.name)) };
    })
    .filter((t) => t.source === "project" || t.uses > 0);
  const classes = [...infos.values()]
    .filter((i) => !i.core && i.setsType && i.class === i.base)
    .map((i) => {
      const { uses, sites } = usedBy((cls) => infos.get(cls)?.base === i.class);
      return {
        class: i.class,
        definition: i.definition,
        sets: i.sets,
        ...(i.resolved ? { resolved: i.resolved } : {}),
        uses,
        sites,
      };
    })
    .sort((a, b) => b.uses - a.uses || a.class.localeCompare(b.class));

  return {
    meta: {
      tailwind: meta.tailwind,
      entry: meta.entry,
      ...(meta.config ? { config: meta.config } : {}),
      files: meta.files,
    },
    // The properties each class sets, and the classes that style the elements inside them.
    sets: Object.fromEntries([...infos.values()].map((i) => [i.class, i.sets])),
    containers: [...infos.values()].filter((i) => i.container).map((i) => i.class),
    // Inline tags in the markup, and the project's own CSS rules for them.
    inline: records.filter((r) => r.type === "inline").map(({ type: _type, ...r }) => r),
    tagRules: records.filter((r) => r.type === "tagrule").map(({ type: _type, ...r }) => r),
    // Rich text: each container combination's insides, and the elements that render HTML or Markdown.
    rich: records.filter((r) => r.type === "rich").map(({ type: _type, ...r }) => r),
    html: records.filter((r) => r.type === "html").map(({ type: _type, ...r }) => r),
    breakpoints: records
      .filter((r) => r.type === "breakpoint")
      .map(({ name, value, rem }) => ({ name, value, rem })),
    theme,
    classes,
    combinations,
    treatments,
    variants,
    utilityKeys,
    unread,
  };
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const r = args.indexOf("--renders");
  const marks = r >= 0 ? readMarks(readFileSync(args.splice(r, 2)[1], "utf8")) : undefined;
  if (!args[0]) throw new Error("usage: node tally.mjs inventory.jsonl [--renders renders.txt]");
  const records = readFileSync(args[0], "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  console.log(JSON.stringify(tally(records, marks), null, 1));
}
