import { extendTailwindMerge } from "tailwind-merge";
import { expect, test } from "vitest";
import example from "../../example/typography.config.ts";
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
  ["mods sit beside a style", "type-body-300 type-mod-strong", "type-body-300 type-mod-strong"],
  ["a later style keeps the mod", "type-mod-strong type-body-300", "type-mod-strong type-body-300"],
  ["mods don't replace each other", "type-mod-strong type-mod-em", "type-mod-strong type-mod-em"],
  ["custom mods don't replace built-ins", "type-mod-em type-mod-caps", "type-mod-em type-mod-caps"],
  [
    "a later mod removes earlier utilities for its properties",
    "tracking-wide uppercase text-red-500 type-mod-caps",
    "text-red-500 type-mod-caps",
  ],
  [
    "a later utility keeps the mod, and wins for its own property",
    "type-mod-caps tracking-wide",
    "type-mod-caps tracking-wide",
  ],
  [
    "the code mod removes earlier backgrounds and padding",
    "bg-red-500 px-2 type-mod-code",
    "type-mod-code",
  ],
  [
    "the link mod removes an earlier underline and color, not the decoration style it doesn't set",
    "underline decoration-wavy text-red-500 type-mod-link",
    "decoration-wavy type-mod-link",
  ],
  [
    "a class-only built-in mod removes what it sets",
    "bg-yellow-100 type-mod-mark",
    "type-mod-mark",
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
