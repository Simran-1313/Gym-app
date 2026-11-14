import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FONTS, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';

/** Weekday label on the solid active tab: white, one step back from the date. */
const ON_SOLID_MUTED = 'rgba(255,255,255,0.7)';

export interface DayTab {
  key: string;
  /** Short weekday, shown uppercase on top ("Mon"). */
  day: string;
  /** Second line: a day number, a focus name, "Rest"… */
  caption: string;
  disabled?: boolean;
  /** Marks today with a dot under the caption. */
  today?: boolean;
  /** Spoken label when "Mon, 3" isn't enough ("Monday, March 3"). */
  accessibilityLabel?: string;
}

interface Props {
  tabs: DayTab[];
  activeIndex: number;
  onSelect: (index: number) => void;
  /** `soft` (default): tinted wash. `solid`: brand fill with white text. */
  activeStyle?: 'soft' | 'solid';
}

/** The weekly day strip shared by the workout and diet plans. */
export const DayTabs: React.FC<Props> = ({ tabs, activeIndex, onSelect, activeStyle = 'soft' }) => {
  const colors = useThemeColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
      {tabs.map((tab, i) => {
        const active = i === activeIndex;
        const solid = active && activeStyle === 'solid';
        return (
          <Pressable
            key={tab.key}
            onPress={() => onSelect(i)}
            disabled={tab.disabled}
            accessibilityRole="tab"
            accessibilityState={{ selected: active, disabled: tab.disabled }}
            accessibilityLabel={tab.accessibilityLabel ?? `${tab.day}, ${tab.caption}`}
            style={[
              s.tab,
              tab.disabled && s.tabDisabled,
              solid
                ? { backgroundColor: colors.primarySolid, borderColor: colors.primarySolid }
                : active
                  ? { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }
                  : { backgroundColor: colors.surface, borderColor: colors.cardBorder },
            ]}
          >
            <Text style={[s.day, { color: solid ? ON_SOLID_MUTED : active ? colors.primary : colors.textMuted }]}>{tab.day}</Text>
            <Text style={[s.caption, { color: solid ? colors.white : colors.text }]} numberOfLines={1}>
              {tab.caption}
            </Text>
            {tab.today ? <View style={[s.dot, { backgroundColor: solid ? colors.white : colors.primary }]} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
};

const s = StyleSheet.create({
  row: { gap: SPACING.sm, paddingVertical: 2 },
  tab: {
    minWidth: 56,
    minHeight: 44,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    borderWidth: 1,
  },
  tabDisabled: { opacity: 0.5 },
  day: { ...TYPOGRAPHY.micro, fontFamily: FONTS.bodyBold, textTransform: 'uppercase', letterSpacing: 0.4 },
  caption: { ...TYPOGRAPHY.cardTitle, fontSize: 14, fontFamily: FONTS.bodyExtra, marginTop: 3, maxWidth: 72 },
  dot: { width: 4, height: 4, borderRadius: 2, marginTop: 4 },
});
