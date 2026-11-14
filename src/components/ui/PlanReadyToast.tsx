import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInUp, FadeOutUp, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONTS, ICON, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { DURATION, EASING } from '../../config/motion';
import { SCREEN_HEADER_HEIGHT } from './ScreenHeader';
import { useThemeColors } from '../../hooks/useThemeColors';
import { usePlans } from '../../context/PlansContext';

const AUTO_DISMISS_MS = 6000;
/** Screen-reader users need time to reach and act on it. */
const AUTO_DISMISS_SR_MS = 15000;

interface Props {
  /** Name of the focused route, so the toast stays quiet on the plan screen itself. */
  currentRoute: string | undefined;
  /** Opens the plan screen, or null when it can't be reached from here. */
  onOpen: ((type: 'DIET' | 'WORKOUT') => void) | null;
}

/**
 * "Your plan is ready" — the counterpart to generating plans in the
 * background. Shown only when the member isn't already looking at the plan.
 */
export const PlanReadyToast: React.FC<Props> = ({ currentRoute, onOpen }) => {
  const { readyNotice, dismissReadyNotice } = usePlans();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [screenReader, setScreenReader] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => sub.remove();
  }, []);

  const screenFor = readyNotice?.type === 'WORKOUT' ? 'WorkoutPlan' : 'DietPlan';
  const onPlanScreen = currentRoute === screenFor;

  useEffect(() => {
    if (!readyNotice) return;
    if (onPlanScreen) {
      dismissReadyNotice();
      return;
    }
    const t = setTimeout(dismissReadyNotice, screenReader ? AUTO_DISMISS_SR_MS : AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [readyNotice, onPlanScreen, dismissReadyNotice, screenReader]);

  if (!readyNotice || onPlanScreen) return null;

  const label = readyNotice.type === 'WORKOUT' ? 'Your workout plan is ready' : 'Your diet plan is ready';

  return (
    // Below the header row, so it never covers a back button, title or header action.
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + SCREEN_HEADER_HEIGHT + SPACING.sm }]}>
      <Animated.View
        entering={FadeInUp.duration(DURATION.base).easing(EASING.enter).reduceMotion(ReduceMotion.System)}
        exiting={FadeOutUp.duration(DURATION.sheetOut).reduceMotion(ReduceMotion.System)}
        accessibilityLiveRegion="polite"
      >
        <Pressable
          onPress={() => {
            dismissReadyNotice();
            onOpen?.(readyNotice.type);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${label}. ${onOpen ? 'Open it.' : ''}`}
          style={[styles.toast, { backgroundColor: colors.overlay, borderColor: colors.overlayBorder }]}
        >
          <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="sparkles" size={ICON.sm} color={colors.primary} />
          </View>
          <Text style={[styles.text, { color: colors.text }]}>{label}</Text>
          {onOpen ? <Text style={[styles.action, { color: colors.primary }]}>View</Text> : null}
        </Pressable>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: SPACING.gutter, right: SPACING.gutter, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingLeft: SPACING.sm + 2,
    paddingRight: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    minHeight: 48,
  },
  icon: { width: 28, height: 28, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center' },
  text: { ...TYPOGRAPHY.cardTitle, fontSize: 14, flexShrink: 1 },
  action: { ...TYPOGRAPHY.cardTitle, fontSize: 14, fontFamily: FONTS.bodyBold },
});
