/**
 * Finds class strings in source: matching JSX attributes and object keys, helper calls,
 * and constants, and every fixed string an expression inside them can produce.
 */
import type { Context } from "@oxlint/plugins";
import type { State } from "./state";

/** The ESTree fields this module reads. Oxlint and ESLint both produce them. */
export interface N {
  type: string;
  range: [number, number];
  parent?: N | null;
  [key: string]: unknown;
}

/** One class in the source, with its absolute offsets. */
export interface ClassToken {
  text: string;
  start: number;
  end: number;
  /** False when escapes in the string make offsets unreliable; then it can't be fixed. */
  exact: boolean;
}

export interface Classes {
  tokens: ClassToken[];
  /** False when part of the expression isn't fixed text, so a class may be missing. */
  complete: boolean;
}

const child = (n: N, key: string) => n[key] as N | null | undefined;
const children = (n: N, key: string) => (n[key] ?? []) as (N | null)[];

/** A property or attribute key's name, when it's written out. */
export function keyName(key: N | null | undefined): string | undefined {
  if (!key) return undefined;
  if (key.type === "Identifier" || key.type === "JSXIdentifier") return key["name"] as string;
  if (key.type === "Literal" && typeof key["value"] === "string") return key["value"];
  return undefined;
}

/** The name a call goes to: `cn(…)` and `utils.cn(…)` are both `cn`. */
export function calleeName(callee: N): string | undefined {
  if (callee.type === "Identifier") return callee["name"] as string;
  if (callee.type === "MemberExpression" && !callee["computed"]) {
    return keyName(child(callee, "property"));
  }
  return undefined;
}

/** The initializer of the `const` an identifier refers to in this file. */
function constInit(context: Context, id: N): N | undefined {
  const name = id["name"] as string;
  for (let scope: unknown = context.sourceCode.getScope(id as never); scope;) {
    const s = scope as { set: Map<string, { defs: { node: N }[] }>; upper: unknown };
    const v = s.set.get(name);
    if (v) {
      const decl = v.defs[0]?.node;
      if (decl?.type !== "VariableDeclarator") return undefined;
      if (decl.parent?.["kind"] !== "const" || child(decl, "id")?.type !== "Identifier") {
        return undefined;
      }
      return child(decl, "init") ?? undefined;
    }
    scope = s.upper;
  }
  return undefined;
}

/** Reads classes out of expressions, for one rule on one file. */
export class ClassReader {
  /** String nodes already reported, so a constant used twice reports once. */
  private seen = new Set<N>();
  private following = new Set<N>();

  constructor(
    private context: Context,
    private state: State,
  ) {}

  /** Every class an expression can produce. With `once`, skips strings read before. */
  read(expr: N | null | undefined, once = false): Classes {
    const out: Classes = { tokens: [], complete: true };
    if (expr) this.walk(expr, out, once);
    return out;
  }

  private addText(
    node: N,
    text: string,
    at: number,
    exact: boolean,
    out: Classes,
    glued: [boolean, boolean],
  ) {
    const tokens = [...text.matchAll(/\S+/g)];
    tokens.forEach((m, i) => {
      // A class touching `${…}` is only part of a class.
      if (
        (i === 0 && glued[0] && m.index === 0) ||
        (i === tokens.length - 1 && glued[1] && m.index + m[0].length === text.length)
      ) {
        out.complete = false;
        return;
      }
      out.tokens.push(
        exact
          ? { text: m[0], start: at + m.index, end: at + m.index + m[0].length, exact }
          : { text: m[0], start: node.range[0], end: node.range[1], exact },
      );
    });
  }

