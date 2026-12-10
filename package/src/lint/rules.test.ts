/**
 * Every case runs through ESLint's RuleTester and oxlint's, so the rules behave the same
 * in both. Each linter runs twice: at the version the catalog installs, and at the floor,
 * the oldest version package.json's peerDependencies accept. Cases that need TypeScript
 * syntax run in oxlint only: ESLint's TypeScript parser doesn't support this repo's
 * TypeScript version.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RuleTester as ESLintTester } from "eslint";
import { RuleTester as ESLintFloorTester } from "eslint-floor";
import { RuleTester as OxlintTester } from "oxlint/plugins-dev";
import { RuleTester as OxlintFloorTester } from "oxlint-floor/plugins-dev";
import { assert, describe, it, test } from "vitest";
import type { Manifest } from "../manifest";
import typesail from "./index";

for (const T of [ESLintTester, ESLintFloorTester, OxlintTester, OxlintFloorTester]) {
  T.describe = describe;
  T.it = it;
  T.itOnly = it.only;
}

const example = fileURLToPath(new URL("../../../example/typography.classes.json", import.meta.url));
const tmp = fileURLToPath(new URL("../../tests/.tmp/lint/", import.meta.url));
mkdirSync(tmp, { recursive: true });

/** A manifest with one style and no elements or mods, so nothing sets decoration. */
const plain = `${tmp}plain.classes.json`;
writeFileSync(
  plain,
  JSON.stringify({
    format: 1,
    styles: ["type-body"],
    elements: [],
    mods: [],
    rich: [],
    boundaries: [],
    legacy: {},
    reset: [],
  } satisfies Manifest),
);

/** A manifest from a config with `prefix: { type: "ts" }`. */
const tsPrefix = `${tmp}ts-prefix.classes.json`;
writeFileSync(
  tsPrefix,
  JSON.stringify({
    format: 1,
    styles: ["ts-body-100", "ts-body-100-medium"],
    elements: [],
    mods: [{ class: "ts-mod-small", properties: ["font-size"], parentRelativeSize: ["em"] }],
    rich: [],
    boundaries: [],
    legacy: {},
    reset: [],
    tailwind: {
      classes: {
        "text-sm": ["font-size", "line-height"],
        "font-mono": ["font-family"],
        "font-bold": ["font-weight"],
      },
      removed: [],
      files: {},
    },
  } satisfies Manifest),
);

/** Lint settings beside the manifest path. */
type Settings = { attributes?: string[]; callees?: string[]; variables?: string[] };
type Case = { code: string; options?: unknown[]; manifest?: string; typesail?: Settings };
type Invalid = Case & {
  errors: { message: string; line?: number; column?: number; endColumn?: number }[];
  output?: string | null;
};
interface Cases {
  valid: Case[];
  invalid: Invalid[];
  /** Cases that use TypeScript syntax. */
  ts?: { valid?: Case[]; invalid?: Invalid[] };
}

/** The version of a package installed in this one's node_modules, aliases included. */
const installed = (name: string): string =>
  JSON.parse(
    readFileSync(new URL(`../../node_modules/${name}/package.json`, import.meta.url), "utf8"),
  ).version;

const eslintConfig = { languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } };
const eslints = [
  [`eslint ${installed("eslint")}`, new ESLintTester(eslintConfig)],
  [`eslint ${installed("eslint-floor")}`, new ESLintFloorTester(eslintConfig)],
] as const;
const oxlintConfig = {
  eslintCompat: true,
  languageOptions: { parserOptions: { lang: "tsx" as const } },
};
const oxlints = [
  [`oxlint ${installed("oxlint")}`, new OxlintTester(oxlintConfig)],
  [`oxlint ${installed("oxlint-floor")}`, new OxlintFloorTester(oxlintConfig)],
] as const;

const withSettings = <T extends Case>({ manifest = example, typesail, ...c }: T) => ({
  ...c,
  settings: { typesail: { manifest, ...typesail } },
});

