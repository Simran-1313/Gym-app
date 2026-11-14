import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DURATION, SCRIM_ENTER, SCRIM_EXIT, SHEET_ENTER, SHEET_EXIT } from '../../config/motion';
import { SHEET, TYPOGRAPHY } from '../../config/theme';
import { useAuth } from '../../context/AuthContext';
import { useThemeColors } from '../../hooks/useThemeColors';

interface Props {
  visible: boolean;
  /** Backdrop tap, Android back, and any close control call this. */
  onClose: () => void;
  /** False while work is in flight: the sheet ignores backdrop / back. */
  dismissible?: boolean;
  /**
   * Render inside the parent instead of in a Modal. Only for a sheet that
   * already lives inside another Modal (e.g. Edit Profile's photo sheet) —
   * everywhere else the Modal is what keeps the sheet above the tab bar.
   */
  inline?: boolean;
  title?: string;
  message?: string;
  /** Replaces the title/message block (e.g. an avatar + text header). */
  header?: React.ReactNode;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * The one bottom-sheet host. Every drawer in the app goes through here so
 * they share layering, motion, safe-area and dismissal behaviour.
 *
 * Layering: screens render *under* the floating tab bar (the tab navigator
 * draws its bar after the screen), so a sheet positioned absolutely inside a
 * tab screen ends up behind it. Presenting in a transparent Modal puts the
 * sheet in its own native window above all navigation chrome, blocks touches
 * to the screen behind, and routes Android back to `onClose`.
 *
 * The Modal stays mounted for the exit animation, then unmounts.
 */
export const BottomSheet: React.FC<Props> = ({
  visible,
  onClose,
  dismissible = true,
  inline = false,
  title,
  message,
  header,
  children,
  style,
  accessibilityLabel,
}) => {
  const { theme } = useAuth();
  const isDark = theme === 'dark';
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();

  // Modal mode: keep the Modal up until the exit animation has finished
  // (immediately under Reduce Motion, where the exit doesn't animate).
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      return undefined;
    }
    let cancelled = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduced) => {
        if (cancelled) return;
        t = setTimeout(() => setMounted(false), reduced ? 0 : DURATION.sheetOut + 40);
      });
    return () => {
      cancelled = true;
      if (t) clearTimeout(t);
    };
  }, [visible]);

  // Inline mode needs no BackHandler of its own: it only lives inside another
  // Modal, whose onRequestClose receives Android back (the parent closes this
  // sheet first — see EditProfileSheet.requestClose).

  const requestClose = () => {
    if (dismissible) onClose();
  };

  const body = visible ? (
    <View style={s.host} pointerEvents="box-none">
      <Animated.View entering={SCRIM_ENTER} exiting={SCRIM_EXIT} style={StyleSheet.absoluteFill}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? SHEET.scrimDark : SHEET.scrimLight }]}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
      </Animated.View>

      <Animated.View
        entering={SHEET_ENTER}
        exiting={SHEET_EXIT}
        accessibilityViewIsModal
        accessibilityLabel={accessibilityLabel ?? title}
        style={[
          s.sheet,
          {
            backgroundColor: colors.overlay,
            borderColor: colors.overlayBorder,
            paddingBottom: insets.bottom + SHEET.paddingBottom,
          },
          style,
        ]}
      >
        <View style={[s.handle, { backgroundColor: colors.overlayBorder }]} />
        {header ??
          (title ? (
            <View style={s.titleBlock}>
              <Text style={[s.title, { color: colors.text }]} accessibilityRole="header">
                {title}
              </Text>
              {message ? <Text style={[s.message, { color: colors.textMuted }]}>{message}</Text> : null}
            </View>
          ) : null)}
        {/* Tall content (large text, small phones, keyboard up) scrolls
            instead of pushing the actions off the bottom edge. */}
        <ScrollView
          style={s.scroll}
          bounces={false}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  ) : null;

  if (inline) return body;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={requestClose}
    >
      {/* A translucent-status-bar Modal doesn't resize for the keyboard on
          Android, so both platforms avoid it here. */}
      <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {body}
      </KeyboardAvoidingView>
    </Modal>
  );
};

const s = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  host: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end', zIndex: 100 },
  sheet: {
    width: '100%',
    maxHeight: SHEET.maxHeight,
    borderTopLeftRadius: SHEET.radius,
    borderTopRightRadius: SHEET.radius,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: SHEET.paddingX,
    paddingTop: SHEET.paddingTop,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: -12 },
    elevation: 24,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 6,
    marginBottom: 16,
  },
  titleBlock: { marginBottom: 18, gap: 4 },
  title: TYPOGRAPHY.sheetTitle,
  message: TYPOGRAPHY.bodySm,
});
