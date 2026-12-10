/**
 * tailwind-merge groups for every CSS property a mod can set. A Tailwind utility beats a
 * mod, so a later mod removes the earlier classes in these groups to keep its own value.
 *
 * A property maps to the groups that exist to set it, and a shorthand also to the groups
 * for its longhands. Sides relate as tailwind-merge relates them: `padding-inline` removes
 * `pl-*` and `pr-*` too, while `padding-left` leaves `px-*`, which sets more, and `ps-*`,
 * a logical side tailwind-merge keeps apart from the physical ones.
 *
 * A property leaves out:
 * - groups that write the property on the way to something else: `truncate` for
 *   `white-space`, `sr-only` for `position`, `border-2` for `border-style`;
 * - groups that only set a `--tw-*` variable, like `shadow-red-500` and `ring-offset-2`;
 * - groups that set more than the property: `columns-3` for `column-count`, `size-4` for
 *   `width`;
 * - obsolete names and vendor-prefixed properties, except the prefixed ones Tailwind
 *   writes beside the standard property.
 *
 * A property missing here has no group; `merge.test.ts` lists those.
 */

/** Side suffixes in CSS property names. */
const SIDES = [
  "inline",
  "block",
  "inline-start",
  "inline-end",
  "block-start",
  "block-end",
  "top",
  "right",
  "bottom",
  "left",
] as const;
type Side = (typeof SIDES)[number];

/** The sides a side's value reaches, as tailwind-merge has it (`px` covers `pl` and `pr`). */
const REACH: Partial<Record<Side, Side[]>> = {
  inline: ["inline", "inline-start", "inline-end", "right", "left"],
  block: ["block", "block-start", "block-end", "top", "bottom"],
};

/** tailwind-merge's short side names: `px`, `border-w-x`, `inset-x`. */
const SHORT: Record<Side, string> = {
  inline: "x",
  block: "y",
  "inline-start": "s",
  "inline-end": "e",
  "block-start": "bs",
  "block-end": "be",
  top: "t",
  right: "r",
  bottom: "b",
  left: "l",
};

/**
 * A property with one longhand per side: the shorthand maps to every side's group, and
 * each side to the groups it reaches.
 */
function sided(
  prop: (side?: Side) => string,
  group: (side?: Side) => string,
): Record<string, string[]> {
  const out: Record<string, string[]> = { [prop()]: [group(), ...SIDES.map(group)] };
  for (const side of SIDES) out[prop(side)] = (REACH[side] ?? [side]).map(group);
  return out;
}

const PADDING = sided(
  (s) => (s ? `padding-${s}` : "padding"),
  (s) => `p${s ? SHORT[s] : ""}`,
);
const MARGIN = sided(
  (s) => (s ? `margin-${s}` : "margin"),
  (s) => `m${s ? SHORT[s] : ""}`,
);
const SCROLL_PADDING = sided(
  (s) => (s ? `scroll-padding-${s}` : "scroll-padding"),
  (s) => `scroll-p${s ? SHORT[s] : ""}`,
);
const SCROLL_MARGIN = sided(
  (s) => (s ? `scroll-margin-${s}` : "scroll-margin"),
  (s) => `scroll-m${s ? SHORT[s] : ""}`,
);
const INSET_GROUP: Record<Side, string> = {
  inline: "inset-x",
  block: "inset-y",
  "inline-start": "start",
  "inline-end": "end",
  "block-start": "inset-bs",
  "block-end": "inset-be",
  top: "top",
  right: "right",
  bottom: "bottom",
  left: "left",
};
const INSET = sided(
  (s) => (!s ? "inset" : s in REACH || s.includes("-") ? `inset-${s}` : s),
  (s) => (s ? INSET_GROUP[s] : "inset"),
);
const BORDER_WIDTH = sided(
  (s) => (s ? `border-${s}-width` : "border-width"),
  (s) => `border-w${s ? `-${SHORT[s]}` : ""}`,
);
const BORDER_COLOR = sided(
  (s) => (s ? `border-${s}-color` : "border-color"),
  (s) => `border-color${s ? `-${SHORT[s]}` : ""}`,
);
/** `border-top` and the like: that side's width and color. */
const BORDER_SIDES = Object.fromEntries(
  SIDES.map((s) => [
    `border-${s}`,
    [...BORDER_WIDTH[`border-${s}-width`]!, ...BORDER_COLOR[`border-${s}-color`]!],
  ]),
);

