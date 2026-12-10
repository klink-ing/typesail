// Group inventory.jsonl into what the proposal lists: the theme values and the project's type classes
// with their uses, every combination of classes with its resolved values, uses and sites, and the
// sites the inventory couldn't read.
//
//   node tally.mjs inventory.jsonl > tally.json
//
// A use is a class site in the markup. Definitions (cva, maps, constants) are listed, not counted; their
// use sites are. A site whose class list names a constant from another file counts as a use of it.
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function tally(records) {
  const meta = records.find((r) => r.type === "meta") ?? {};
  const infos = new Map(records.filter((r) => r.type === "class").map((r) => [r.class, r]));
  const occurrences = records.filter((r) => r.type === "occurrence" || r.type === "unattributed");
  const definitions = occurrences.filter((o) => o.definition);
  const unread = records
    .filter((r) => r.type === "error")
    .map((r) => ({ file: r.file, what: "parse error", note: r.message }));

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
      g.uses++;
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
      const site = siteOf(o, {
        ...(o.definition ? { name: o.name } : {}),
        ...(c.options ? { option: true } : {}),
        ...(c.optional ? { optional: true } : also.length ? { also } : {}),
      });
      add(c, site, o.definition);
      if (!o.definition) uses.push({ site, classes: c.classes });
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
      const options = picked.flatMap((d) => d.typeCombos);
      for (const c of options) {
        const site = siteOf(o, {
          via: `${name} (${defs[0].file})`,
          ...(options.length > 1 ? { option: true } : {}),
        });
        add(c, site, false);
        uses.push({ site, classes: c.classes });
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
    if (g.uses === 0 && g.definitions.every(reached)) groups.delete(key);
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
    for (const g of o.groups ?? []) {
      const options = g.options
        .filter((opt) => opt.key !== "(none)")
        .map((opt) => {
          const classes = opt.classes.filter((cls) => infos.has(cls));
          return {
            key: opt.key,
            classes,
            setsSize: classes.some((cls) => infos.get(cls).sets.includes("font-size")),
          };
        });
      variants.push({ ...siteOf(o), via: g.via, options });
    }
  }
  const treatments = all.filter((g) => !g.classes.some(setsType));
  const sizeOf = (g) => g.resolved?.base?.["font-size"]?.px ?? 0;
  combinations.sort(
    (a, b) => sizeOf(a) - sizeOf(b) || b.uses - a.uses || a.key.localeCompare(b.key),
  );

  // Uses of each theme value and project class, by site.
  const siteKey = (s) => `${s.file}:${s.line}`;
  const usedBy = (test) => {
    const seen = new Map();
    for (const u of uses) if (u.classes.some(test)) seen.set(siteKey(u.site), u.site);
    return [...seen.values()];
  };
  const theme = records
    .filter((r) => r.type === "theme")
    .map(({ type: _type, ...t }) => {
      const sites = usedBy((cls) => infos.get(cls)?.theme.includes(t.name));
      return { ...t, uses: sites.length, sites };
    })
    .filter((t) => t.source === "project" || t.uses > 0);
  const classes = [...infos.values()]
    .filter((i) => !i.core && i.setsType && i.class === i.base)
    .map((i) => {
      const sites = usedBy((cls) => infos.get(cls)?.base === i.class);
      return { class: i.class, definition: i.definition, sets: i.sets, uses: sites.length, sites };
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
    unread,
  };
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const records = readFileSync(process.argv[2], "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  console.log(JSON.stringify(tally(records), null, 1));
}
