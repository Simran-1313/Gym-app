import React from 'react';
import { StyleSheet, Text, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { FONT_SIZE, FONTS, ICON, MOTION, RADIUS, SPACING } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useAuth } from '../../context/AuthContext';
import { shade } from '../../utils/color';

interface Props {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  index?: number;
  /** Optional leading glyph (workout type, category). */
  icon?: keyof typeof Ionicons.glyphMap;
  /**
   * A screen's own chip colours, kept exactly while sharing size, press,
   * haptics and accessibility. With a palette the chip is flat (no gradient).
   */
  palette?: ChipPalette;
}

export interface ChipPalette {
  selectedBg: string;
  selectedBorder?: string;
  selectedText: string;
  selectedIcon?: string;
  idleBg: string;
  idleBorder?: string;
  idleText: string;
  idleIcon?: string;
  /** Defaults to a pill. */
  radius?: number;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const AnimatedChip: React.FC<Props> = ({
  label,
  selected,
  onPress,
  disabled,
  index = 0,
  icon,
  palette,
}) => {
  const { theme } = useAuth();
  const isDark = theme === 'dark';
  const colors = useThemeColors();
  const onPrimary = '#FFFFFF';

  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePress = () => {
    Haptics.selectionAsync().catch(() => {});
    onPress();
  };

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={() => {
        scale.value = withSpring(0.96, MOTION.pressSmall);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, MOTION.pressSmall);
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: Boolean(disabled) }}
      style={[animStyle, styles.chipOuter, palette?.radius != null && { borderRadius: palette.radius }, disabled && styles.disabled]}
    >
      {palette ? (
        <View
          style={[
            styles.chipOutline,
            {
              borderRadius: palette.radius ?? RADIUS.full,
              backgroundColor: selected ? palette.selectedBg : palette.idleBg,
              borderColor: (selected ? palette.selectedBorder : palette.idleBorder) ?? 'transparent',
            },
          ]}
        >
          <View style={styles.row}>
            {icon ? (
              <Ionicons
                name={icon}
                size={ICON.sm}
                color={selected ? palette.selectedIcon ?? palette.selectedText : palette.idleIcon ?? palette.idleText}
              />
            ) : null}
            <Text style={[selected ? styles.textSelected : styles.text, { color: selected ? palette.selectedText : palette.idleText }]}>
              {label}
            </Text>
          </View>
        </View>
      ) : selected ? (
        <LinearGradient
          colors={[colors.primarySolid, shade(colors.primarySolid, -0.18)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.chipInner}
        >
          <View style={styles.row}>
            {icon ? <Ionicons name={icon} size={ICON.sm} color={onPrimary} /> : null}
            <Text style={[styles.textSelected, { color: onPrimary }]}>{label}</Text>
          </View>
        </LinearGradient>
      ) : (
        <Animated.View style={[styles.chipOutline, {
          borderColor: colors.surfaceBorder,
          backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
        }]}>
          <View style={styles.row}>
            {icon ? <Ionicons name={icon} size={ICON.sm} color={colors.textSecondary} /> : null}
            <Text style={[styles.text, { color: colors.textSecondary }]}>{label}</Text>
          </View>
        </Animated.View>
      )}
    </AnimatedPressable>
  );
};

const styles = StyleSheet.create({
  chipOuter: { borderRadius: RADIUS.full, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs + 2 },
  // 44pt is the smallest comfortable touch target; the old 8pt padding left
  // these at ~34 and they were easy to miss.
  chipInner: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: 10,
    borderRadius: RADIUS.full,
  },
  chipOutline: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: 10,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  text: { fontSize: FONT_SIZE.sm, fontFamily: FONTS.bodyMedium },
  textSelected: { fontSize: FONT_SIZE.sm, fontFamily: FONTS.bodyBold },
  disabled: { opacity: 0.5 },
});