const RADIUS_CORNERS = {
  "border-top-left-radius": "rounded-tl",
  "border-top-right-radius": "rounded-tr",
  "border-bottom-right-radius": "rounded-br",
  "border-bottom-left-radius": "rounded-bl",
  "border-start-start-radius": "rounded-ss",
  "border-start-end-radius": "rounded-se",
  "border-end-end-radius": "rounded-ee",
  "border-end-start-radius": "rounded-es",
};
const RADIUS = {
  "border-radius": [
    "rounded",
    "rounded-s",
    "rounded-e",
    "rounded-t",
    "rounded-r",
    "rounded-b",
    "rounded-l",
    ...Object.values(RADIUS_CORNERS),
  ],
  ...Object.fromEntries(Object.entries(RADIUS_CORNERS).map(([p, g]) => [p, [g]])),
};

const FONT_VARIANT_NUMERIC = [
  "fvn-normal",
  "fvn-ordinal",
  "fvn-slashed-zero",
  "fvn-figure",
  "fvn-spacing",
  "fvn-fraction",
];

/** The mask gradients write `mask-image`; their shape, size and position only set variables. */
const MASK_IMAGE = [
  "mask-image",
  ...["linear", "t", "r", "b", "l", "x", "y", "radial", "conic"].flatMap((d) =>
    ["from-pos", "to-pos", "from-color", "to-color"].map((p) => `mask-image-${d}-${p}`),
  ),
  "mask-image-linear-pos",
  "mask-image-radial",
  "mask-image-conic-pos",
];

const BACKGROUND = {
  "background-attachment": ["bg-attachment"],
  "background-clip": ["bg-clip"],
  "background-origin": ["bg-origin"],
  "background-position": ["bg-position"],
  "background-repeat": ["bg-repeat"],
  "background-size": ["bg-size"],
  "background-image": ["bg-image"],
  "background-color": ["bg-color"],
};

const MASK = {
  "mask-clip": ["mask-clip"],
  "mask-composite": ["mask-composite"],
  "mask-mode": ["mask-mode"],
  "mask-origin": ["mask-origin"],
  "mask-position": ["mask-position"],
  "mask-repeat": ["mask-repeat"],
  "mask-size": ["mask-size"],
  "mask-image": MASK_IMAGE,
};

const FILTER = [
  "filter",
  "blur",
  "brightness",
  "contrast",
  "drop-shadow",
  "grayscale",
  "hue-rotate",
  "invert",
  "saturate",
  "sepia",
];
const BACKDROP_FILTER = [
  "backdrop-filter",
  "backdrop-blur",
  "backdrop-brightness",
  "backdrop-contrast",
  "backdrop-grayscale",
  "backdrop-hue-rotate",
  "backdrop-invert",
  "backdrop-opacity",
  "backdrop-saturate",
  "backdrop-sepia",
];

const TRANSITION = {
  "transition-property": ["transition"],
  "transition-behavior": ["transition-behavior"],
  "transition-duration": ["duration"],
  "transition-timing-function": ["ease"],
  "transition-delay": ["delay"],
};

const TEXT_DECORATION = {
  "text-decoration-line": ["text-decoration"],
  "text-decoration-style": ["text-decoration-style"],
  "text-decoration-thickness": ["text-decoration-thickness"],
  "text-decoration-color": ["text-decoration-color"],
};

const LIST_STYLE = {
  "list-style-image": ["list-image"],
  "list-style-position": ["list-style-position"],
  "list-style-type": ["list-style-type"],
};

const GRID_PLACEMENT = {
  "grid-column": ["col-start-end", "col-start", "col-end"],
  "grid-column-start": ["col-start"],
  "grid-column-end": ["col-end"],
  "grid-row": ["row-start-end", "row-start", "row-end"],
  "grid-row-start": ["row-start"],
  "grid-row-end": ["row-end"],
};

const GRID_TEMPLATE = {
  "grid-template-columns": ["grid-cols"],
  "grid-template-rows": ["grid-rows"],
};

