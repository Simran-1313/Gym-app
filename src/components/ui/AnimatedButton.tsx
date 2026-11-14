import React, { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

import { BUTTON, FONTS, ICON, MOTION, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { CONTENT_ENTER } from '../../config/motion';
import { useThemeColors } from '../../hooks/useThemeColors';
import type { ActionStatus } from '../../hooks/useAsyncAction';
import { shade, solidFillFor } from '../../utils/color';

/** White text is always the label color on a solid CTA fill — the fill
 *  itself (colors.primarySolid / a darkened danger) is what's guaranteed
 *  to carry it, rather than flipping the text color per background. */
const ON_SOLID = '#FFFFFF';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'md' | 'sm';

/** Per-state labels. Keep one verb through the flow: Save → Saving… → Saved / Not saved. */
export interface StatusLabels {
  pending?: string;
  slow?: string;
  success?: string;
  error?: string;
  paused?: string;
}

/** Default helper copy for the states that need an explanation. */
const DEFAULT_HELPER: Partial<Record<ActionStatus, string>> = {
  slow: 'Your connection is slow. We’ll keep trying, so there’s no need to tap again.',
  paused: 'You’re offline. This will continue when you reconnect.',
};

const STATUS_ICON: Partial<Record<ActionStatus, keyof typeof Ionicons.glyphMap>> = {
  success: 'checkmark-circle',
  error: 'alert-circle',
  paused: 'pause-circle',
};

interface Props {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  /** Shorthand for `status="pending"`. */
  loading?: boolean;
  /**
   * Full async state (from `useAsyncAction`). Pending/slow lock the button;
   * success/error/paused swap the icon and label; slow/error/paused add a
   * helper line underneath.
   */
  status?: ActionStatus;
  statusLabels?: StatusLabels;
  /** Error copy for the helper line (status="error"). Should say what to do next. */
  errorText?: string | null;
  /** Shown under a disabled button: exactly what's missing ("Add your name to save"). */
  disabledHint?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: React.ReactNode;
  /** Renders the primary variant in the danger color — destructive confirms (e.g. "Log Out"). */
  destructive?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /**
   * A screen's own flat colours (Log Out's danger wash, a class's Book pill),
   * kept exactly while sharing height, press, states and accessibility.
   * Overrides the variant's look; the variant still sets label weight.
   */
  palette?: { fill: string; text: string; border?: string };
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const AnimatedButton: React.FC<Props> = ({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  status: statusProp,
  statusLabels,
  errorText,
  disabledHint,
  disabled = false,
  style,
  icon,
  destructive = false,
  accessibilityLabel,
  accessibilityHint,
  palette,
}) => {
  const colors = useThemeColors();
  const status: ActionStatus = statusProp ?? (loading ? 'pending' : 'idle');
  const busy = status === 'pending' || status === 'slow';
  const isDisabled = disabled || busy;

  const scale = useSharedValue(1);
  const shakeX = useSharedValue(0);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }, { scale: scale.value }],
  }));

  // One small shake on failure — never looped; skipped under Reduce Motion.
  useEffect(() => {
    if (status !== 'error') return;
    const t = { duration: 60, reduceMotion: ReduceMotion.System };
    shakeX.value = withSequence(withTiming(-2, t), withTiming(2, t), withTiming(0, t));
  }, [status, shakeX]);

  const handlePressIn = () => {
    scale.value = withSpring(0.97, MOTION.press);
  };
  const handlePressOut = () => {
    scale.value = withSpring(1, MOTION.press);
  };
  const handlePress = () => {
    if (isDisabled) return; // no double submit
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  };

  const shownLabel =
    status === 'pending'
      ? statusLabels?.pending ?? label
      : status === 'slow'
        ? statusLabels?.slow ?? statusLabels?.pending ?? label
        : status === 'success'
          ? statusLabels?.success ?? label
          : status === 'error'
            ? statusLabels?.error ?? label
            : status === 'paused'
              ? statusLabels?.paused ?? 'Waiting for connection'
              : label;

  const helper =
    status === 'error'
      ? errorText ?? null
      : status === 'slow' || status === 'paused'
        ? DEFAULT_HELPER[status] ?? null
        : disabled && disabledHint
          ? disabledHint
          : null;

  // ── Per-variant look (unchanged colours) ──
  const fill = destructive ? solidFillFor(colors.danger) : colors.primarySolid;
  const fg =
    palette?.text ??
    (variant === 'primary' ? ON_SOLID : variant === 'secondary' ? colors.primary : colors.text);
  const labelStyle =
    variant === 'primary' ? s.primaryLabel : variant === 'secondary' ? s.secondaryLabel : s.ghostLabel;
  const height = variant === 'ghost' || size === 'sm' ? BUTTON.ghostHeight : BUTTON.height;
  const iconSize = size === 'sm' ? ICON.sm : ICON.md;

  const statusIcon = STATUS_ICON[status];
  const content = (
    <Animated.View key={status} entering={CONTENT_ENTER} style={s.row}>
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : statusIcon ? (
        <Ionicons name={statusIcon} size={iconSize} color={fg} />
      ) : (
        icon
      )}
      <Text
        style={[labelStyle, size === 'sm' && s.smLabel, { color: fg }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.4}
      >
        {shownLabel}
      </Text>
    </Animated.View>
  );

  const innerStyle = [s.btnInner, { height }, status === 'slow' && s.slow];

  const pressable = (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      // Busy buttons stay focusable (accessibilityState.busy) but ignore presses.
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? shownLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy }}
      style={[
        animStyle,
        s.btn,
        !palette && variant === 'secondary' && [s.secondaryOuter, { backgroundColor: colors.surface, borderColor: colors.primaryBorder }],
        !palette && variant === 'ghost' && [s.ghostOuter, { borderColor: colors.surfaceBorder }],
        palette && [
          variant === 'ghost' && { borderRadius: RADIUS.full },
          { backgroundColor: palette.fill },
          palette.border ? { borderWidth: 1, borderColor: palette.border } : null,
        ],
        helper ? null : style,
        disabled && s.disabled,
      ]}
    >
      {variant === 'primary' && !palette ? (
        <LinearGradient
          colors={[fill, shade(fill, -0.18)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={innerStyle}
        >
          {content}
        </LinearGradient>
      ) : (
        <View style={innerStyle}>{content}</View>
      )}
    </AnimatedPressable>
  );

  if (!helper) return pressable;

  return (
    <View style={style}>
      {pressable}
      <Text
        style={[s.helper, { color: status === 'error' ? colors.danger : colors.textMuted }]}
        accessibilityLiveRegion={status === 'error' ? 'assertive' : 'polite'}
        accessibilityRole={status === 'error' ? 'alert' : 'text'}
      >
        {helper}
      </Text>
    </View>
  );
};

const s = StyleSheet.create({
  btn: { borderRadius: RADIUS.md, overflow: 'hidden' },
  btnInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  slow: { opacity: 0.85 },

  secondaryOuter: { borderWidth: 1 },
  ghostOuter: { borderWidth: 1, borderRadius: RADIUS.full, backgroundColor: 'transparent' },

  primaryLabel: { fontSize: 16, fontFamily: FONTS.bodyBold, letterSpacing: 0.2 },
  secondaryLabel: { fontSize: 16, fontFamily: FONTS.bodySemi },
  ghostLabel: { fontSize: 14, fontFamily: FONTS.bodySemi },
  smLabel: { fontSize: 14 },
  disabled: { opacity: 0.45 },
  helper: { ...TYPOGRAPHY.caption, marginTop: SPACING.sm, textAlign: 'center' },
});
