import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { extendTailwindMerge, getDefaultConfig } from "tailwind-merge";
import { __unstable__loadDesignSystem } from "tailwindcss";
import { describe, expect, test } from "vitest";
import example from "../../example/typography.config.ts";
import { defineConfig, type ModsConfig } from "./config";
import { mergeConfig } from "./generate";

const require = createRequire(import.meta.url);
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
    "the kbd mod's border removes earlier border widths, styles and colors",
    "border-2 border-b-4 border-dashed border-red-500 type-mod-kbd",
    "type-mod-kbd",
  ],
  [
    "the strong mod's face removes earlier weights and families",
    "font-light font-serif type-mod-strong",
    "type-mod-strong",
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

test("a mod removes nothing for a property it sets in no style, such as a family-less face's family", () => {
  const merge = extendTailwindMerge<string>(
    mergeConfig(
      defineConfig({
        roles: { body: { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "1rem" } } } },
        elements: { strong: { face: "bold" } },
      }),
    ),
  );
  expect(merge("font-serif font-light type-mod-strong")).toBe("font-serif type-mod-strong");
});

describe("mods beyond the type properties", () => {
  const merge = extendTailwindMerge<string>(
    mergeConfig(
      defineConfig({
        roles: { body: { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "1rem" } } } },
        mods: {
          chip: {
            paddingInline: "0.5em",
            marginBlock: "0",
            borderRadius: "999px",
            boxShadow: "0 0 0 1px currentColor",
            display: "inline-flex",
            fontVariantNumeric: "tabular-nums",
          },
          edge: { paddingLeft: "1em", borderInlineStartWidth: "2px" },
          lift: {
            backgroundColor: "white",
            "&:hover": { color: "black", boxShadow: "0 1px 2px black" },
          },
        },
      }),
    ),
  );

  test.each([
    [
      "a shorthand removes the classes for its longhands, and the sides they reach",
      "px-2 pl-3 pr-1 ps-1 my-2 mt-1 rounded-full rounded-tl-lg rounded-s-md type-mod-chip",
      "type-mod-chip",
    ],
    [
      "a longhand leaves the classes that set more than it",
      "p-4 px-2 ps-2 pl-1 border-x-2 border-s-4 border-l-2 type-mod-edge",
      "p-4 px-2 ps-2 border-x-2 border-l-2 type-mod-edge",
    ],
    [
      "box-shadow removes shadows and rings, not the colors they read",
      "shadow-lg ring-2 inset-shadow-sm shadow-red-500 ring-blue-500 type-mod-chip",
      "shadow-red-500 ring-blue-500 type-mod-chip",
    ],
    [
      "font-variant-numeric removes every numeric variant",
      "normal-nums ordinal slashed-zero lining-nums diagonal-fractions type-mod-chip",
      "type-mod-chip",
    ],
    [
      "display removes display classes, not utilities that set it on the way to something else",
      "block line-clamp-2 sr-only type-mod-chip",
      "line-clamp-2 sr-only type-mod-chip",
    ],
    [
      "properties under &:hover remove nothing",
      "bg-red-500 text-red-500 shadow-lg type-mod-lift",
      "text-red-500 shadow-lg type-mod-lift",
    ],
  ])("%s", (_, input, expected) => {
    expect(merge(input)).toBe(expected);
  });
});

/** Every camelCase property a style block takes: csstype's `Properties` and what it extends. */
function cssProperties(): string[] {
  const dts = readFileSync(require.resolve("csstype/index.d.ts"), "utf8");
  const keys = new Set<string>();
  const walk = (name: string) => {
    // `export interface Name<…> extends A<…>, B<…> { body }`, or `{}` with no body.
    const decl = new RegExp(
      `^export interface ${name}<[^>]*>([^{]*)\\{(\\}|[\\s\\S]*?\\n\\})`,
      "m",
    );
    const [, heritage, body] = decl.exec(dts) ?? [];
    expect(body, `csstype declares ${name}`).toBeDefined();
    for (const m of heritage!.matchAll(/(\w+)</g)) walk(m[1]!);
    for (const m of body!.matchAll(/^ {2}(\w+)\?:/gm)) keys.add(m[1]!);
  };
  walk("Properties");
  return [...keys];
}

