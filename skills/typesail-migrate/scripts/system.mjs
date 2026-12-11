// A project's own type system, from a tally: its scale (the theme's sizes under names Tailwind's theme
// doesn't have, such as `--text-heading-1`, or `fontSize.heading-1` in a v3 config, or every size when
// the theme resets Tailwind's with `--text-*: initial`), its type classes (the project's own classes
// that set a size, through `@utility`, `@apply`, CSS or a plugin) and its text components (a component's variant whose every option sets a size of its text, sizesText() below),
// with how much of the markup's type goes through them.
//
//   node system.mjs tally.json     lists them, so the agent can decide whether the project has a system
//
// `draft.mjs --system scale,Text` keeps the parts named: defineSystem() makes each of their styles a
// defined style, with a role and step that keep its name where typesail's naming rules allow.
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { code, describe, variantsOf } from "./css-lib.mjs";

/** typesail's weight names: a role can't end in one. */
const WEIGHTS = [
  "thin",
  "xlight",
  "light",
  "regular",
  "medium",
  "semibold",
  "bold",
  "xbold",
  "black",
];
/** The prefix words of mod and rich preset classes, by default: a role can't be one. */
const PREFIXES = { mod: "mod", rich: "rich" };
/** Words that name a size within a role, as in `body-lg` or Material's `label-medium`. */
const SIZE_WORD = /^(xxs|xs|sm|md|base|lg|xl|xxl|\dxl|small|medium|large)$/;
/** Elements whose size variant sizes a control, not text. */
const CONTROLS = /^(button|input|select|textarea|option|summary)$/;
/** Component names that say their job is text, for a variant keyed by sizes alone (`<Text size="sm">`). */
const TEXT_NAME = /text|typography|heading|title|label|caption|copy|prose/i;
/**
 * Whether a variant sizes text: its element isn't a control, it's more than a condition's two branches,
 * and its keys name kinds of text (`body`, `caption`) or levels (`1`, `2`), not sizes (`sm`, `lg`), unless
 * the component's name says it's text. A Button's or a Badge's `size` sizes a widget.
 */
const sizesText = (v) =>
  !CONTROLS.test(v.tag ?? "") &&
  !v.options.every((o) => /^(true|false)$/.test(o.key)) &&
  (TEXT_NAME.test(v.component) || !v.options.every((o) => SIZE_WORD.test(o.key)));
const bare = (cls) => {
  const v = variantsOf(cls);
  return (v ? cls.slice(v.length + 1) : cls).replace(/!$/, "");
};
const sizeOf = (resolved) => resolved?.base?.["font-size"]?.px;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The scale and the text components a tally shows, and the uses that go through them. */
export function findSystem(tally) {
  const scale = tally.theme
    .filter((v) => v.utility && sizeOf(v.resolved) !== undefined)
    .map((v) => ({
      utility: v.utility,
      name: v.utility.slice("text-".length),
      token: v.name,
      file: v.file,
      line: v.line,
      resolved: v.resolved,
      uses: v.uses,
      ...(v.reset ? { reset: true } : {}),
    }));
  const onScale = new Map(scale.map((s) => [s.utility, s]));
  // A container class, such as `prose`, styles rich text: a preset takes it, not a style.
  const containers = new Set(tally.containers ?? []);
  const classes = (tally.classes ?? [])
    .filter((c) => sizeOf(c.resolved) !== undefined && !containers.has(c.class))
    .map((c) => ({
      utility: c.class,
      name: c.class,
      how: c.definition?.kind,
      file: c.definition?.file,
      line: c.definition?.line,
      resolved: c.resolved,
      uses: c.uses,
    }));
  const own = new Set(classes.map((c) => c.utility));
  const components = (tally.variants ?? [])
    .filter(
      (v) =>
        v.component && v.options.length > 1 && v.options.every((o) => o.setsSize) && sizesText(v),
    )
    .map((v) => ({
      ...v,
      options: v.options.map((o) => ({ ...o, scale: o.classes.find((c) => onScale.has(c)) })),
    }));
  const atComponent = (s) =>
    s.option && components.some((c) => c.file === s.file && c.line === s.line);
  const sized = tally.combinations.filter((c) =>
    Object.values(c.resolved ?? {}).some((v) => v["font-size"]),
  );
  const through = (c) =>
    c.classes.some((cls) => onScale.has(bare(cls)) || own.has(bare(cls))) ||
    c.sites.some(atComponent);
  return {
    scale,
    classes,
    components,
    uses: {
      sized: sized.reduce((n, c) => n + c.uses, 0),
      through: sized.filter(through).reduce((n, c) => n + c.uses, 0),
      outside: sized.filter((c) => !through(c)).sort((a, b) => b.uses - a.uses),
    },
  };
}