function run(name: keyof typeof typesail.rules, cases: Cases) {
  const rule = typesail.rules[name]!;
  const valid = cases.valid.map(withSettings);
  const invalid = cases.invalid.map(withSettings);
  const withTs = {
    valid: [...valid, ...(cases.ts?.valid ?? []).map(withSettings)],
    invalid: [...invalid, ...(cases.ts?.invalid ?? []).map(withSettings)],
  };
  for (const [linter, tester] of eslints) {
    describe(linter, () => tester.run(name, rule as never, { valid, invalid } as never));
  }
  for (const [linter, tester] of oxlints) {
    describe(linter, () => tester.run(name, rule as never, withTs as never));
  }
}

const owned = (cls: string, prop: string, instead: string, removed = false) =>
  `\`${cls}\` sets ${prop}, which typesail owns. Use ${instead} instead.` +
  (removed ? " tailwind.reset removed it, so it does nothing here." : "");
const size = "a `type-*` style such as `type-body-100`, `<small>` or `type-mod-small`";
const family = "a `type-*` style such as `type-body-100`";
const weight = "a weight class like `type-body-100-medium`, `<b>`, `<strong>` or `type-mod-strong`";
const leading = "a `type-*` style such as `type-body-100`";

describe("no-raw-type-utilities", () => {
  run("no-raw-type-utilities", {
    valid: [
      { code: `<p className="type-body-100 type-mod-caps text-red-500 mt-2" />` },
      { code: `<p className="text-(--brand) text-[#333]" />` },
      // Not fixed text, or only part of a class.
      { code: `<p className={size} />` },
      { code: "<p className={`text-${size} font-${w}`} />" },
      { code: `<p className={other("text-sm")} />` },
      // Only a `const` is followed: not a `let`, a `var`, a function's result or an import.
      { code: `let size = "text-sm";\nconst A = () => <p className={size} />;` },
      { code: `var size = "text-sm";\nconst A = () => <p className={size} />;` },
      { code: `const size = () => "text-sm";\nconst A = () => <p className={cn(size())} />;` },
      {
        code: `function size() {\n  return "text-sm";\n}\nconst A = () => <p className={size()} />;`,
      },
      { code: `import { size } from "./sizes";\nconst A = () => <p className={size} />;` },
      // Not a class attribute, helper or class-named constant.
      { code: `<p data-x="text-sm" title="font-bold" />` },
      { code: `const label = "text-sm";` },
      { code: `const x = { title: "font-bold" };` },
      { code: `<p className="text-sm font-bold" />`, options: [{ allow: ["size", "font-bold"] }] },
      // Modifiers Tailwind writes no CSS for: on a weight, and a leading the theme lacks.
      { code: `<p className="font-bold/50 leading-6/2 text-[13px]/foo" />` },
      // Nothing in this manifest sets decoration, so decoration utilities are free.
      { code: `<p className="underline decoration-2" />`, manifest: plain },
      // cva: variant names and defaultVariants aren't classes.
      {
        code: `const b = cva("p-2", { variants: { italic: { true: "mt-1" } }, defaultVariants: { italic: "uppercase" } });`,
      },
    ],
    invalid: [
      {
        code: `<p className="mt-2 text-sm" />`,
        errors: [
          {
            message: owned("text-sm", "font-size", size, true),
            line: 1,
            column: 20,
            endColumn: 27,
          },
        ],
      },
      {
        code: `<p className="md:hover:font-bold!" />`,
        errors: [
          { message: owned("font-bold", "font-weight", weight, true), column: 15, endColumn: 34 },
        ],
      },
      {
        code: `<em class="italic uppercase underline" />`,
        errors: [
          { message: owned("italic", "font-style", "`<i>`, `<em>` or `type-mod-em`") },
          { message: owned("uppercase", "text-transform", "`type-mod-caps`") },
          {
            message: owned("underline", "text-decoration-line", "`<a>`, `type-mod-link` or `<u>`"),
          },
        ],
      },
      {
        code: `<p className="font-display text-[13px] text-red-500 type-body-100" />`,
        errors: [
          { message: owned("font-display", "font-family", family) },
          { message: owned("text-[13px]", "font-size", size) },
        ],
      },
      {
        code: `const x = cn("p-2", active && "text-lg", off ? "opacity-50" : "leading-tight");`,
        errors: [
          { message: owned("text-lg", "font-size", size, true) },
          { message: owned("leading-tight", "line-height", leading, true) },
        ],
      },
      {
        code: `const x = utils.clsx({ "text-lg": big, italic: em, "p-2": pad });`,
        errors: [
          { message: owned("text-lg", "font-size", size, true) },
          { message: owned("italic", "font-style", "`<i>`, `<em>` or `type-mod-em`"), column: 40 },
        ],
      },
      {
        code: [
          `const button = cva("px-2 text-sm", {`,
          `  variants: { size: { sm: "text-xs", lg: ["text-lg", "px-4"] } },`,
          `  compoundVariants: [{ size: "sm", class: "uppercase" }],`,
          `  defaultVariants: { size: "sm" },`,
          `});`,
        ].join("\n"),
        errors: [
          { message: owned("text-sm", "font-size", size, true), line: 1 },
          { message: owned("text-xs", "font-size", size, true), line: 2 },
          { message: owned("text-lg", "font-size", size, true), line: 2 },
          { message: owned("uppercase", "text-transform", "`type-mod-caps`"), line: 3 },
        ],
      },
      {
        // A `const` is followed to its value.
        code: `const size = "text-sm";\nconst A = () => <p className={size} />;`,
        errors: [{ message: owned("text-sm", "font-size", size, true), line: 1, column: 15 }],
      },
      {
        // A constant used twice reports once, at its definition.
        code: [
          `const sizes = { sm: "text-sm", lg: "p-4" };`,
          `const A = ({ s }) => <p className={sizes[s]} />;`,
          `const B = ({ s }) => <span className={cn(sizes[s], "mt-1")} />;`,
        ].join("\n"),
        errors: [{ message: owned("text-sm", "font-size", size, true), line: 1, column: 22 }],
      },
      {
        // Exported constants named like classes are checked without a use in the file.
        code: `export const cardClasses = "rounded text-sm";`,
        errors: [{ message: owned("text-sm", "font-size", size, true) }],
      },
      {
        code: `const props = { className: "font-display" };`,
        errors: [{ message: owned("font-display", "font-family", family) }],
      },
      {
        // Classes beside `${…}` count; the class it's part of doesn't.
        code: "<p className={`mt-2 text-sm ${x} leading-tight font-${w}`} />",
        errors: [
          { message: owned("text-sm", "font-size", size, true), column: 21 },
          { message: owned("leading-tight", "line-height", leading, true), column: 34 },
        ],
      },
      {
        // Class keys count in an object passed as a prop, such as a router link's active styles.
        code: `<Link activeProps={{ class: "font-bold" }} inactiveProps={{ className: "text-sm" }} />`,
        errors: [
          { message: owned("font-bold", "font-weight", weight, true), column: 30 },
          { message: owned("text-sm", "font-size", size, true), column: 73 },
        ],
      },
      {
        // Both sides of `||` and `??` can be the class list.
        code: `<p className={(big && "text-lg") || "text-sm"} />`,
        errors: [
          { message: owned("text-lg", "font-size", size, true), column: 24 },
          { message: owned("text-sm", "font-size", size, true), column: 38 },
        ],
      },
      {
        code: `const x = cn((em ? "italic" : null) ?? "uppercase");`,
        errors: [
          { message: owned("italic", "font-style", "`<i>`, `<em>` or `type-mod-em`") },
          { message: owned("uppercase", "text-transform", "`type-mod-caps`") },
        ],
      },
      {
        // Solid's classList, read by default, maps classes to conditions.
        code: `<p classList={{ "text-sm": big, "mt-2": true }} />`,
        errors: [{ message: owned("text-sm", "font-size", size, true), column: 18 }],
      },
      {
        code: `<p className="text-sm font-bold" />`,
        options: [{ allow: ["weight"] }],
        errors: [{ message: owned("text-sm", "font-size", size, true) }],
      },
    ],
    ts: {
      invalid: [
        {
          code: `const sizes = { sm: "text-sm" } as const;\nconst A = () => <p className={sizes.sm} />;`,
          errors: [{ message: owned("text-sm", "font-size", size, true), line: 1 }],
        },
        {
          code: `export const buttonClasses = { base: "font-display" } satisfies Record<string, string>;`,
          errors: [{ message: owned("font-display", "font-family", family) }],
        },
      ],
    },
  });
});