  private walk(node: N, out: Classes, once: boolean): void {
    const src = this.context.sourceCode.text;
    switch (node.type) {
      case "Literal": {
        const value = node["value"];
        if (typeof value !== "string") return;
        if (once) {
          if (this.seen.has(node)) return;
          this.seen.add(node);
        }
        const inner = src.slice(node.range[0] + 1, node.range[1] - 1);
        this.addText(node, value, node.range[0] + 1, inner === value, out, [false, false]);
        return;
      }
      case "TemplateLiteral": {
        const quasis = children(node, "quasis") as N[];
        if (children(node, "expressions").length) out.complete = false;
        quasis.forEach((q, i) => {
          if (once) {
            if (this.seen.has(q)) return;
            this.seen.add(q);
          }
          const { raw, cooked } = q["value"] as { raw: string; cooked: string | null };
          if (cooked == null) return;
          const at = src.indexOf(raw, q.range[0]);
          this.addText(q, cooked, at, at >= 0 && raw === cooked, out, [
            i > 0,
            i < quasis.length - 1,
          ]);
        });
        return;
      }
      case "ConditionalExpression":
        this.walk(child(node, "consequent")!, out, once);
        this.walk(child(node, "alternate")!, out, once);
        return;
      case "LogicalExpression":
        // `on && "x"` is "x" or a falsy value class helpers drop, so `on` is a condition.
        if (node["operator"] !== "&&") this.walk(child(node, "left")!, out, once);
        this.walk(child(node, "right")!, out, once);
        return;
      case "ArrayExpression":
        for (const el of children(node, "elements")) if (el) this.walk(el, out, once);
        return;
      case "SpreadElement":
        this.walk(child(node, "argument")!, out, once);
        return;
      case "ObjectExpression":
        this.walkObject(node, out, once);
        return;
      case "Identifier": {
        if (node["name"] === "undefined") return;
        const init = constInit(this.context, node);
        if (!init || this.following.has(init)) {
          out.complete = false;
          return;
        }
        this.following.add(init);
        this.walk(init, out, once);
        this.following.delete(init);
        return;
      }
      case "MemberExpression": {
        // `CLASSES[name]`: the whole constant is checked, but which value is used isn't known.
        const obj = child(node, "object");
        if (obj?.type === "Identifier") this.walk(obj, out, once);
        out.complete = false;
        return;
      }
      case "CallExpression": {
        const name = calleeName(child(node, "callee")!);
        if (!name || !this.state.callees(name)) {
          out.complete = false;
          return;
        }
        for (const arg of children(node, "arguments")) if (arg) this.walk(arg, out, once);
        return;
      }
      case "JSXExpressionContainer":
      case "TSAsExpression":
      case "TSSatisfiesExpression":
      case "TSNonNullExpression":
      case "TSTypeAssertion":
      case "ParenthesizedExpression":
      case "ChainExpression":
        this.walk(child(node, "expression")!, out, once);
        return;
      case "JSXEmptyExpression":
        return;
      default:
        out.complete = false;
    }
  }

  /**
   * clsx objects map classes to conditions; cva and tv objects map variant names to
   * classes. A key is a class when its value is a condition; otherwise the value is read.
   */
  private walkObject(node: N, out: Classes, once: boolean) {
    for (const prop of children(node, "properties") as N[]) {
      if (prop.type === "SpreadElement") {
        this.walk(child(prop, "argument")!, out, once);
        continue;
      }
      if (prop.type !== "Property") continue;
      const value = child(prop, "value")!;
      const name = prop["computed"] ? undefined : keyName(child(prop, "key"));
      if (name === "defaultVariants") continue;
      if (name === "compoundVariants" && value.type === "ArrayExpression") {
        for (const item of children(value, "elements")) {
          if (item?.type !== "ObjectExpression") continue;
          for (const p of children(item, "properties") as N[]) {
            if (p.type === "Property" && this.state.attributes(keyName(child(p, "key")) ?? "")) {
              this.walk(child(p, "value")!, out, once);
            }
          }
        }
        continue;
      }
      const holdsClasses =
        /^(Literal|TemplateLiteral|ArrayExpression|ObjectExpression)$/.test(value.type) &&
        !(value.type === "Literal" && typeof value["value"] !== "string");
      if (holdsClasses) {
        this.walk(value, out, once);
      } else if (name !== undefined) {
        const key = child(prop, "key")!;
        if (key.type === "Literal") this.walk(key, out, once);
        else
          this.addText(key, name, key.range[0], sourceOf(this.context, key) === name, out, [
            false,
            false,
          ]);
      } else {
        out.complete = false;
      }
    }
  }
}

const sourceOf = (context: Context, n: N) => context.sourceCode.text.slice(n.range[0], n.range[1]);

/**
 * A visitor that hands every class in matching attributes, object keys, helper calls and
 * named constants to `onToken`, each string once per file.
 */
export function classVisitor(
  context: Context,
  getState: () => State,
  onToken: (token: ClassToken) => void,
) {
  let reader: ClassReader | undefined;
  const read = (expr: N | null | undefined) => {
    for (const t of reader!.read(expr, true).tokens) onToken(t);
  };
  return {
    start() {
      reader = new ClassReader(context, getState());
    },
    visitor: {
      JSXAttribute(n: unknown) {
        const node = n as N;
        const name = keyName(child(node, "name"));
        if (name && getState().attributes(name)) read(child(node, "value"));
      },
      Property(n: unknown) {
        const node = n as N;
        if (node["computed"] || node.parent?.type !== "ObjectExpression") return;
        const name = keyName(child(node, "key"));
        if (name && getState().attributes(name)) read(child(node, "value"));
      },
      CallExpression(n: unknown) {
        const node = n as N;
        const name = calleeName(child(node, "callee")!);
        if (name && getState().callees(name)) {
          for (const arg of children(node, "arguments")) read(arg);
        }
      },
      VariableDeclarator(n: unknown) {
        const node = n as N;
        const id = child(node, "id");
        if (node.parent?.["kind"] !== "const" || id?.type !== "Identifier") return;
        if (getState().variables(id["name"] as string)) read(child(node, "init"));
      },
    },
  };
}
