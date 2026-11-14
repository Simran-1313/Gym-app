import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { SPACING, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';

interface Props {
  title: string;
  /** `eyebrow`: small uppercase group label. `heading`: a section title. */
  variant?: 'eyebrow' | 'heading';
  /** Optional trailing link ("See all", "Edit goals"). */
  actionLabel?: string;
  onAction?: () => void;
  /** Defaults to the primary colour. */
  actionColor?: string;
  style?: StyleProp<ViewStyle>;
}

/** Section titles above a group of cards/rows — one recipe for every screen. */
export const SectionLabel: React.FC<Props> = ({ title, variant = 'eyebrow', actionLabel, onAction, actionColor, style }) => {
  const colors = useThemeColors();
  const eyebrow = variant === 'eyebrow';
  return (
    <View style={[s.row, style]}>
      <Text
        style={[eyebrow ? s.eyebrow : s.heading, { color: eyebrow ? colors.textMuted : colors.text }]}
        accessibilityRole="header"
        numberOfLines={1}
      >
        {eyebrow ? title.toUpperCase() : title}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}
        >
          <Text style={[s.actionText, { color: actionColor ?? colors.primary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
    minHeight: 20,
  },
  eyebrow: { ...TYPOGRAPHY.eyebrow, flex: 1 },
  heading: { ...TYPOGRAPHY.sectionTitle, flex: 1 },
  action: { minHeight: 20, justifyContent: 'center' },
  actionText: { ...TYPOGRAPHY.label, fontFamily: TYPOGRAPHY.captionStrong.fontFamily },
});
