import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { FONTS, SPACING } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { AiLoadingPulse } from './AiLoadingPulse';

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  hint?: string;
  /** Buttons under the copy (retry, keep exploring…). */
  children?: React.ReactNode;
}

/** Full-screen "AI is working / loading your plan" state shared by plan screens. */
export const PlanLoadingState: React.FC<Props> = ({ icon, title, message, hint, children }) => {
  const colors = useThemeColors();
  return (
    <View style={s.center} accessibilityLiveRegion="polite">
      <AiLoadingPulse icon={icon} size={48} />
      <Text style={[s.title, { color: colors.text }]}>{title}</Text>
      <Text style={[s.message, { color: colors.textSecondary }]}>{message}</Text>
      {hint ? <Text style={[s.hint, { color: colors.textMuted }]}>{hint}</Text> : null}
      {children}
    </View>
  );
};

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.lg, gap: SPACING.md },
  title: { fontSize: 18, fontFamily: FONTS.bodyExtra, textAlign: 'center' },
  message: { fontSize: 13.5, textAlign: 'center', lineHeight: 20 },
  hint: { fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
});
