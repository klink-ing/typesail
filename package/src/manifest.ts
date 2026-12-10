/** The manifest `typesail generate` writes and the lint reads: `typography.classes.json`. */

/** The manifest's shape version. The lint refuses a format it doesn't know. */
export const MANIFEST_FORMAT = 1;

/** The properties the lint checks: the type properties and text decoration. */
export const LINT_PROPS = new Set([
  "font-size",
  "line-height",
  "letter-spacing",
  "font-weight",
  "font-family",
  "font-variation-settings",
  "font-style",
  "text-transform",
  "text-decoration",
  "text-decoration-line",
  "text-decoration-style",
  "text-decoration-color",
  "text-decoration-thickness",
  "text-underline-offset",
]);

export interface Manifest {
  format: number;
  /** Every style class, weight variants included. */
  styles: string[];
  /** Elements: the tags each styles, its class (null with `mod: false`) and its properties. */
  elements: { name: string; tags: string[]; class: string | null; properties: string[] }[];
  /** Mod classes, their properties and any parent-relative font-size units. */
  mods: { class: string; properties: string[]; parentRelativeSize: string[] }[];
  /** Rich preset classes. */
  rich: string[];
  /**
   * The style classes the rich presets give each heading level (`h2`), in config order, for
   * the lint's suggestions. Missing from manifests written before typesail recorded them.
   */
  headings?: Record<string, string[]>;
  /** Classes that stop rich presets (`type-rich-none`). */
  boundaries: string[];
  legacy: Record<string, string | { message: string }>;
  /** `tailwind.reset` namespaces. */
  reset: string[];
  /** Which Tailwind classes set lint properties; written by the CLI. */
  tailwind?: {
    classes: Record<string, string[]>;
    removed: string[];
    /**
     * The theme's `--leading-*` names, for `text-sm/<name>`. Missing from manifests written
     * before typesail recorded them; the lint then takes any name.
     */
    leading?: string[];
    /** Content hashes of the Tailwind files read, keyed by path relative to the manifest. */
    files: Record<string, string>;
  };
}