/**
 * What a mod can set. `fontWeight` comes from `face` (the strong mod's case above), and
 * IE's `msScrollbar3dlightColor` has a digit, which a style key can't.
 */
const PROPS = cssProperties().filter((p) => p !== "fontWeight" && p !== "msScrollbar3dlightColor");

/** One mod per property, `p0`, `p1` …, each setting only that property. */
const everyProp = mergeConfig(
  defineConfig({
    roles: { body: { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "1rem" } } } },
    mods: Object.fromEntries(PROPS.map((p, i) => [`p${i}`, { [p]: "1px" }])) as ModsConfig,
  }),
).extend;

/** The tailwind-merge groups a later mod removes, by the one property it sets. */
const groupsOf = new Map(
  PROPS.map((p, i) => {
    const id = Object.keys(everyProp.classGroups).find((g) =>
      everyProp.classGroups[g]!.includes(`type-mod-p${i}`),
    )!;
    return [p, everyProp.conflictingClassGroups[id] ?? []];
  }),
);

const words = (s: string) => s.trim().split(/\s+/);

/** Properties Tailwind writes, but only beside the property its utility is for. */
const WRITTEN_BESIDE = words(`
  WebkitBoxOrient clipPath borderBlockEndStyle borderBlockStartStyle borderBlockStyle
  borderBottomStyle borderInlineEndStyle borderInlineStartStyle borderInlineStyle borderLeftStyle
  borderRightStyle borderTopStyle
`);

/**
 * Properties with no tailwind-merge group: no Tailwind utility sets them, or the one that
 * does sets more than the property (`columns-3` sets columnWidth too), or Tailwind writes
 * them only beside another property. A mod that sets one removes nothing for it.
 */
