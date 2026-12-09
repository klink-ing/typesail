/** Shared bits for reporting a class. */
import type { Context } from "@oxlint/plugins";
import type { ClassToken } from "./classes";

/** The source location of one class. */
export const locOf = (context: Context, t: ClassToken) => ({
  start: context.sourceCode.getLocFromIndex(t.start),
  end: context.sourceCode.getLocFromIndex(t.end),
});

/** `a`, `a or b`, `a, b or c`. */
export function either(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
}

export const code = (s: string) => `\`${s}\``;
