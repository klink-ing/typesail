import type { CreateOnceRule } from "@oxlint/plugins";
import { ClassReader, keyName, type Classes, type N } from "../classes";
import { parseClass } from "../classify";
import { code, either } from "../report";
import { stateFor, type State } from "../state";

export const headingNeedsStyle: CreateOnceRule = {
  meta: {
    type: "suggestion",
    docs: { description: "Require a typesail style class on raw `h1`–`h6` elements." },
    schema: [],
  },
  createOnce(context) {
    let state: State;
    let reader: ClassReader;

    /** The classes in an element's class attributes. */
    const classesOf = (opening: N): Classes => {
      const out: Classes = { tokens: [], complete: true };
      for (const attr of opening["attributes"] as N[]) {
        if (attr.type !== "JSXAttribute") continue;
        const name = keyName(attr["name"] as N);
        if (!name || !state.attributes(name)) continue;
        const got = reader.read(attr["value"] as N | null);
        out.tokens.push(...got.tokens);
        out.complete &&= got.complete;
      }
      return out;
    };

    /** Whether a rich preset on an enclosing element styles this heading. */
    const insideRich = (opening: N): boolean => {
      for (let el = opening.parent?.parent; el; el = el.parent) {
        if (el.type !== "JSXElement") continue;
        const bases = classesOf(el["openingElement"] as N).tokens.map(
          (t) => parseClass(t.text).base,
        );
        if (bases.some((b) => state.boundaries.has(b))) return false;
        if (bases.some((b) => state.rich.has(b))) return true;
      }
      return false;
    };

    return {
      before() {
        state = stateFor(context.settings, context.cwd);
        reader = new ClassReader(context, state);
      },
      JSXOpeningElement(n: unknown) {
        const node = n as N;
        const name = node["name"] as N;
        const tag = name.type === "JSXIdentifier" ? (name["name"] as string) : "";
        if (!/^h[1-6]$/.test(tag)) return;
        if ((node["attributes"] as N[]).some((a) => a.type === "JSXSpreadAttribute")) return;
        const classes = classesOf(node);
        if (!classes.complete) return;
        const styled = classes.tokens.some((t) => {
          const p = parseClass(t.text);
          return !p.variants && state.styles.has(p.base);
        });
        // A boundary on the heading itself keeps an enclosing preset off it.
        const boundary = classes.tokens.some((t) => state.boundaries.has(parseClass(t.text).base));
        if (styled || (!boundary && insideRich(node))) return;
        // The project's own answer, where it has one: the styles its presets give this level.
        const styles = state.headings[tag] ?? [];
        const give = styles.length
          ? `a style class such as ${either(styles.map(code))}, which the rich presets give <${tag}>`
          : `a \`${state.prefix}-*\` style class`;
        context.report({
          node: name as never,
          message: `<${tag}> has no typesail style. Give it ${give}; one behind a variant like \`md:\` leaves it unstyled below that.`,
        });
      },
    };
  },
};
