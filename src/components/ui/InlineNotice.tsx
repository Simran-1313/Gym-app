import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ICON, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { AiLoadingPulse } from './AiLoadingPulse';

type Tone = 'info' | 'warning' | 'error' | 'success' | 'progress';

interface Props {
  tone?: Tone;
  message: string;
  title?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Override the tone's glyph (e.g. cloud-offline for a connectivity note). */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Message colour; defaults to textSecondary. */
  textColor?: string;
  style?: StyleProp<ViewStyle>;
}

const ICONS: Record<Exclude<Tone, 'progress'>, keyof typeof Ionicons.glyphMap> = {
  info: 'information-circle',
  warning: 'warning',
  error: 'alert-circle',
  success: 'checkmark-circle',
};

/**
 * An in-flow banner: "Generating a fresh plan…", "New plan failed — Retry",
 * a form-level error. One component so every notice has the same shape,
 * spacing and action affordance.
 */
export const InlineNotice: React.FC<Props> = ({ tone = 'info', message, title, actionLabel, onAction, icon, textColor, style }) => {
  const colors = useThemeColors();
  const hue =
    tone === 'error'
      ? colors.danger
      : tone === 'warning'
        ? colors.warning
        : tone === 'success'
          ? colors.success
          : tone === 'progress'
            ? colors.primary
            : colors.info;

  return (
    <View
      style={[s.box, { backgroundColor: colors.surface, borderColor: tone === 'progress' || tone === 'info' ? colors.cardBorder : `${hue}55` }, style]}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
    >
      {tone === 'progress' && !icon ? (
        <AiLoadingPulse icon="sparkles" size={ICON.md} />
      ) : (
        <Ionicons name={icon ?? ICONS[tone === 'progress' ? 'info' : tone]} size={ICON.md} color={hue} />
      )}
      <View style={s.copy}>
        {title ? <Text style={[s.title, { color: colors.text }]}>{title}</Text> : null}
        <Text style={[s.message, { color: textColor ?? colors.textSecondary }]}>{message}</Text>
      </View>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}
        >
          <Text style={[s.actionText, { color: colors.primary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const s = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingVertical: SPACING.sm + 2,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  copy: { flex: 1, gap: 2, paddingRight: SPACING.xs },
  title: TYPOGRAPHY.captionStrong,
  message: TYPOGRAPHY.bodySm,
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: SPACING.sm, alignItems: 'center', justifyContent: 'center' },
  actionText: TYPOGRAPHY.captionStrong,
});
