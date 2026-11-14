# Clasendra design system (member app)

One rule: screens compose shared pieces; they don't define their own sizes, fonts, motion or chrome.

## Tokens: `src/config/theme.ts`

| Token | Use |
|---|---|
| `SPACING` | 4 / 8 / 16 / 24 / 32 / 48. `SPACING.gutter` (20) is the horizontal padding of **every** screen and header. |
| `RADIUS` | sm 10 · md 16 (buttons, inputs, cards' inner tiles) · lg 22 (cards) · xl 28 (tab bar) · full (pills). |
| `TYPOGRAPHY` | `display` `hero` `title` `heading` `sectionTitle` `cardTitle` `metric` `body` `bodySm` `label` `caption` `captionStrong` `eyebrow` `micro` `sheetTitle`. Every `Text` style gets a `fontFamily` (no system-font fallbacks); no half-point sizes. |
| `ICON` | xs 13 (inline with captions) · sm 16 (rows, chips) · md 18 (buttons, headers) · lg 22 (tiles) · xl 28 (empty states). |
| `INPUT`, `SEARCH`, `BUTTON`, `COMPOSER` | Control geometry: 54pt fields/buttons, 46pt search, 44pt minimum target. |
| `TAB_BAR`, `SHEET` | Floating tab bar and bottom-sheet geometry. |
| Colours | `DARK_COLORS` / `LIGHT_COLORS` via `useThemeColors()`. Never hard-code a hex in a screen. |

Bottom padding for scrolling content: `useBottomSpace('tab')` on tab roots (clears the floating bar), `useBottomSpace('screen')` everywhere else.

## Motion: `src/config/motion.ts`

- Presenting (sheets, scrims, content swaps): timed presets `SHEET_ENTER/EXIT`, `SCRIM_ENTER/EXIT`, `CONTENT_ENTER/EXIT`, `ITEM_ENTER`, built from `DURATION` and `EASING`. **Drawers never spring.**
- Direct manipulation (press, toggle): `withSpring(v, MOTION.press | pressSmall | settle)`; `MOTION.bouncy` only where momentum was thrown (success burst, tab icon).
- Everything follows the device's Reduce Motion setting (`ReduceMotion.System`; stack transitions fall back to a cross-fade). Classic RN `Animated.loop`s must be gated with `useReducedMotion()`.

## Components: `src/components/ui`

| Need | Component |
|---|---|
| Screen top bar | `ScreenHeader` (`default` pushed / `large` tab root) |
| Any drawer / bottom sheet | `BottomSheet` (Modal-hosted: above the tab bar, back-button aware). Confirm sheets: `GlassOverlay`. |
| Buttons | `AnimatedButton` (`primary` / `secondary` / `ghost`, `size="sm"`, `destructive`) · `IconButton` for icon-only |
| Async actions | `useAsyncAction` + `AnimatedButton status=…` (pending → slow → success / error / paused, no double submit) |
| Inputs | `GlassInput` (`label`, `error`, `hint`, `editable`) · `SearchField` |
| Selection | `AnimatedChip` (`icon`) · `SegmentedControl` · `DayTabs` |
| Cards & lists | `GlassCard` · `StatRow` · `StatusPill` · `SectionLabel` |
| Feedback | `InlineNotice` (info / warning / error / success / progress) · `PlanReadyToast` · `ConnectivityBanner` |
| Empty / error | `EmptyState` with contextual title, one-line explanation and an action only when one exists |
| Loading | `Skeleton`, `SkeletonBlock`, `SkeletonRows`, `SkeletonCards`, `SkeletonStats` in the content's own shape; `PlanLoadingState` for AI generation. Avoid full-screen spinners. |

## Errors

Show `userMessage(err, '<contextual fallback>')` (`src/utils/userMessage.ts`), never `err.message` directly: API errors already carry reviewed copy, while runtime and library text falls back to the human sentence you pass.
