import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ICON, SPACING, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { GlassCard } from './GlassCard';

export interface StatItem {
  value: string;
  label: string;
  /** Optional glyph above the value (plan summaries). */
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
}

/**
 * A card of 2–4 headline numbers separated by hairlines ("3 This week ·
 * 4h Active time · 6 Day streak"). Used by Check-ins, Challenges, the
 * workout plan summary — one recipe so the numbers read the same everywhere.
 */
export const StatRow: React.FC<{ items: StatItem[]; style?: StyleProp<ViewStyle> }> = ({ items, style }) => {
  const colors = useThemeColors();
  return (
    <GlassCard style={style} innerStyle={s.row}>
      {items.map((it, i) => (
        <React.Fragment key={it.label}>
          {i > 0 ? <View style={[s.divider, { backgroundColor: colors.cardBorder }]} /> : null}
          <View style={s.stat} accessible accessibilityLabel={`${it.value} ${it.label}`}>
            {it.icon ? <Ionicons name={it.icon} size={ICON.sm} color={it.iconColor ?? colors.primary} /> : null}
            <Text style={[s.value, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {it.value}
            </Text>
            <Text style={[s.label, { color: colors.textMuted }]} numberOfLines={1}>
              {it.label}
            </Text>
          </View>
        </React.Fragment>
      ))}
    </GlassCard>
  );
};

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACING.md },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  value: { ...TYPOGRAPHY.metric, fontSize: 24, lineHeight: 30, fontVariant: ['tabular-nums'] },
  label: TYPOGRAPHY.caption,
  divider: { width: StyleSheet.hairlineWidth, height: 30 },
});
