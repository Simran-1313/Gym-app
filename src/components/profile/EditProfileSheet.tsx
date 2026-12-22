import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';

import { useAuth } from '../../context/AuthContext';
import { updateProfile } from '../../services/auth.service';
import { saveProfile } from '../../services/profileSave';
import { usePlans } from '../../context/PlansContext';
import { uploadToCloudinary } from '../../services/cloudinary';
import { FONT_SIZE, FONTS, INPUT, INPUT_LABEL, SPACING, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { FitnessAvatar } from '../ui/FitnessAvatar';
import { PhotoActionSheet } from './PhotoActionSheet';
import { GlassInput } from '../ui/GlassInput';
import { AnimatedChip } from '../ui/AnimatedChip';
import { FitnessGoal, MemberProfile } from '../../types';
import { GOALS } from './profileGoals';
import { LIMITS } from '../../utils/onboardingProfile';
import { userMessage } from '../../utils/userMessage';
import { formatIndianMobileInput, isIndianMobile, toE164 } from '../../utils/phone';
import { useBottomSpace } from '../../hooks/useBottomSpace';

/**
 * Photo edits are staged, not applied: picking or removing only changes the
 * preview, and nothing reaches Cloudinary or the API until Done — so Cancel
 * genuinely means "nothing happened", the way iOS Contacts / Apple ID behave.
 */
type PhotoDraft = { kind: 'keep' } | { kind: 'new'; uri: string } | { kind: 'remove' };

interface Props {
  visible: boolean;
  profile: MemberProfile | null;
  onClose: () => void;
  /** Called after a successful save with the re-submitted fitness profile, if it changed. */
  onSaved?: (profile: MemberProfile | null) => void;
  /**
   * Opens the full fitness form (Onboarding). Used when the profile is missing
   * something this sheet can't edit (age, diet, activity), since the backend
   * only accepts a complete profile.
   */
  onCompleteProfile?: () => void;
}

// Same ranges as onboarding, so a value saved here never fails its checks there.
const WEIGHT_RANGE = { min: LIMITS.weightKg.min, max: LIMITS.weightKg.max, start: 70 };
const HEIGHT_RANGE = { min: LIMITS.heightCm.min, max: LIMITS.heightCm.max, start: 170 };

/** The backend stores skipped fields as null; treat null, 0 and NaN as "not set". */
const known = (n: number | null | undefined): number | null =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;

/* ─────────────── Form primitives ─────────────── */

/** Section title + its fields, spaced on the same rhythm as the app's other forms. */
const Section: React.FC<{ title: string; footer?: string; children: React.ReactNode }> = ({
  title,
  footer,
  children,
}) => {
  const colors = useThemeColors();
  return (
    <View style={s.section}>
      <Text style={[s.sectionTitle, { color: colors.text }]} accessibilityRole="header">
        {title}
      </Text>
      {children}
      {footer ? <Text style={[s.footnote, { color: colors.textMuted }]}>{footer}</Text> : null}
    </View>
  );
};

/**
 * A number field with −/+ inside it. Same box as GlassInput (54pt, INPUT
 * radius/border, label above) so it sits in a form without looking like a
 * different control; the glyphs get full 44pt targets at either end.
 */
const StepperField: React.FC<{
  label: string;
  unit: string;
  /** null = not set yet; the first tap starts from `start`. */
  value: number | null;
  min: number;
  max: number;
  start: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}> = ({ label, unit, value, min, max, start, disabled, onChange }) => {
  const colors = useThemeColors();

  const step = (delta: number) => {
    // Whole numbers on screen; a stored 72.5 steps to 73 / 72.
    const next =
      value == null
        ? start
        : Math.min(max, Math.max(min, delta > 0 ? Math.floor(value) + 1 : Math.ceil(value) - 1));
    if (next === value) return;
    Haptics.selectionAsync().catch(() => {});
    onChange(next);
  };

  const atMin = value != null && value <= min;
  const atMax = value != null && value >= max;

  return (
    <View style={[s.field, s.fieldGrow]}>
      <Text style={[s.fieldLabel, { color: colors.textSecondary }]}>{label}</Text>
      <View
        style={[s.stepper, { backgroundColor: colors.surface, borderColor: colors.surfaceBorder }]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: value == null ? 'Not set' : `${value} ${unit}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (disabled) return;
          step(e.nativeEvent.actionName === 'increment' ? 1 : -1);
        }}
      >
        <Pressable
          onPress={() => step(-1)}
          disabled={disabled || atMin}
          style={({ pressed }) => [s.stepBtn, pressed && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label.toLowerCase()}`}
        >
          <Ionicons name="remove" size={20} color={atMin ? colors.textFaint : colors.text} />
        </Pressable>
        {value == null ? (
          <Text style={[s.stepValue, s.stepUnit, { color: colors.textMuted }]} numberOfLines={1}>
            Not set
          </Text>
        ) : (
          <Text style={[s.stepValue, { color: colors.text }]} numberOfLines={1}>
            {value}
            <Text style={[s.stepUnit, { color: colors.textSecondary }]}> {unit}</Text>
          </Text>
        )}
        <Pressable
          onPress={() => step(1)}
          disabled={disabled || atMax}
          style={({ pressed }) => [s.stepBtn, pressed && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label.toLowerCase()}`}
        >
          <Ionicons name="add" size={20} color={atMax ? colors.textFaint : colors.text} />
        </Pressable>
      </View>
    </View>
  );
};

/* ─────────────── Sheet ─────────────── */

export const EditProfileSheet: React.FC<Props> = ({ visible, profile, onClose, onSaved, onCompleteProfile }) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const bottomSpace = useBottomSpace('screen');
  const { user, refreshUser } = useAuth();
  const { trackGeneration } = usePlans();
  const isIOS = Platform.OS === 'ios';

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [weight, setWeight] = useState<number | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [goal, setGoal] = useState<FitnessGoal | undefined>(undefined);
  const [photo, setPhoto] = useState<PhotoDraft>({ kind: 'keep' });
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);

  const phoneRef = useRef<TextInput>(null);

  // Re-seed the draft from the live values every time the sheet opens, so a
  // cancelled edit never leaks into the next one.
  useEffect(() => {
    if (!visible) return;
    setName(user?.name ?? '');
    setPhone(user?.phone ? formatIndianMobileInput(user.phone) : '');
    setWeight(known(profile?.weight));
    setHeight(known(profile?.height));
    setGoal(profile?.fitnessGoal);
    setPhoto({ kind: 'keep' });
    setSaving(false);
    setPhotoSheetOpen(false);
    setNameError(null);
    setPhoneError(null);
    // Only on open — re-seeding mid-edit (e.g. after refreshUser) would wipe input.
  }, [visible]);

  const trimmedName = name.trim();
  const trimmedPhone = phone.trim();

  const nameChanged = trimmedName !== (user?.name ?? '');
  // Compared in E.164, the way it's stored, so re-grouping the same number
  // ("98765 43210" vs "+919876543210") doesn't count as a change.
  const phoneChanged = (toE164(trimmedPhone) ?? trimmedPhone) !== (user?.phone ?? '');
  const photoChanged = photo.kind !== 'keep';
  // Only re-submit the fitness profile when a fitness value actually
  // changed — that endpoint regenerates the AI plan through an LLM, which
  // is far too heavy to run because someone renamed themselves.
  const fitnessChanged =
    profile != null &&
    (weight !== known(profile.weight) ||
      height !== known(profile.height) ||
      goal !== profile.fitnessGoal);

  // What the backend needs for a full profile save that this sheet can't set.
  const missingElsewhere =
    profile != null && (!known(profile.age) || !profile.dietPreference || !profile.activityLevel);

  const openFullForm = () => {
    onClose();
    onCompleteProfile?.();
  };

  const dirty = nameChanged || phoneChanged || photoChanged || fitnessChanged;

  const previewUri =
    photo.kind === 'new' ? photo.uri : photo.kind === 'remove' ? null : user?.avatarUrl ?? null;

  /* ── Dismissal ── */

  const requestClose = () => {
    if (saving) return;
    // Android back lands here (the Modal swallows BackHandler); close the
    // photo sheet first rather than the whole editor.
    if (photoSheetOpen) {
      setPhotoSheetOpen(false);
      return;
    }
    if (!dirty) {
      onClose();
      return;
    }
    Alert.alert('Discard Changes?', 'Your edits to your profile won’t be saved.', [
      { text: 'Keep Editing', style: 'cancel' },
      { text: 'Discard Changes', style: 'destructive', onPress: onClose },
    ]);
  };

  /* ── Photo (staged) ── */

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow photo access to set a profile picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]?.uri) return;
    Haptics.selectionAsync().catch(() => {});
    setPhoto({ kind: 'new', uri: result.assets[0].uri });
  };

  const removePhoto = () => {
    Haptics.selectionAsync().catch(() => {});
    // Removing a photo that was only picked in this session just un-stages it.
    setPhoto(user?.avatarUrl ? { kind: 'remove' } : { kind: 'keep' });
  };

  const openPhotoActions = () => {
    if (saving) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPhotoSheetOpen(true);
  };

  /* ── Save ── */

  const handleDone = async () => {
    if (!dirty || saving) return;
    // Field problems show on the field itself, not in an alert.
    const nextNameError = trimmedName ? null : 'Add your name — it can’t be empty.';
    const nextPhoneError = !phoneChanged
      ? null
      : !trimmedPhone
        ? 'Add a phone number, or tap Cancel to keep your current one.'
        : !isIndianMobile(trimmedPhone)
          ? 'Enter a valid 10-digit mobile number.'
          : null;
    setNameError(nextNameError);
    setPhoneError(nextPhoneError);
    if (nextNameError || nextPhoneError) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    if (fitnessChanged) {
      // Checked before anything is saved, so a refused fitness change never
      // leaves the name/photo half-saved behind it.
      if (missingElsewhere) {
        Alert.alert(
          'Finish your fitness profile',
          'Your age, diet or activity level is missing. Add them once in the full form, then you can edit weight and height here.',
          [
            { text: 'Not now', style: 'cancel' },
            ...(onCompleteProfile ? [{ text: 'Open form', onPress: openFullForm }] : []),
          ],
        );
        return;
      }
      if (weight == null || height == null || !goal) {
        Alert.alert('Add your details', 'Set your weight, height and goal before saving.');
        return;
      }
    }

    setSaving(true);
    try {
      // Account fields go out as one PATCH, so name, phone and photo either
      // all land or none do.
      const payload: { name?: string; phone?: string; avatarUrl?: string | null } = {};
      if (nameChanged) payload.name = trimmedName;
      if (phoneChanged) payload.phone = toE164(trimmedPhone) ?? trimmedPhone;
      if (photo.kind === 'new') {
        const { secure_url } = await uploadToCloudinary(photo.uri, 'avatars');
        payload.avatarUrl = secure_url;
      } else if (photo.kind === 'remove') {
        payload.avatarUrl = null;
      }
      if (Object.keys(payload).length > 0) {
        await updateProfile(payload);
      }

      let savedProfile: MemberProfile | null = null;
      if (fitnessChanged && profile && goal && weight != null && height != null) {
        // Wait for the profile to be stored, not for the diet plan the
        // backend regenerates from it — that lands in the background.
        // Skipped fields come back from GET as null; send them as absent, since
        // older backends reject null (400 "Couldn't save").
        const { saved, request } = saveProfile({
          age: profile.age,
          weight,
          height,
          gender: profile.gender ?? undefined,
          fitnessGoal: goal,
          dietPreference: profile.dietPreference,
          activityLevel: profile.activityLevel,
          allergies: profile.allergies ?? undefined,
          daysPerWeek: profile.daysPerWeek ?? undefined,
        });
        savedProfile = await saved;
        trackGeneration('DIET', request.then((r) => r.aiPlan));
      }

      await refreshUser();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSaved?.(savedProfile);
      onClose();
    } catch (err: unknown) {
      Alert.alert(
        'Profile not saved',
        userMessage(err, 'Couldn’t reach the server. Your edits are still here — try Done again.'),
      );
    } finally {
      setSaving(false);
    }
  };

  /* ── Render ── */

  const doneEnabled = dirty && !saving;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={isIOS ? 'pageSheet' : undefined}
      // Swipe-down is allowed only while there's nothing to lose; with unsaved
      // edits the sheet resists, like UIKit's isModalInPresentation.
      allowSwipeDismissal={!dirty && !saving}
      onRequestClose={requestClose}
      statusBarTranslucent
      navigationBarTranslucent
      backdropColor={colors.background}
    >
      <View style={[s.fill, { backgroundColor: colors.background, paddingTop: isIOS ? 0 : insets.top }]}>
        {/* ── Nav bar ── */}
        <View style={[s.navBar, { borderBottomColor: colors.cardBorder }]}>
          <Pressable
            onPress={requestClose}
            disabled={saving}
            style={({ pressed }) => [s.navSide, pressed && { opacity: 0.5 }]}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={[s.navCancel, { color: saving ? colors.textFaint : colors.primary }]}>Cancel</Text>
          </Pressable>

          <Text style={[s.navTitle, { color: colors.text }]} accessibilityRole="header">
            Edit Profile
          </Text>

          <Pressable
            onPress={handleDone}
            disabled={!doneEnabled}
            style={({ pressed }) => [s.navSide, s.navSideRight, pressed && { opacity: 0.5 }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !doneEnabled, busy: saving }}
            accessibilityLabel="Done"
          >
            {saving ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Text style={[s.navDone, { color: doneEnabled ? colors.primary : colors.textFaint }]}>Done</Text>
            )}
          </Pressable>
        </View>

        <KeyboardAvoidingView style={s.fill} behavior={isIOS ? 'padding' : 'height'}>
          <ScrollView
            style={s.fill}
            contentContainerStyle={[s.content, { paddingBottom: bottomSpace }]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
          >
            {/* ── Avatar ── */}
            <View style={s.avatarBlock}>
              <FitnessAvatar name={trimmedName || user?.name} uri={previewUri} size={96} editable onPress={openPhotoActions} accessibilityLabel="Change profile photo" />
              <Pressable
                onPress={openPhotoActions}
                disabled={saving}
                style={({ pressed }) => [s.photoLink, pressed && { opacity: 0.5 }]}
                accessibilityRole="button"
              >
                <Text style={[s.photoLinkText, { color: colors.primary }]}>
                  {previewUri ? 'Change photo' : 'Add photo'}
                </Text>
              </Pressable>
            </View>

            {/* ── Personal ── */}
            <Section
              title="Personal info"
              footer={user?.email ? 'Your email is used to sign in and can’t be changed here.' : undefined}
            >
              <GlassInput
                label="Name"
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  if (nameError) setNameError(null);
                }}
                error={nameError}
                placeholder="Your name"
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                returnKeyType="next"
                onSubmitEditing={() => phoneRef.current?.focus()}
                submitBehavior="submit"
                editable={!saving}
                selectionColor={colors.primary}
              />
              <GlassInput
                // React 19 passes `ref` as a plain prop, and GlassInput spreads its
                // rest props onto the TextInput — its Props type just doesn't
                // declare it yet, hence the spread instead of `ref={phoneRef}`.
                ref={phoneRef}
                label="Phone"
                value={phone}
                onChangeText={(t) => {
                  setPhone(formatIndianMobileInput(t));
                  if (phoneError) setPhoneError(null);
                }}
                error={phoneError}
                placeholder="98765 43210"
                leftIcon={
                  <Text style={{ fontFamily: INPUT_LABEL.fontFamily, fontSize: FONT_SIZE.md, color: colors.textSecondary }}>
                    +91
                  </Text>
                }
                returnKeyType="done"
                onSubmitEditing={handleDone}
                keyboardType="phone-pad"
                autoComplete="tel-national"
                textContentType="telephoneNumber"
                editable={!saving}
                selectionColor={colors.primary}
              />
              {user?.email ? (
                <GlassInput
                  label="Email"
                  value={user.email}
                  editable={false}
                  selectTextOnFocus={false}
                  style={{ color: colors.textSecondary }}
                  accessibilityHint="Can’t be changed here"
                  rightIcon={<Ionicons name="lock-closed-outline" size={INPUT.iconSize} color={colors.textFaint} />}
                />
              ) : null}
            </Section>

            {profile ? (
              <>
                {/* ── Body ── */}
                <Section title="Body" footer="Used to calculate your BMI and tailor your plans.">
                  <View style={s.fieldRow}>
                    <StepperField
                      label="Weight"
                      unit="kg"
                      value={weight}
                      onChange={setWeight}
                      disabled={saving}
                      {...WEIGHT_RANGE}
                    />
                    <StepperField
                      label="Height"
                      unit="cm"
                      value={height}
                      onChange={setHeight}
                      disabled={saving}
                      {...HEIGHT_RANGE}
                    />
                  </View>
                </Section>

                {/* ── Goal ── */}
                <Section
                  title="Goal"
                  footer={
                    fitnessChanged
                      ? 'Saving body or goal changes will refresh your workout and diet plans.'
                      : undefined
                  }
                >
                  <View style={s.field}>
                    <Text style={[s.fieldLabel, { color: colors.textSecondary }]}>What are you training for?</Text>
                    <View style={s.chips} accessibilityRole="radiogroup">
                      {GOALS.map((g) => (
                        <AnimatedChip
                          key={g.key}
                          label={g.label}
                          selected={goal === g.key}
                          onPress={() => setGoal(g.key)}
                          disabled={saving}
                        />
                      ))}
                    </View>
                  </View>
                </Section>
              </>
            ) : onCompleteProfile ? (
              // No fitness profile saved yet: weight, height and goal are set
              // in the full form, which also asks what the plans need.
              <Section title="Body" footer="Used to calculate your BMI and tailor your plans.">
                <Pressable
                  onPress={openFullForm}
                  disabled={saving}
                  style={({ pressed }) => [
                    s.stepper,
                    { backgroundColor: colors.surface, borderColor: colors.surfaceBorder },
                    pressed && { opacity: 0.6 },
                  ]}
                  accessibilityRole="button"
                >
                  <Text style={[s.stepValue, { color: colors.primary, textAlign: 'left' }]}>
                    Add weight, height and goal
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              </Section>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>

        <PhotoActionSheet
          visible={photoSheetOpen}
          name={trimmedName || user?.name}
          uri={previewUri}
          onChoose={pickPhoto}
          onRemove={removePhoto}
          onClose={() => setPhotoSheetOpen(false)}
        />
      </View>
    </Modal>
  );
};

/* ─────────────── Styles ─────────────── */

const INSET_X = SPACING.gutter;

// Same scale as Onboarding / auth forms: 8 between a label and its control,
// 16 between fields in a section, 24 between sections.
const s = StyleSheet.create({
  fill: { flex: 1 },

  navBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: INSET_X,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navSide: { minWidth: 72, height: 44, justifyContent: 'center' },
  navSideRight: { alignItems: 'flex-end' },
  // Same title type as ScreenHeader.
  navTitle: { flex: 1, textAlign: 'center', fontSize: FONT_SIZE.lg, fontFamily: FONTS.displaySemi, letterSpacing: -0.3 },
  navCancel: { fontSize: FONT_SIZE.lg, fontFamily: FONTS.body },
  navDone: { fontSize: FONT_SIZE.lg, fontFamily: FONTS.bodyBold },

  content: { paddingHorizontal: SPACING.gutter, paddingTop: SPACING.lg, gap: SPACING.lg },

  avatarBlock: { alignItems: 'center', gap: SPACING.xs },
  photoLink: {
    minHeight: INPUT.hitTarget,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
  },
  photoLinkText: { fontSize: FONT_SIZE.md, fontFamily: FONTS.bodySemi },

  section: { gap: SPACING.md },
  sectionTitle: TYPOGRAPHY.sectionTitle,
  footnote: { ...TYPOGRAPHY.caption, marginTop: -SPACING.sm },

  field: { gap: INPUT.labelGap },
  fieldLabel: INPUT_LABEL,
  fieldRow: { flexDirection: 'row', gap: SPACING.sm },
  // In a row the field must claim its share of the width; without it the
  // value Text (flex: 1) collapses to 0 and only the −/+ glyphs show.
  fieldGrow: { flex: 1 },

  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: INPUT.height,
    borderRadius: INPUT.radius,
    borderWidth: INPUT.borderWidth,
    // Centres the 44pt targets vertically and horizontally inside the 54pt box.
    paddingHorizontal: (INPUT.height - INPUT.hitTarget) / 2 - INPUT.borderWidth,
  },
  stepBtn: {
    width: INPUT.hitTarget,
    height: INPUT.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // tabular-nums so 2↔3-digit values never shift the glyphs.
  stepValue: {
    flex: 1,
    textAlign: 'center',
    fontSize: INPUT.fontSize,
    fontFamily: FONTS.bodySemi,
    fontVariant: ['tabular-nums'],
  },
  stepUnit: { fontSize: INPUT.fontSize, fontFamily: FONTS.body },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