const GRID_AUTO = {
  "grid-auto-flow": ["grid-flow"],
  "grid-auto-columns": ["auto-cols"],
  "grid-auto-rows": ["auto-rows"],
};

const values = (o: Record<string, string[]>) => Object.values(o).flat();

export const PROP_GROUPS: Record<string, string[]> = {
  // Type
  font: [
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "font-stretch",
    "leading",
    ...FONT_VARIANT_NUMERIC,
  ],
  "font-family": ["font-family"],
  "font-size": ["font-size"],
  "font-weight": ["font-weight"],
  "font-style": ["font-style"],
  "font-stretch": ["font-stretch"],
  // The CSS Fonts 4 name for font-stretch.
  "font-width": ["font-stretch"],
  "font-feature-settings": ["font-features"],
  "font-variant": FONT_VARIANT_NUMERIC,
  "font-variant-numeric": FONT_VARIANT_NUMERIC,
  "-webkit-font-smoothing": ["font-smoothing"],
  "-moz-osx-font-smoothing": ["font-smoothing"],
  "line-height": ["leading"],
  "letter-spacing": ["tracking"],
  "text-transform": ["text-transform"],
  color: ["text-color"],
  "text-align": ["text-alignment"],
  "text-indent": ["indent"],
  "vertical-align": ["vertical-align"],
  "white-space": ["whitespace"],
  "text-wrap": ["text-wrap"],
  "text-overflow": ["text-overflow"],
  "word-break": ["break"],
  "overflow-wrap": ["wrap"],
  // A legacy name for overflow-wrap.
  "word-wrap": ["wrap"],
  hyphens: ["hyphens"],
  "-webkit-hyphens": ["hyphens"],
  "tab-size": ["tab-size"],
  "line-clamp": ["line-clamp"],
  "-webkit-line-clamp": ["line-clamp"],
  "text-decoration": values(TEXT_DECORATION),
  ...TEXT_DECORATION,
  "text-underline-offset": ["underline-offset"],
  "text-shadow": ["text-shadow"],
  "list-style": values(LIST_STYLE),
  ...LIST_STYLE,
  content: ["content"],

  // Box
  ...PADDING,
  ...MARGIN,
  border: [...BORDER_WIDTH["border-width"]!, "border-style", ...BORDER_COLOR["border-color"]!],
  ...BORDER_WIDTH,
  "border-style": ["border-style"],
  ...BORDER_COLOR,
  ...BORDER_SIDES,
  ...RADIUS,
  outline: ["outline-w", "outline-style", "outline-color"],
  "outline-width": ["outline-w"],
  "outline-style": ["outline-style"],
  "outline-color": ["outline-color"],
  "outline-offset": ["outline-offset"],
  "box-shadow": ["shadow", "inset-shadow", "ring-w", "inset-ring-w"],
  "box-sizing": ["box"],
  "box-decoration-break": ["box-decoration"],
  "-webkit-box-decoration-break": ["box-decoration"],

  // Backgrounds and effects
  background: values(BACKGROUND),
  ...BACKGROUND,
  "background-blend-mode": ["bg-blend"],
  opacity: ["opacity"],
  "mix-blend-mode": ["mix-blend"],
  filter: FILTER,
  "backdrop-filter": BACKDROP_FILTER,
  "-webkit-backdrop-filter": BACKDROP_FILTER,
  mask: values(MASK),
  ...MASK,
  "mask-type": ["mask-type"],

  // Layout
  display: ["display"],
  position: ["position"],
  ...INSET,
  "z-index": ["z"],
  float: ["float"],
  clear: ["clear"],
  isolation: ["isolation"],
  visibility: ["visibility"],
  overflow: ["overflow", "overflow-x", "overflow-y"],
  "overflow-x": ["overflow-x"],
  "overflow-y": ["overflow-y"],
  "overscroll-behavior": ["overscroll", "overscroll-x", "overscroll-y"],
  "overscroll-behavior-x": ["overscroll-x"],
  "overscroll-behavior-y": ["overscroll-y"],
  "aspect-ratio": ["aspect"],
  "object-fit": ["object-fit"],
  "object-position": ["object-position"],
  columns: ["columns"],
  "break-after": ["break-after"],
  "break-before": ["break-before"],
  "break-inside": ["break-inside"],
  container: ["container-type", "container-named"],
  "container-type": ["container-type"],
  "container-name": ["container-named"],
  contain: ["contain", "contain-size", "contain-layout", "contain-paint", "contain-style"],
  width: ["w"],
  "min-width": ["min-w"],
  "max-width": ["max-w"],
  height: ["h"],
  "min-height": ["min-h"],
  "max-height": ["max-h"],
  "inline-size": ["inline-size"],
  "min-inline-size": ["min-inline-size"],
  "max-inline-size": ["max-inline-size"],
  "block-size": ["block-size"],
  "min-block-size": ["min-block-size"],
  "max-block-size": ["max-block-size"],

  // Flexbox and grid
  flex: ["flex", "basis", "grow", "shrink"],
  "flex-basis": ["basis"],
  "flex-grow": ["grow"],
  "flex-shrink": ["shrink"],
  "flex-flow": ["flex-direction", "flex-wrap"],
  "flex-direction": ["flex-direction"],
  "flex-wrap": ["flex-wrap"],
  order: ["order"],
  grid: [...values(GRID_TEMPLATE), ...values(GRID_AUTO)],
  "grid-template": values(GRID_TEMPLATE),
  ...GRID_TEMPLATE,
  ...GRID_AUTO,
  "grid-area": values(GRID_PLACEMENT),
  ...GRID_PLACEMENT,
  gap: ["gap", "gap-x", "gap-y"],
  "column-gap": ["gap-x"],
  "row-gap": ["gap-y"],
  "justify-content": ["justify-content"],
  "justify-items": ["justify-items"],
  "justify-self": ["justify-self"],
  "align-content": ["align-content"],
  "align-items": ["align-items"],
  "align-self": ["align-self"],
  "place-content": ["place-content", "align-content", "justify-content"],
  "place-items": ["place-items", "align-items", "justify-items"],
  "place-self": ["place-self", "align-self", "justify-self"],

  // Tables
  "border-collapse": ["border-collapse"],
  "border-spacing": ["border-spacing", "border-spacing-x", "border-spacing-y"],
  "table-layout": ["table-layout"],
  "caption-side": ["caption"],

  // Transitions, animation and transforms
  transition: values(TRANSITION),
  ...TRANSITION,
  animation: ["animate"],
  transform: ["transform", "rotate-x", "rotate-y", "rotate-z", "skew", "skew-x", "skew-y"],
  "transform-origin": ["transform-origin"],
  "transform-style": ["transform-style"],
  "transform-box": ["transform-box"],
  translate: [
    "translate",
    "translate-x",
    "translate-y",
    "translate-z",
    "translate-none",
    "translate-3d",
  ],
  rotate: ["rotate"],
  scale: ["scale", "scale-x", "scale-y", "scale-z", "scale-3d"],
  perspective: ["perspective"],
  "perspective-origin": ["perspective-origin"],
  "backface-visibility": ["backface"],
  zoom: ["zoom"],

  // Interactivity
  "accent-color": ["accent"],
  appearance: ["appearance"],
  caret: ["caret-color"],
  "caret-color": ["caret-color"],
  "color-scheme": ["color-scheme"],
  cursor: ["cursor"],
  "field-sizing": ["field-sizing"],
  "pointer-events": ["pointer-events"],
  resize: ["resize"],
  "scroll-behavior": ["scroll-behavior"],
  ...SCROLL_MARGIN,
  ...SCROLL_PADDING,
  "scroll-snap-align": ["snap-align"],
  "scroll-snap-stop": ["snap-stop"],
  "scroll-snap-type": ["snap-type"],
  "scrollbar-color": ["scrollbar-thumb-color", "scrollbar-track-color"],
  "scrollbar-gutter": ["scrollbar-gutter"],
  "scrollbar-width": ["scrollbar-w"],
  "touch-action": ["touch", "touch-x", "touch-y", "touch-pz"],
  "user-select": ["select"],
  "-webkit-user-select": ["select"],
  "will-change": ["will-change"],
  "forced-color-adjust": ["forced-color-adjust"],

  // SVG
  fill: ["fill"],
  stroke: ["stroke"],
  "stroke-width": ["stroke-w"],
};
