import { extendTailwindMerge } from "tailwind-merge";
import { expect, test } from "vitest";
import example from "../../example/typography.config";
import { mergeConfig } from "./generate";

const twMerge = extendTailwindMerge<string>(mergeConfig(example));

test.each([
  [
    "a style replaces raw font utilities before it",
    "text-sm font-bold italic leading-6 tracking-wide uppercase type-body-300",
    "type-body-300",
  ],
  ["styles replace each other", "type-body-300 type-title-200", "type-title-200"],
  ["weight variants are styles too", "type-title-300 type-title-300-bold", "type-title-300-bold"],
  [
    "modifiers sit beside a style",
    "type-body-300 type-mod-strong",
    "type-body-300 type-mod-strong",
  ],
  [
    "a later style keeps the modifier",
    "type-mod-strong type-body-300",
    "type-mod-strong type-body-300",
  ],
  [
    "modifiers don't replace each other",
    "type-mod-strong type-mod-em",
    "type-mod-strong type-mod-em",
  ],
  [
    "a style overrides a rich preset's base without removing it",
    "type-rich-prose type-body-200",
    "type-rich-prose type-body-200",
  ],
  ["rich presets replace each other", "type-rich-prose type-rich-chat", "type-rich-chat"],
  [
    "unrelated utilities survive",
    "mt-4 type-body-300 text-red-500",
    "mt-4 type-body-300 text-red-500",
  ],
])("%s", (_, input, expected) => {
  expect(twMerge(input)).toBe(expected);
});