describe("settings change where classes are read", () => {
  run("no-raw-type-utilities", {
    valid: [
      // A list replaces the defaults.
      { code: `<p className="text-sm" />`, typesail: { attributes: ["tw"] } },
      { code: `const x = cn("text-sm");`, typesail: { callees: ["styles"] } },
      { code: `export const cardClasses = "text-sm";`, typesail: { variables: ["*Styles"] } },
    ],
    invalid: [
      {
        code: `<p tw="text-sm" />`,
        typesail: { attributes: ["tw"] },
        errors: [{ message: owned("text-sm", "font-size", size, true), column: 8 }],
      },
      {
        code: `const x = ui.styles("text-sm", buttonVariants("italic"));`,
        typesail: { callees: ["styles", "*Variants"] },
        errors: [
          { message: owned("text-sm", "font-size", size, true) },
          { message: owned("italic", "font-style", "`<i>`, `<em>` or `type-mod-em`") },
        ],
      },
      {
        code: `export const buttonStyles = "text-sm";`,
        typesail: { variables: ["*Styles"] },
        errors: [{ message: owned("text-sm", "font-size", size, true) }],
      },
    ],
  });
});

describe("no-raw-type-utilities with a custom type prefix", () => {
  run("no-raw-type-utilities", {
    valid: [{ code: `<p className="ts-body-100 ts-mod-small" />`, manifest: tsPrefix }],
    invalid: [
      {
        code: `<p className="text-sm font-mono font-bold" />`,
        manifest: tsPrefix,
        errors: [
          {
            message: owned(
              "text-sm",
              "font-size",
              "a `ts-*` style such as `ts-body-100` or `ts-mod-small`",
            ),
          },
          { message: owned("font-mono", "font-family", "a `ts-*` style such as `ts-body-100`") },
          {
            message: owned("font-bold", "font-weight", "a weight class like `ts-body-100-medium`"),
          },
        ],
      },
    ],
  });
});