const NO_GROUP = [
  ...WRITTEN_BESIDE,
  // Standard properties.
  ...words(`
  alignTracks alignmentBaseline all anchorName anchorScope animationComposition animationDelay
  animationDirection animationDuration animationFillMode animationIterationCount animationName
  animationPlayState animationRange animationRangeEnd animationRangeStart animationTimeline
  animationTimingFunction animationTrigger backgroundPositionX backgroundPositionY baselineShift
  baselineSource borderImage borderImageOutset borderImageRepeat borderImageSlice
  borderImageSource borderImageWidth borderShape caretAnimation caretShape clip clipRule
  colorAdjust colorInterpolation colorInterpolationFilters colorRendering columnCount columnFill
  columnHeight columnRule columnRuleColor columnRuleStyle columnRuleWidth columnSpan columnWidth
  columnWrap containIntrinsicBlockSize containIntrinsicHeight containIntrinsicInlineSize
  containIntrinsicSize containIntrinsicWidth contentVisibility cornerBlockEndShape
  cornerBlockStartShape cornerBottomLeftShape cornerBottomRightShape cornerBottomShape
  cornerEndEndShape cornerEndStartShape cornerInlineEndShape cornerInlineStartShape
  cornerLeftShape cornerRightShape cornerShape cornerStartEndShape cornerStartStartShape
  cornerTopLeftShape cornerTopRightShape cornerTopShape counterIncrement counterReset counterSet
  cx cy d direction dominantBaseline dynamicRangeLimit emptyCells fillOpacity fillRule
  flexLineCount floodColor floodOpacity fontKerning fontLanguageOverride fontOpticalSizing
  fontPalette fontSizeAdjust fontSmooth fontSynthesis fontSynthesisPosition
  fontSynthesisSmallCaps fontSynthesisStyle fontSynthesisWeight fontVariantAlternates
  fontVariantCaps fontVariantEastAsian fontVariantEmoji fontVariantLigatures fontVariantPosition
  fontVariationSettings frameSizing glyphOrientationVertical gridTemplateAreas hangingPunctuation
  hyphenateCharacter hyphenateLimitChars imageOrientation imageRendering imageResolution
  initialLetter initialLetterAlign interactivity interestDelay interestDelayEnd
  interestDelayStart interpolateSize justifyTracks lightingColor lineBreak lineHeightStep
  linkParameters marginTrim marker markerEnd markerMid markerStart maskBorder maskBorderMode
  maskBorderOutset maskBorderRepeat maskBorderSlice maskBorderSource maskBorderWidth
  masonryAutoFlow mathDepth mathShift mathStyle maxLines motion motionDistance motionPath
  motionRotation objectViewBox offset offsetAnchor offsetDistance offsetPath offsetPosition
  offsetRotate offsetRotation orphans overflowAnchor overflowBlock overflowClipBox
  overflowClipMargin overflowInline overlay overscrollBehaviorBlock overscrollBehaviorInline page
  paintOrder pathLength positionAnchor positionArea positionTry positionTryFallbacks
  positionTryOrder positionVisibility printColorAdjust quotes r readingFlow readingOrder
  rubyAlign rubyMerge rubyOverhang rubyPosition rx ry scrollAxisLock scrollInitialTarget
  scrollMarkerGroup scrollSnapMargin scrollSnapMarginBottom scrollSnapMarginLeft
  scrollSnapMarginRight scrollSnapMarginTop scrollTargetGroup scrollTimeline scrollTimelineAxis
  scrollTimelineName shapeImageThreshold shapeMargin shapeOutside shapeRendering speakAs
  stopColor stopOpacity strokeColor strokeDasharray strokeDashoffset strokeLinecap strokeLinejoin
  strokeMiterlimit strokeOpacity textAlignLast textAnchor textAutospace textBox textBoxEdge
  textBoxTrim textCombineUpright textDecorationInset textDecorationSkipInk textEmphasis
  textEmphasisColor textEmphasisPosition textEmphasisStyle textFit textJustify textOrientation
  textRendering textSizeAdjust textSpacingTrim textUnderlinePosition textWrapMode textWrapStyle
  timelineScope timelineTrigger timelineTriggerActivationRange timelineTriggerActivationRangeEnd
  timelineTriggerActivationRangeStart timelineTriggerActiveRange timelineTriggerActiveRangeEnd
  timelineTriggerActiveRangeStart timelineTriggerName timelineTriggerSource triggerScope
  unicodeBidi vectorEffect viewTimeline viewTimelineAxis viewTimelineInset viewTimelineName
  viewTransitionClass viewTransitionName viewTransitionScope whiteSpaceCollapse widows windowDrag
  wordSpacing writingMode x y
  `),
  // Obsolete names.
  ...words(`
  KhtmlBoxAlign KhtmlBoxDirection KhtmlBoxFlex KhtmlBoxFlexGroup KhtmlBoxLines
  KhtmlBoxOrdinalGroup KhtmlBoxOrient KhtmlBoxPack KhtmlLineBreak KhtmlOpacity KhtmlUserSelect
  MozBackgroundClip MozBackgroundOrigin MozBackgroundSize MozBorderRadius
  MozBorderRadiusBottomleft MozBorderRadiusBottomright MozBorderRadiusTopleft
  MozBorderRadiusTopright MozBoxAlign MozBoxDirection MozBoxFlex MozBoxOrdinalGroup MozBoxOrient
  MozBoxPack MozBoxShadow MozColumnCount MozColumnFill MozFloatEdge MozForceBrokenImageIcon
  MozOpacity MozOutline MozOutlineColor MozOutlineStyle MozOutlineWidth MozTextAlignLast
  MozTextDecorationColor MozTextDecorationLine MozTextDecorationStyle MozTransitionDelay
  MozTransitionDuration MozTransitionProperty MozTransitionTimingFunction MozUserInput OAnimation
  OAnimationDelay OAnimationDirection OAnimationDuration OAnimationFillMode
  OAnimationIterationCount OAnimationName OAnimationPlayState OAnimationTimingFunction
  OBackgroundSize OBorderImage OObjectFit OObjectPosition OTabSize OTextOverflow OTransform
  OTransformOrigin OTransition OTransitionDelay OTransitionDuration OTransitionProperty
  OTransitionTimingFunction WebkitBoxAlign WebkitBoxDirection WebkitBoxFlex WebkitBoxFlexGroup
  WebkitBoxLines WebkitBoxOrdinalGroup WebkitBoxPack WebkitTextDecorationSkip boxAlign
  boxDirection boxFlex boxFlexGroup boxLines boxOrdinalGroup boxOrient boxPack gridColumnGap
  gridGap gridRowGap imeMode insetArea msImeMode offsetBlock offsetBlockEnd offsetBlockStart
  offsetInline offsetInlineEnd offsetInlineStart pageBreakAfter pageBreakBefore pageBreakInside
  positionTryOptions scrollSnapCoordinate scrollSnapDestination scrollSnapPointsX
  scrollSnapPointsY scrollSnapTypeX scrollSnapTypeY textDecorationSkip
  `),
  // Vendor-prefixed: a mod sets the standard property.
  ...words(`
  MozAnimation MozAnimationDelay MozAnimationDirection MozAnimationDuration MozAnimationFillMode
  MozAnimationIterationCount MozAnimationName MozAnimationPlayState MozAnimationTimingFunction
  MozAppearance MozBackfaceVisibility MozBinding MozBorderBottomColors MozBorderEndColor
  MozBorderEndStyle MozBorderEndWidth MozBorderImage MozBorderLeftColors MozBorderRightColors
  MozBorderStartColor MozBorderStartStyle MozBorderTopColors MozBoxSizing MozColumnRule
  MozColumnRuleColor MozColumnRuleStyle MozColumnRuleWidth MozColumnWidth MozColumns
  MozContextProperties MozFontFeatureSettings MozFontLanguageOverride MozHyphens MozMarginEnd
  MozMarginStart MozOrient MozOutlineRadius MozOutlineRadiusBottomleft
  MozOutlineRadiusBottomright MozOutlineRadiusTopleft MozOutlineRadiusTopright MozPaddingEnd
  MozPaddingStart MozPerspective MozPerspectiveOrigin MozStackSizing MozTabSize MozTextBlink
  MozTextSizeAdjust MozTransform MozTransformOrigin MozTransformStyle MozTransition MozUserFocus
  MozUserModify MozUserSelect MozWindowDragging MozWindowShadow WebkitAlignContent
  WebkitAlignItems WebkitAlignSelf WebkitAnimation WebkitAnimationDelay WebkitAnimationDirection
  WebkitAnimationDuration WebkitAnimationFillMode WebkitAnimationIterationCount
  WebkitAnimationName WebkitAnimationPlayState WebkitAnimationTimingFunction WebkitAppearance
  WebkitBackfaceVisibility WebkitBackgroundClip WebkitBackgroundOrigin WebkitBackgroundSize
  WebkitBorderAfter WebkitBorderAfterColor WebkitBorderAfterStyle WebkitBorderAfterWidth
  WebkitBorderBefore WebkitBorderBeforeColor WebkitBorderBeforeStyle WebkitBorderBeforeWidth
  WebkitBorderBottomLeftRadius WebkitBorderBottomRightRadius WebkitBorderEnd WebkitBorderEndColor
  WebkitBorderEndStyle WebkitBorderEndWidth WebkitBorderImage WebkitBorderImageSlice
  WebkitBorderRadius WebkitBorderStart WebkitBorderStartColor WebkitBorderStartStyle
  WebkitBorderStartWidth WebkitBorderTopLeftRadius WebkitBorderTopRightRadius WebkitBoxReflect
  WebkitBoxShadow WebkitBoxSizing WebkitClipPath WebkitColumnCount WebkitColumnFill
  WebkitColumnRule WebkitColumnRuleColor WebkitColumnRuleStyle WebkitColumnRuleWidth
  WebkitColumnSpan WebkitColumnWidth WebkitColumns WebkitFilter WebkitFlex WebkitFlexBasis
  WebkitFlexDirection WebkitFlexFlow WebkitFlexGrow WebkitFlexShrink WebkitFlexWrap
  WebkitFontFeatureSettings WebkitFontKerning WebkitFontVariantLigatures WebkitHyphenateCharacter
  WebkitInitialLetter WebkitJustifyContent WebkitLineBreak WebkitLogicalHeight WebkitLogicalWidth
  WebkitMarginAfter WebkitMarginBefore WebkitMarginEnd WebkitMarginStart WebkitMask
  WebkitMaskAttachment WebkitMaskBoxImage WebkitMaskBoxImageOutset WebkitMaskBoxImageRepeat
  WebkitMaskBoxImageSlice WebkitMaskBoxImageSource WebkitMaskBoxImageWidth WebkitMaskClip
  WebkitMaskComposite WebkitMaskImage WebkitMaskOrigin WebkitMaskPosition WebkitMaskPositionX
  WebkitMaskPositionY WebkitMaskRepeat WebkitMaskRepeatX WebkitMaskRepeatY WebkitMaskSize
  WebkitMaxInlineSize WebkitOrder WebkitOverflowScrolling WebkitPaddingEnd WebkitPaddingStart
  WebkitPerspective WebkitPerspectiveOrigin WebkitPrintColorAdjust WebkitRubyPosition
  WebkitScrollSnapType WebkitShapeMargin WebkitTapHighlightColor WebkitTextCombine
  WebkitTextDecorationColor WebkitTextDecorationLine WebkitTextDecorationStyle WebkitTextEmphasis
  WebkitTextEmphasisColor WebkitTextEmphasisPosition WebkitTextEmphasisStyle WebkitTextFillColor
  WebkitTextOrientation WebkitTextSizeAdjust WebkitTextStroke WebkitTextStrokeColor
  WebkitTextStrokeWidth WebkitTextUnderlinePosition WebkitTouchCallout WebkitTransform
  WebkitTransformOrigin WebkitTransformStyle WebkitTransition WebkitTransitionDelay
  WebkitTransitionDuration WebkitTransitionProperty WebkitTransitionTimingFunction
  WebkitUserModify WebkitWritingMode msAccelerator msBlockProgression msContentZoomChaining
  msContentZoomLimit msContentZoomLimitMax msContentZoomLimitMin msContentZoomSnap
  msContentZoomSnapPoints msContentZoomSnapType msContentZooming msFilter msFlex msFlexDirection
  msFlexPositive msFlowFrom msFlowInto msGridColumns msGridRows msHighContrastAdjust
  msHyphenateLimitChars msHyphenateLimitLines msHyphenateLimitZone msHyphens msImeAlign
  msLineBreak msOrder msOverflowStyle msOverflowX msOverflowY msScrollChaining msScrollLimit
  msScrollLimitXMax msScrollLimitXMin msScrollLimitYMax msScrollLimitYMin msScrollRails
  msScrollSnapPointsX msScrollSnapPointsY msScrollSnapType msScrollSnapX msScrollSnapY
  msScrollTranslation msScrollbarArrowColor msScrollbarBaseColor
  msScrollbarDarkshadowColor msScrollbarFaceColor msScrollbarHighlightColor
  msScrollbarShadowColor msScrollbarTrackColor msTextAutospace msTextCombineHorizontal
  msTextOverflow msTouchAction msTouchSelect msTransform msTransformOrigin msTransition
  msTransitionDelay msTransitionDuration msTransitionProperty msTransitionTimingFunction
  msUserSelect msWordBreak msWrapFlow msWrapMargin msWrapThrough msWritingMode
  `),
];

