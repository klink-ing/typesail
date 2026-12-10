import type { CreateOnceRule } from "@oxlint/plugins";
import { classVisitor } from "../classes";
import { classify, GROUPS, parseClass } from "../classify";
import { code, either, locOf } from "../report";
import { stateFor, type State } from "../state";

/**
 * Whether a tag or class is worth suggesting in place of a utility from `group`: it sets
 * nothing outside the group. Font families count as part of weight, since a config can
 * give each weight its own family.
 */
function only(state: State, label: string, group: string): boolean {
  return [...(state.setterProps.get(label) ?? [])].every(
    (p) => GROUPS[p] === group || (group === "weight" && GROUPS[p] === "family"),
  );
}

/** What to use instead of a utility that sets `prop`. */
function instead(state: State, prop: string, group: string): string {
  const all = state.setters.get(prop) ?? [];
  // Styles can't set font-style, text-transform or decoration, so every setter is a way.
  // For the rest a style is the way, and only a setter that does just this one job helps.
  const styleless = group === "style" || group === "transform" || group === "decoration";
  const setters = (styleless ? all : all.filter((l) => only(state, l, group))).map(code);
  const style = `a \`${state.prefix}-*\` style such as \`${state.exampleStyle}\``;
  switch (group) {
    case "weight":
      return either([
        ...(state.exampleWeight ? [`a weight class like \`${state.exampleWeight}\``] : [style]),
        ...setters,
      ]);
    case "style":
    case "transform":
    case "decoration":
      return setters.length ? either(setters) : "a mod for it in the typesail config";
    default:
      return either([style, ...setters]);
  }
}

export const noRawTypeUtilities: CreateOnceRule = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow Tailwind utilities that set the type properties typesail styles, elements and mods own.",
    },
    schema: [
      {
        type: "object",
        properties: { allow: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
  },
  createOnce(context) {
    let state: State;
    let allow = new Set<string>();
    const classes = classVisitor(
      context,
      () => state,
      (t) => {
        const p = parseClass(t.text);
        const prop = classify(p.base, state.table, state.leading)?.[0];
        if (!prop) return;
        const group = GROUPS[prop]!;
        if (group === "decoration" && !state.ownsDecoration) return;
        if (allow.has(group) || allow.has(p.base)) return;
        const removed =
          state.removed.has(p.base) || state.removed.has(p.base.replace(/\/[^/\])]+$/, ""));
        context.report({
          loc: locOf(context, t),
          message:
            `\`${p.base}\` sets ${prop}, which typesail owns. Use ${instead(state, prop, group)} instead.` +
            (removed ? " tailwind.reset removed it, so it does nothing here." : ""),
        });
      },
    );
    return {
      before() {
        state = stateFor(context.settings, context.cwd);
        const opts = context.options[0] as { allow?: string[] } | undefined;
        allow = new Set(opts?.allow ?? []);
        classes.start();
      },
      ...classes.visitor,
    };
  },
};
