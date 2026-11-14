import React, { useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useAuth } from '../../context/AuthContext';
import { changePassword } from '../../services/auth.service';
import { clearCookie } from '../../services/api';
import { INPUT, SPACING, TYPOGRAPHY } from '../../config/theme';
import { userMessage } from '../../utils/userMessage';
import { useThemeColors } from '../../hooks/useThemeColors';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassInput } from '../../components/ui/GlassInput';
import { AnimatedButton } from '../../components/ui/AnimatedButton';
import { SuccessBurst } from '../../components/ui/SuccessBurst';
import { InlineNotice } from '../../components/ui/InlineNotice';

/**
 * Ported from `#screen-change-password` in docs/UI_PROTOTYPE.html: an eyebrow
 * line and three bare `.field`s directly on the scroll — no hero logo, no
 * card wrapper, matching the equally plain in-app variant
 * (`#screen-change-password-inapp`), which this same component also serves
 * (reached from Profile once `isFirstLogin` is false).
 */
export const ChangePasswordScreen: React.FC = () => {
  const { user, logout } = useAuth();
  const colors = useThemeColors();
  const navigation = useNavigation();
  const isFirstLogin = !!user?.isFirstLogin;

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  // Stays true from a successful change until logout, so the button can't be
  // pressed again in the gap before the confirmation appears.
  const [done, setDone] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  // Errors appear after the first submit attempt, then update as you type.
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // Each field reveals independently — toggling one shouldn't expose the others.
  const [revealed, setRevealed] = useState({ current: false, next: false, confirm: false });

  const nextRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const errors = {
    current: !current ? 'Enter your current password.' : null,
    next: !next ? 'Choose a new password.' : next.length < 8 ? 'Use at least 8 characters.' : null,
    confirm: !confirm ? 'Re-enter the new password.' : confirm !== next ? 'Doesn’t match the new password.' : null,
  };
  const valid = !errors.current && !errors.next && !errors.confirm;

  const handleSubmit = async () => {
    if (loading || done) return;
    setSubmitted(true);
    setServerError(null);
    if (!valid) return;

    setLoading(true);
    try {
      await changePassword({ currentPassword: current, newPassword: next, confirmPassword: confirm });
      setDone(true);
      setShowSuccess(true);
      setTimeout(() => {
        Alert.alert('Password changed', 'Log in with your new password.', [
          {
            text: 'OK',
            onPress: async () => {
              await clearCookie();
              logout();
            },
          },
        ]);
      }, 900);
    } catch (err: unknown) {
      setServerError(userMessage(err, 'Couldn’t change your password. Check your current password and try again.'));
    } finally {
      setLoading(false);
    }
  };

  const fields = [
    {
      key: 'current' as const,
      label: 'Current password',
      value: current,
      onChange: setCurrent,
      ref: undefined,
      returnKeyType: 'next' as const,
      onSubmit: () => nextRef.current?.focus(),
      hint: undefined,
    },
    {
      key: 'next' as const,
      label: 'New password',
      value: next,
      onChange: setNext,
      ref: nextRef,
      returnKeyType: 'next' as const,
      onSubmit: () => confirmRef.current?.focus(),
      hint: 'At least 8 characters.',
    },
    {
      key: 'confirm' as const,
      label: 'Confirm new password',
      value: confirm,
      onChange: setConfirm,
      ref: confirmRef,
      returnKeyType: 'done' as const,
      onSubmit: handleSubmit,
      hint: undefined,
    },
  ];

  return (
    <AnimatedScreen>
      <ScreenHeader
        title="Change Password"
        onBack={isFirstLogin ? undefined : navigation.canGoBack() ? () => navigation.goBack() : undefined}
      />
      <SuccessBurst visible={showSuccess} />
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          {/* `.eyebrow { margin:14px 2px 18px }` — only makes sense as a forced
              first-login notice; the in-app entry already knows why it's here. */}
          {isFirstLogin ? (
            <Text style={[s.eyebrow, { color: colors.textMuted }]}>
              For your security, choose a new password before continuing
            </Text>
          ) : null}

          {fields.map(({ key, label, value, onChange, ref, returnKeyType, onSubmit, hint }, i) => (
            <Animated.View key={key} entering={FadeIn.delay(i * 80).duration(300)}>
              <GlassInput
                ref={ref}
                label={label}
                value={value}
                onChangeText={(t) => {
                  onChange(t);
                  if (serverError) setServerError(null);
                }}
                error={submitted ? errors[key] : null}
                hint={hint}
                returnKeyType={returnKeyType}
                onSubmitEditing={onSubmit}
                blurOnSubmit={returnKeyType === 'done'}
                secureTextEntry={!revealed[key]}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType={key === 'current' ? 'password' : 'newPassword'}
                editable={!loading && !done}
                leftIcon={<Ionicons name="lock-closed-outline" size={INPUT.iconSize} color={colors.textFaint} />}
                rightIcon={
                  <Pressable
                    onPress={() => setRevealed((r) => ({ ...r, [key]: !r[key] }))}
                    style={({ pressed }) => [s.eyeBtn, pressed && { opacity: 0.6 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${revealed[key] ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
                  >
                    <Ionicons
                      name={revealed[key] ? 'eye-off-outline' : 'eye-outline'}
                      size={INPUT.iconSize}
                      color={colors.textFaint}
                    />
                  </Pressable>
                }
              />
            </Animated.View>
          ))}

          {serverError ? <InlineNotice tone="error" message={serverError} /> : null}

          <AnimatedButton
            label="Update Password"
            onPress={handleSubmit}
            status={done ? 'success' : loading ? 'pending' : 'idle'}
            statusLabels={{ pending: 'Updating…', slow: 'Still updating…', success: 'Password updated' }}
            style={s.btn}
          />

          {/* The prototype's back chevron returns to Login without changing
              anything — this is that same escape, just as a ghost button
              since the forced flow hides the header's back control. It would
              be a confusing way to leave a *voluntary* password change
              (Profile → Change Password), where the header back button
              already does that without logging anyone out, so it's hidden
              outside the first-login gate. */}
          {isFirstLogin ? (
            <AnimatedButton label="Skip for now" variant="ghost" onPress={logout} />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </AnimatedScreen>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: SPACING.gutter, paddingVertical: SPACING.md, gap: SPACING.md },
  eyebrow: { ...TYPOGRAPHY.body, marginBottom: SPACING.xs },
  btn: { marginTop: SPACING.sm },
  // 44pt target; the negative margin keeps the glyph aligned to the field's padding.
  eyeBtn: {
    width: INPUT.hitTarget,
    height: INPUT.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -(INPUT.hitTarget - INPUT.iconSize) / 2,
  },
});