const kebab = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * A role and step for each named style ({ name, px }), keeping the name where typesail's naming rules
 * allow: `heading-1` is role `heading`, step 1. Otherwise the closest legal name, and the reason:
 * a size word (`body-lg`) or a missing step becomes a step in hundreds, smallest first; a trailing weight
 * leaves the role (`body-bold` is a weight of `body`'s step at its size); a role is kebab-case, starts
 * with a letter, and isn't the mod or rich prefix word.
 */
export function nameStyles(styles) {
  const parsed = styles.map((s) => {
    const reasons = [];
    const name = kebab(s.name);
    if (name !== s.name) reasons.push("a role name is lowercase kebab-case");
    let role = name;
    let step;
    let word;
    let weight;
    const numbered = /^(.+)-(\d+)$/.exec(name);
    const last = name.split("-").at(-1);
    if (numbered && Number(numbered[2]) > 0) {
      role = numbered[1];
      step = Number(numbered[2]);
    } else if (numbered) {
      role = numbered[1];
      reasons.push("a step is a number above 0");
    } else if (name.includes("-") && SIZE_WORD.test(last)) {
      role = name.slice(0, -last.length - 1);
      word = last;
    } else if (name.includes("-") && WEIGHTS.includes(last)) {
      role = name.slice(0, -last.length - 1);
      weight = last;
    }
    if (/^\d/.test(role)) {
      role = `text-${role}`;
      reasons.push("a role name starts with a letter");
    }
    for (const [key, word] of Object.entries(PREFIXES)) {
      if (role !== word) continue;
      reasons.push(`${code(word)} is the ${key} classes' prefix word`);
      role = `${role}-text`;
    }
    return { ...s, role, step, word, weight, reasons };
  });
  for (const group of Map.groupBy(parsed, (p) => p.role).values()) {
    // A weight's name at the size of another of the role's styles is that step's weight class.
    for (const p of group) {
      if (p.weight) p.sibling = group.find((o) => !o.weight && o !== p && o.px === p.px);
    }
    const taken = new Set(group.filter((p) => p.step).map((p) => p.step));
    let next = 100;
    for (const p of group.filter((p) => !p.step && !p.sibling).sort((a, b) => a.px - b.px)) {
      while (taken.has(next)) next += 100;
      p.step = next;
      taken.add(next);
      const role = code(p.role);
      if (p.word && WEIGHTS.includes(p.word))
        p.reasons.push(
          `a role can't end in a weight, and a step is a number: ${code(p.word)} becomes ${next}, in size order`,
        );
      else if (p.word)
        p.reasons.push(
          `a step is a number: ${code(p.word)} becomes ${next}, in size order within ${role}`,
        );
      else if (p.weight)
        p.reasons.push(
          `a role can't end in a weight: ${code(p.weight)} becomes the default face of ${code(`${p.role}-${next}`)}`,
        );
      else p.reasons.push(`a style needs a step number: ${next}`);
    }
    for (const p of group.filter((p) => p.sibling)) {
      p.step = p.sibling.step;
      p.reasons.push(
        `a role can't end in a weight: ${code(p.weight)} becomes a weight of ${code(`${p.role}-${p.step}`)}`,
      );
    }
  }
  return parsed.map((p) => ({
    role: p.role,
    step: p.step,
    ...(p.sibling ? { weight: p.weight } : {}),
    style: `${p.role}-${p.step}${p.sibling ? `-${p.weight}` : ""}`,
    reason: p.reasons.join("; "),
  }));
}

/**
 * The defined styles of the parts kept (`scale` and component names): each scale size, with the
 * component options on it, and each component option on no scale size. Each has its values, its uses,
 * and a role and step. `values` lists every defined size, leading and tracking, for the merges.
 */
export function defineSystem(tally, picks) {
  const found = findSystem(tally);
  const kinds = { scale: "scale", classes: "type classes" };
  for (const p of picks) {
    if (kinds[p] ? !found[p].length : !found.components.some((c) => c.component === p))
      throw new Error(`--system ${p}: system.mjs finds no ${kinds[p] ?? `text component ${p}`}`);
  }
  const styles = [];
  if (picks.includes("scale")) {
    for (const s of found.scale) styles.push({ ...s, kind: "scale", options: [] });
  }
  if (picks.includes("classes")) {
    for (const s of found.classes) styles.push({ ...s, kind: "class", options: [] });
  }
  for (const c of found.components.filter(
    (c) => picks.includes(c.component) && !kinds[c.component],
  )) {
    for (const o of c.options) {
      const option = { component: c.component, key: o.key, file: c.file, line: c.line };
      const combo = tally.combinations.find(
        (x) =>
          x.sites.some((s) => s.file === c.file && s.line === c.line) &&
          o.classes.every((cls) => x.classes.includes(cls)),
      );
      const scaled = o.scale && styles.find((s) => s.kind === "scale" && s.utility === o.scale);
      if (scaled) {
        scaled.options.push({ ...option, resolved: combo?.resolved });
        continue;
      }
      const site = combo?.sites.find((s) => s.file === c.file && s.line === c.line);
      styles.push({
        kind: "component",
        name: SIZE_WORD.test(o.key) ? `${kebab(c.component)}-${o.key}` : o.key,
        resolved: combo?.resolved,
        uses: site?.n ?? 0,
        options: [option],
      });
    }
  }
  const names = nameStyles(styles.map((s) => ({ name: s.name, px: sizeOf(s.resolved) ?? 0 })));
  const defined = styles.map((s, i) => ({ ...s, ...names[i] }));
  const values = defined.flatMap((s) =>
    [s.resolved, ...s.options.map((o) => o.resolved)]
      .map((r) => r?.base)
      .filter((b) => b?.["font-size"]?.px !== undefined)
      .map((b) => ({
        size: b["font-size"].px,
        leading: b["line-height"]?.ratio,
        tracking: b["letter-spacing"]?.em ?? 0,
      })),
  );
  const sites = found.components
    .filter((c) => picks.includes(c.component))
    .map((c) => `${c.file}:${c.line}`);
  const utilities = new Set(defined.filter((s) => s.kind !== "component").map((s) => s.utility));
  return { picks, styles: defined, values, utilities, sites };
}

/** Whether a combination goes through the kept system: a scale size's utility, or a kept component's option. */
export function inSystem(system, c) {
  return (
    c.classes.some((cls) => system.utilities.has(bare(cls))) ||
    c.sites.some((s) => s.option && system.sites.includes(`${s.file}:${s.line}`))
  );
}

/** The report system.mjs prints. */
export function report(tally) {
  const { scale, classes, components, uses } = findSystem(tally);
  const out = [];
  if (scale.length) {
    out.push(
      scale.some((s) => s.reset)
        ? "Scale: the theme's sizes, which replace Tailwind's (`--text-*: initial`)."
        : "Scale: the theme's sizes under names of the project's own.",
      "",
    );
    for (const s of scale)
      out.push(
        `- ${code(s.utility)}: ${describe(s.resolved)}, defined at ${s.file}:${s.line}, ${plural(s.uses, "use")}`,
      );
  } else out.push("Scale: none. The theme names no sizes of its own.");
  out.push("");
  if (classes.length) {
    out.push("Type classes: the project's own classes that set a size.", "");
    for (const c of classes)
      out.push(
        `- ${code(c.utility)} (${c.how}${c.file ? `, ${c.file}:${c.line}` : ""}): ${describe(c.resolved)}, ${plural(c.uses, "use")}`,
      );
  } else out.push("Type classes: none.");
  out.push("");
  if (components.length) {
    out.push(
      "Text components: each component variant whose options all set the size of its text.",
      "",
    );
    for (const c of components) {
      // Each option's calls, and where the scripts couldn't read them all, that the draft's Sites has them.
      const calls = (o) =>
        c.read
          ? plural(o.calls, "call")
          : `${plural(o.calls, "call")} read, more in the draft's Sites`;
      const options = c.options
        .map((o) => `${code(o.key)} → ${o.scale ? code(o.scale) : "its own style"} (${calls(o)})`)
        .join(", ");
      out.push(
        `- ${c.component} (${c.file}:${c.line}, ${code(c.via)}): ${plural(c.options.length, "option")}: ${options}.`,
      );
    }
  } else out.push("Text components: none.");
  out.push(
    "",
    `Uses with a size: ${uses.sized}, ${uses.through} through the scale, a type class or a text component, ${uses.sized - uses.through} not:`,
    "",
    ...uses.outside.map((c) => `- ${code(c.classes.join(" "))} (${c.uses})`),
  );
  return `${out.join("\n")}\n`;
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  if (!process.argv[2]) throw new Error("usage: node system.mjs tally.json");
  process.stdout.write(report(JSON.parse(readFileSync(process.argv[2], "utf8"))));
}
