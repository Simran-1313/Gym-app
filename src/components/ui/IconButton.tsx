import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { FONTS, ICON, INPUT, MOTION, RADIUS, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  /** Required: an icon-only control must say what it does. */
  accessibilityLabel: string;
  onPress: () => void;
  /** `plain`: glyph only. `tonal`: glyph on a soft round surface (header actions, steppers). */
  variant?: 'plain' | 'tonal';
  size?: keyof typeof ICON;
  color?: string;
  disabled?: boolean;
  /** Unread count: a dot, or the number when `badgeCount` is set. */
  badge?: number;
  badgeCount?: boolean;
  /** Face colours for screens with their own chrome (composer buttons, header bell). */
  background?: string;
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Icon-only button with a guaranteed 44pt target, an accessibility label,
 * and the same press scale as every other pressable.
 */
export const IconButton: React.FC<Props> = ({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'plain',
  size = 'md',
  color,
  disabled,
  badge,
  badgeCount,
  background,
  borderColor,
  style,
}) => {
  const colors = useThemeColors();
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const label = badge ? `${accessibilityLabel}, ${badge} unread` : accessibilityLabel;

  return (
    <AnimatedPressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      onPressIn={() => {
        scale.value = withSpring(0.9, MOTION.pressSmall);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, MOTION.pressSmall);
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={[s.target, anim, disabled && s.disabled, style]}
    >
      <View
        style={[
          s.face,
          variant === 'tonal' && { backgroundColor: colors.surface, borderColor: colors.surfaceBorder, borderWidth: 1 },
          background != null && { backgroundColor: background },
          borderColor != null && { borderColor, borderWidth: 1 },
        ]}
      >
        <Ionicons name={icon} size={ICON[size]} color={color ?? colors.text} />
      </View>
      {badge ? (
        badgeCount ? (
          <View style={[s.countBadge, { backgroundColor: colors.danger, borderColor: colors.background }]}>
            <Text style={[s.countText, { color: colors.white }]} numberOfLines={1}>
              {badge > 99 ? '99+' : badge}
            </Text>
          </View>
        ) : (
          <View style={[s.badge, { backgroundColor: colors.danger, borderColor: colors.background }]} />
        )
      ) : null}
    </AnimatedPressable>
  );
};

const s = StyleSheet.create({
  target: {
    width: INPUT.hitTarget,
    height: INPUT.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  face: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  countBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { ...TYPOGRAPHY.micro, fontSize: 10, lineHeight: 12, fontFamily: FONTS.bodyBold, letterSpacing: 0 },
  disabled: { opacity: 0.45 },
});