describe("every property a mod can set", () => {
  test("removes Tailwind classes, or is listed without a group", () => {
    const unmapped = PROPS.filter((p) => !groupsOf.get(p)!.length);
    expect(unmapped.sort()).toEqual([...NO_GROUP].sort());
  });

  test("removes only groups tailwind-merge has", () => {
    const known = new Set(Object.keys(getDefaultConfig().classGroups));
    const groups = new Set([...groupsOf.values()].flat());
    expect([...groups].filter((g) => !known.has(g))).toEqual([]);
  });

  test("has a group if Tailwind writes it, unless Tailwind writes it beside another", async () => {
    const entry = require.resolve("tailwindcss/index.css");
    const tailwind = await __unstable__loadDesignSystem('@import "tailwindcss";', {
      base: path.dirname(entry),
      loadStylesheet: async () => ({
        path: entry,
        base: path.dirname(entry),
        content: readFileSync(entry, "utf8"),
      }),
    });
    const classes = tailwind.getClassList().map(([name]) => name);
    const written = new Set<string>();
    for (const css of tailwind.candidatesToCss(classes)) {
      for (const m of (css ?? "").matchAll(/^\s*(-?[a-z][a-z-]*)\s*:/gm)) {
        written.add(m[1]!.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()));
      }
    }
    const ungrouped = [...written].filter((p) => groupsOf.get(p)?.length === 0);
    expect(ungrouped.sort()).toEqual([...WRITTEN_BESIDE].sort());
  }, 30_000);
});