/** The heading rule's message, with what to give the heading. */
const unstyled = (tag: string, give: string) =>
  `<${tag}> has no typesail style. Give it ${give}; one behind a variant like \`md:\` leaves it unstyled below that.`;
/** The example's rich presets give h1–h4 title styles, and h5 and h6 none. */
const h1 =
  "a style class such as `type-title-300` or `type-title-400`, which the rich presets give <h1>";
const h2 =
  "a style class such as `type-title-200` or `type-title-300`, which the rich presets give <h2>";
const h3 =
  "a style class such as `type-title-100` or `type-title-200`, which the rich presets give <h3>";
const h4 = "a style class such as `type-title-100`, which the rich presets give <h4>";

describe("heading-needs-style", () => {
  run("heading-needs-style", {
    valid: [
      { code: `<h1 className="type-title-400 mt-2">x</h1>` },
      { code: `<h1 className="type-title-300 md:type-title-500">x</h1>` },
      { code: `<h2 className={cn("type-title-200", big && "mt-4")}>x</h2>` },
      // Classes it can't read, or props it can't see.
      { code: `<h1 className={cls}>x</h1>` },
      { code: `<h1 {...props}>x</h1>` },
      // A component, not a raw heading.
      { code: `<Heading as="h1">x</Heading>` },
      // A rich preset styles the headings inside it.
      { code: `<article className="type-rich-prose"><section><h2>x</h2></section></article>` },
      { code: `<div className="type-rich-none"><h3 className="type-title-100">x</h3></div>` },
      // classList is read by default, and custom attributes replace the defaults.
      { code: `<h2 classList={{ "type-title-200": true }}>x</h2>` },
      { code: `<h1 tw="type-title-400">x</h1>`, typesail: { attributes: ["tw"] } },
      { code: `<div tw="type-rich"><h2>x</h2></div>`, typesail: { attributes: ["tw"] } },
    ],
    invalid: [
      { code: `<h1>x</h1>`, errors: [{ message: unstyled("h1", h1), column: 2, endColumn: 4 }] },
      {
        code: `<h2 className="md:type-title-400 mt-2">x</h2>`,
        errors: [{ message: unstyled("h2", h2) }],
      },
      {
        code: `<h4 className={cn("mt-2", big && "text-lg")}>x</h4>`,
        errors: [{ message: unstyled("h4", h4) }],
      },
      // A boundary between the rich preset and the heading turns the preset off.
      {
        code: `<div className="type-rich"><div className="type-rich-none"><h3>x</h3></div></div>`,
        errors: [{ message: unstyled("h3", h3) }],
      },
      // …and so does a boundary on the heading itself.
      {
        code: `<div className="type-rich"><h3 className="type-rich-none">x</h3></div>`,
        errors: [{ message: unstyled("h3", h3) }],
      },
      // A parent's style doesn't style the heading.
      {
        code: `<div className="type-title-400"><h5>x</h5></div>`,
        errors: [{ message: unstyled("h5", "a `type-*` style class") }],
      },
      {
        code: `<h1 className="type-title-400">x</h1>`,
        typesail: { attributes: ["tw"] },
        errors: [{ message: unstyled("h1", h1) }],
      },
      {
        code: `<h6>x</h6>`,
        manifest: tsPrefix,
        errors: [{ message: unstyled("h6", "a `ts-*` style class") }],
      },
    ],
  });
});

