import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { AnimatedButton } from './AnimatedButton';
import { BottomSheet } from './BottomSheet';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Extra content between the subtitle and the actions (progress bar, timer…). */
  children?: React.ReactNode;
  /** Hides the secondary action for sheets that only acknowledge. */
  hideCancel?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * The app's one modal: a bottom sheet, matching `.modal-sheet` in
 * docs/UI_PROTOTYPE.html, built on BottomSheet (which keeps it above the tab
 * bar and handles back / safe area / motion).
 *
 * It is deliberately not a centered dialog. On a phone the bottom edge is the
 * only part of the screen a thumb reaches comfortably, so the actions belong
 * there, and the actions stack rather than sitting side by side so neither is
 * the small target.
 */
export const GlassOverlay: React.FC<Props> = ({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
  children,
  hideCancel = false,
  style,
}) => (
  <BottomSheet
    visible={visible}
    onClose={onCancel}
    dismissible={!loading}
    title={title}
    message={message}
    style={style}
  >
    {children}

    <View style={styles.actions}>
      <AnimatedButton
        label={confirmLabel}
        variant="primary"
        destructive={destructive}
        onPress={onConfirm}
        loading={loading}
      />
      {hideCancel ? null : (
        <AnimatedButton label={cancelLabel} variant="ghost" onPress={onCancel} disabled={loading} />
      )}
    </View>
  </BottomSheet>
);

const styles = StyleSheet.create({
  actions: { gap: 10 },
});
