import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { AnimatedButton } from '../ui/AnimatedButton';
import { BottomSheet } from '../ui/BottomSheet';
import { FitnessAvatar } from '../ui/FitnessAvatar';
import { ICON, INPUT, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';

interface Props {
  visible: boolean;
  name?: string | null;
  uri?: string | null;
  onChoose: () => void;
  onRemove: () => void;
  onClose: () => void;
}

/**
 * Photo actions for Edit Profile, in the same bottom-sheet language as
 * GlassOverlay (BottomSheet: scrim, overlay surface, grab handle, timed
 * slide up) instead of the system alert, which read as a different app.
 * Renders inside the Edit Profile modal, so it uses BottomSheet's inline
 * mode rather than opening a Modal of its own.
 */
export const PhotoActionSheet: React.FC<Props> = ({ visible, name, uri, onChoose, onRemove, onClose }) => {
  const colors = useThemeColors();

  const run = (fn: () => void) => () => {
    Haptics.selectionAsync().catch(() => {});
    onClose();
    fn();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      inline
      accessibilityLabel="Profile photo"
      header={
        <View style={s.header}>
          <FitnessAvatar name={name} uri={uri} size={48} />
          <View style={s.headerText}>
            <Text style={[s.title, { color: colors.text }]}>Profile Photo</Text>
            <Text style={[s.sub, { color: colors.textMuted }]}>
              {uri ? 'Shown on your profile, in chat and to your trainer.' : 'Add a photo so your trainer knows it’s you.'}
            </Text>
          </View>
        </View>
      }
    >
      <View style={[s.group, { backgroundColor: colors.inset, borderColor: colors.cardBorder }]}>
        <ActionRow
          icon="images-outline"
          label={uri ? 'Choose New Photo' : 'Choose from Library'}
          color={colors.text}
          iconColor={colors.primary}
          onPress={run(onChoose)}
        />
        {uri ? (
          <ActionRow
            icon="trash-outline"
            label="Remove Photo"
            color={colors.danger}
            iconColor={colors.danger}
            onPress={run(onRemove)}
            divider={colors.cardBorder}
          />
        ) : null}
      </View>

      <AnimatedButton label="Cancel" variant="ghost" onPress={onClose} />
    </BottomSheet>
  );
};

const ActionRow: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  iconColor: string;
  onPress: () => void;
  divider?: string;
}> = ({ icon, label, color, iconColor, onPress, divider }) => {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        s.row,
        divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: divider },
        pressed && { backgroundColor: colors.cardPressed },
      ]}
    >
      <View style={[s.rowIcon, { backgroundColor: `${iconColor}1F` }]}>
        <Ionicons name={icon} size={ICON.sm} color={iconColor} />
      </View>
      <Text style={[s.rowLabel, { color }]}>{label}</Text>
    </Pressable>
  );
};

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md - 4, marginBottom: SPACING.md + 2 },
  headerText: { flex: 1 },
  title: { ...TYPOGRAPHY.sheetTitle, marginBottom: 2 },
  sub: TYPOGRAPHY.bodySm,
  group: { borderRadius: RADIUS.md, borderWidth: 1, overflow: 'hidden', marginBottom: SPACING.sm + 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md - 4, paddingHorizontal: SPACING.md - 2, height: INPUT.height },
  rowIcon: { width: 30, height: 30, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center' },
  rowLabel: TYPOGRAPHY.cardTitle,
});
