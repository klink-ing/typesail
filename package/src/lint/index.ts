/**
 * The typesail lint plugin, for oxlint and ESLint. Rules use oxlint's `createOnce` API;
 * `eslintCompatPlugin` adds the `create` method ESLint calls, so both run the same code.
 */
import { eslintCompatPlugin, type Plugin } from "@oxlint/plugins";
import { headingNeedsStyle } from "./rules/heading-needs-style";
import { legacyClass } from "./rules/legacy-class";
import { noRawTypeUtilities } from "./rules/no-raw-type-utilities";

const plugin = eslintCompatPlugin({
  meta: { name: "typesail" },
  rules: {
    "no-raw-type-utilities": noRawTypeUtilities,
    "heading-needs-style": headingNeedsStyle,
    "legacy-class": legacyClass,
  },
});

const recommendedRules = {
  "typesail/no-raw-type-utilities": "warn",
  "typesail/heading-needs-style": "warn",
  "typesail/legacy-class": "warn",
} as const;

/**
 * `configs.recommended` works as an ESLint flat config entry. In an oxlint TypeScript
 * config, list the plugin in `jsPlugins` and spread `configs.recommended.rules`.
 */
const typesail: Plugin & {
  configs: { recommended: { plugins: { typesail: Plugin }; rules: typeof recommendedRules } };
} = Object.assign(plugin, {
  configs: { recommended: { plugins: { typesail: plugin }, rules: recommendedRules } },
});

export default typesail;
