import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SPACING, TAB_BAR } from '../config/theme';

/** Distance from the screen's bottom edge to the top of the floating tab bar. */
export const tabBarTop = (bottomInset: number): number =>
  Math.max(bottomInset, TAB_BAR.minBottom) + TAB_BAR.gap + TAB_BAR.height;

/**
 * The one source of bottom padding for scrolling content.
 *
 * - `tab`: a tab-root screen. Content scrolls under the floating bar, so the
 *   last item needs to clear the bar plus a breathing gap.
 * - `screen` (default): a pushed screen with no tab bar — safe area plus
 *   the standard end-of-content gap.
 */
export function useBottomSpace(kind: 'tab' | 'screen' = 'screen'): number {
  const insets = useSafeAreaInsets();
  return kind === 'tab' ? tabBarTop(insets.bottom) + SPACING.lg : insets.bottom + SPACING.xl;
}
