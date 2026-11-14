import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ICON, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';

export type PillTone = 'neutral' | 'muted' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

interface Props {
  label: string;
  tone?: PillTone;
  /** A leading dot (live / in progress) — or pass `icon` instead. */
  dot?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  /** A screen's own hue (e.g. a metric tint) instead of a tone. */
  color?: string;
  /** Override the wash behind the text (keeps a screen's existing strength). */
  wash?: string;
  /** Solid fill with white text (status that must read from across the room). */
  solid?: boolean;
  /** Uppercase, letter-spaced label (badges such as "BOOKED"). */
  caps?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * The one small status label: "In progress", "Booked", "Expired", "3 left".
 * Tinted wash + same-hue text, so tone is carried by colour *and* words.
 */
export const StatusPill: React.FC<Props> = ({ label, tone = 'neutral', dot, icon, color, wash: washProp, solid, caps, style }) => {
  const colors = useThemeColors();
  const toneHue =
    tone === 'neutral'
      ? colors.textSecondary
      : tone === 'muted'
        ? colors.textMuted
      : tone === 'primary'
        ? colors.primary
        : tone === 'info'
          ? colors.info
          : colors[tone];
  const hue = color ?? toneHue;
  const wash = washProp ?? (solid ? hue : tone === 'neutral' ? colors.inset : `${hue}1F`);
  const fg = solid ? colors.white : hue;

  return (
    <View style={[s.pill, { backgroundColor: wash }, style]} accessible accessibilityLabel={label}>
      {dot ? <View style={[s.dot, { backgroundColor: fg }]} /> : null}
      {icon ? <Ionicons name={icon} size={ICON.xs - 1} color={fg} /> : null}
      <Text style={[s.text, caps && s.caps, { color: fg }]} numberOfLines={1}>
        {caps ? label.toUpperCase() : label}
      </Text>
    </View>
  );
};

const s = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SPACING.xs + 1,
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.sm + 1,
    borderRadius: RADIUS.full,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { ...TYPOGRAPHY.captionStrong, fontSize: 11, lineHeight: 14 },
  caps: { fontSize: 10, letterSpacing: 0.6 },
});
