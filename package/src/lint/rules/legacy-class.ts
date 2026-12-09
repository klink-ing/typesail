import type { CreateOnceRule } from "@oxlint/plugins";
import { classVisitor } from "../classes";
import { parseClass, withBase } from "../classify";
import { locOf } from "../report";
import { stateFor, type State } from "../state";

export const legacyClass: CreateOnceRule = {
  meta: {
    type: "suggestion",
    docs: { description: "Flag classes listed in the typesail config's `legacy` map." },
    fixable: "code",
    schema: [],
  },
  createOnce(context) {
    let state: State;
    const classes = classVisitor(
      context,
      () => state,
      (t) => {
        const p = parseClass(t.text);
        const entry = state.manifest.legacy[p.base];
        if (entry === undefined) return;
        if (typeof entry !== "string") {
          context.report({
            loc: locOf(context, t),
            message: `\`${p.base}\` is a legacy class: ${entry.message}`,
          });
          return;
        }
        // Each replacement class keeps the variants and important marker it replaces.
        const fixed = entry
          .split(/\s+/)
          .filter(Boolean)
          .map((c) => withBase(p, c))
          .join(" ");
        context.report({
          loc: locOf(context, t),
          message: `\`${p.base}\` is a legacy class. Use \`${entry}\`.`,
          ...(t.exact && { fix: (fixer) => fixer.replaceTextRange([t.start, t.end], fixed) }),
        });
      },
    );
    return {
      before() {
        state = stateFor(context.settings, context.cwd);
        classes.start();
      },
      ...classes.visitor,
    };
  },
};