const legacy = "`heading-xl` is a legacy class. Use `type-title-400 type-mod-caps`.";

describe("legacy-class", () => {
  run("legacy-class", {
    valid: [
      { code: `<p className="type-title-400 heading-xl-wide captions" />` },
      { code: `const label = "caption";` },
    ],
    invalid: [
      {
        code: `<p className="mt-2 md:heading-xl! text-red-500" />`,
        output: `<p className="mt-2 md:type-title-400! md:type-mod-caps! text-red-500" />`,
        errors: [{ message: legacy, column: 20, endColumn: 34 }],
      },
      {
        code: `const x = cn("heading-xl", on && "hover:!heading-xl");`,
        output: `const x = cn("type-title-400 type-mod-caps", on && "hover:!type-title-400 hover:!type-mod-caps");`,
        errors: [{ message: legacy }, { message: legacy }],
      },
      {
        code: `<p className="caption" />`,
        output: null,
        errors: [
          {
            message:
              "`caption` is a legacy class: use type-label-100, or type-body-100 for sentences",
          },
        ],
      },
      {
        // An escape in the string moves offsets, so the whole string is reported and not fixed.
        code: `const x = cn("heading-xl\\tmt-2");`,
        output: null,
        errors: [{ message: legacy, column: 14, endColumn: 32 }],
      },
    ],
  });
});

test("the floors under test are the oldest linters package.json accepts", () => {
  const { peerDependencies } = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  );
  assert.equal(peerDependencies.eslint, `>=${installed("eslint-floor")}`);
  assert.equal(peerDependencies.oxlint, `>=${installed("oxlint-floor")}`);
});

test("the plugin exposes every rule to ESLint and a recommended config", () => {
  for (const [name, rule] of Object.entries(typesail.rules)) {
    assert.isFunction((rule as { create?: unknown }).create, name);
    assert.equal(typesail.configs.recommended.rules[`typesail/${name}` as never], "warn");
  }
  assert.equal(typesail.configs.recommended.plugins.typesail, typesail);
  assert.equal(Object.keys(typesail.configs.recommended.rules).length, 3);
});
