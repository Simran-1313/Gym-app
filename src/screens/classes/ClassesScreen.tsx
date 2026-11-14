import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { getClassSchedules, bookClass, joinWaitlist } from '../../services/member.service';
import { ClassSchedule } from '../../types';
import { DayTabs } from '../../components/ui/DayTabs';
import { EmptyState } from '../../components/ui/EmptyState';
import { IconButton } from '../../components/ui/IconButton';
import { SectionLabel as SharedSectionLabel } from '../../components/ui/SectionLabel';
import { Skeleton, SkeletonBlock, SkeletonCards } from '../../components/ui/SkeletonLoader';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { userMessage } from '../../utils/userMessage';
import { ICON, INPUT, MOTION, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import type { ThemeColors } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { solidFillFor } from '../../utils/color';
import { ClassesStackParams } from '../../navigation/AppNavigator';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { GlassOverlay } from '../../components/ui/GlassOverlay';
import { StaggerItem } from '../../components/ui/StaggerItem';
import { SuccessBurst } from '../../components/ui/SuccessBurst';

/**
 * Ported from `#screen-classes` in docs/UI_PROTOTYPE.html.
 *
 * Every number below is lifted from that file's stylesheet rather than
 * eyeballed: `.scroll` gutter 18, `.day-chip` 46px pill, `.class-card` 15px
 * padding with a 12px gap, `.ct-h`/`.ct-m` split time block, `.class-name`
 * 13.5/700, `.class-trainer` 11, `.class-cap-bar` 4px track, `.class-book-btn`
 * 11/700 pill.
 */

/* ─── Prototype metrics ─── */

const GUTTER = SPACING.gutter;
const ROW_GAP = SPACING.sm + 2;

/**
 * `.class-book-btn`/`.day-chip.active .dc-n` are dark text on a bright fill in
 * the prototype. Here they're always white, on fills deepened by
 * `solidFillFor` (or `primarySolid`) until white is readable — one consistent
 * look for any tenant's brand color.
 */

/** `.class-cap-fill`'s default color — teal marks a booked class, red a full
 * one, and this indigo everything in between. */
const availableFillColor = (colors: ThemeColors) => colors.lavender;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/* ─── Helpers ─── */

const formatTimeParts = (iso: string): { main: string; meridiem: string } => {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return { main: '--:--', meridiem: '' };
    const parts = new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).formatToParts(d);
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '--';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '--';
    const meridiem = (parts.find((p) => p.type === 'dayPeriod')?.value ?? '').toUpperCase();
    return { main: `${hour}:${minute}`, meridiem };
  } catch {
    return { main: '--:--', meridiem: '' };
  }
};

/** `Thursday, September 12` — the `.section-label` heading over the day's list. */
const formatSectionDate = (dateKey: string | null): string => {
  if (!dateKey) return 'Classes';
  try {
    const d = new Date(dateKey);
    if (isNaN(d.getTime())) return 'Classes';
    return d.toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric' });
  } catch {
    return 'Classes';
  }
};

/** `Today` / `Tomorrow` / a formatted date — used in the booking-confirm sheet copy. */
const relativeDayLabel = (iso: string): string => {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 'this day';
    const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((startOf(d) - startOf(new Date())) / 86400000);
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    return d.toLocaleDateString('en-IN', { weekday: 'long', month: 'short', day: 'numeric' });
  } catch {
    return 'this day';
  }
};

/* ─── NavBar — the shared ScreenHeader, same as every other screen ─── */

const NavBar: React.FC<{ colors: ThemeColors; onBookingsPress: () => void }> = ({
  colors,
  onBookingsPress,
}) => (
  <ScreenHeader
    title="Classes"
    variant="large"
    right={
      <IconButton icon="calendar-outline" size="lg" color={colors.text} accessibilityLabel="My Bookings" onPress={onBookingsPress} />
    }
  />
);

/* ─── Section label (`.section-label`) ─── */

const SectionLabel: React.FC<{ children: string; zeroTop?: boolean }> = ({ children, zeroTop }) => (
  <SharedSectionLabel title={children} style={[s.sectionLabel, zeroTop && s.sectionLabelZero]} />
);

/* ─── Day chip (`.day-chip`) ─── */

/* ─── Book pill (`.class-book-btn`) ─── */

type PillVariant = 'book' | 'booked' | 'waitlist' | 'waitlisted';

const BookPill: React.FC<{
  label: string;
  variant: PillVariant;
  loading?: boolean;
  onPress?: () => void;
  colors: ThemeColors;
}> = ({ label, variant, loading, onPress, colors }) => {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const disabled = variant === 'booked' || variant === 'waitlisted' || loading || !onPress;

  // Every pill is a solid fill carrying white text. The raw accents (bright
  // teal, lavender) are too light for white — and a dark/light text pick put
  // near-black on lavender — so each fill is deepened by `solidFillFor` until
  // white clears AA. Teal says "you're in / book", lavender "waitlist"; the
  // settled states ('booked', 'waitlisted') add a check so they don't read as
  // the action itself.
  const teal = colors.primarySolid;
  const lavender = solidFillFor(availableFillColor(colors));
  const backgroundColor = variant === 'book' || variant === 'booked' ? teal : lavender;
  const textColor = '#FFFFFF';
  const settled = variant === 'booked' || variant === 'waitlisted';

  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={() => {
        scale.value = withSpring(0.92, MOTION.pressSmall);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, MOTION.pressSmall);
      }}
      onPress={() => {
        if (disabled) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.();
      }}
      // Visual pill stays compact; hitSlop brings the target to 44pt.
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(loading) }}
      style={[
        animStyle,
        s.bookBtn,
        { backgroundColor },
      ]}
    >
      {/* Spinner sits beside the label so the pill keeps its width. */}
      {loading ? (
        <ActivityIndicator size="small" color={textColor} style={s.bookSpinner} />
      ) : settled ? (
        <Ionicons name="checkmark" size={ICON.xs - 1} color={textColor} />
      ) : null}
      <Text style={[s.bookBtnText, { color: textColor }]} numberOfLines={1}>
        {label}
      </Text>
    </AnimatedPressable>
  );
};

/* ─── Schedule Card (`.card.class-card`) ─── */

const ScheduleCard: React.FC<{
  schedule: ClassSchedule;
  index: number;
  pendingId: string | null;
  onBook: (schedule: ClassSchedule) => void;
  onWaitlist: (schedule: ClassSchedule) => void;
  colors: ThemeColors;
}> = ({ schedule, index, pendingId, onBook, onWaitlist, colors }) => {
  const capacity = schedule.capacity ?? 0;
  const bookedCount = schedule.bookedCount ?? 0;
  const isFull = capacity > 0 && bookedCount >= capacity;
  const fillPct = capacity > 0 ? Math.min(100, (bookedCount / capacity) * 100) : 0;
  const { main, meridiem } = formatTimeParts(schedule.startTime);
  const trainerName = schedule.class?.trainer?.name;
  const pending = pendingId === schedule.id;

  const fillColor = isFull ? colors.danger : schedule.isBooked ? colors.primary : availableFillColor(colors);

  let variant: PillVariant = 'book';
  let label = 'Book';
  let onPress: (() => void) | undefined = () => onBook(schedule);
  if (schedule.isBooked) {
    variant = 'booked';
    label = 'Booked';
    onPress = undefined;
  } else if (schedule.isWaitlisted) {
    variant = 'waitlisted';
    label = 'Waitlisted';
    onPress = undefined;
  } else if (isFull) {
    variant = 'waitlist';
    label = 'Waitlist';
    onPress = () => onWaitlist(schedule);
  }

  return (
    <StaggerItem index={index}>
      <GlassCard
        style={s.card}
        innerStyle={s.cardInner}
        noPadding
        glowColor={schedule.isBooked ? colors.primary : undefined}
      >
        <View style={s.timeBlock}>
          <Text style={[s.ctH, { color: colors.text }]}>{main}</Text>
          <Text style={[s.ctM, { color: colors.textMuted }]}>{meridiem}</Text>
        </View>

        <View style={s.infoBlock}>
          <Text style={[s.className, { color: colors.text }]} numberOfLines={1}>
            {schedule.class?.name ?? 'Class'}
          </Text>
          {trainerName ? (
            <Text style={[s.trainerText, { color: colors.textMuted }]} numberOfLines={1}>
              with {trainerName}
            </Text>
          ) : null}
          <View style={s.capRow}>
            <View style={[s.capBar, { backgroundColor: colors.inset }]}>
              <View style={[s.capFill, { width: `${fillPct}%`, backgroundColor: fillColor }]} />
            </View>
            <Text style={[s.capLabel, { color: colors.textMuted }]}>
              {schedule.isWaitlisted && schedule.waitlistPosition
                ? `Full · you're #${schedule.waitlistPosition}`
                : isFull
                  ? schedule.waitlistCount > 0 ? `Full · ${schedule.waitlistCount} waiting` : 'Full'
                  : `${bookedCount}/${capacity}`}
            </Text>
          </View>
        </View>

        <BookPill
          label={pending ? (variant === 'waitlist' ? 'Joining' : 'Booking') : label}
          variant={variant}
          loading={pending}
          onPress={onPress}
          colors={colors}
        />
      </GlassCard>
    </StaggerItem>
  );
};

/* ─── Main Screen ─── */

type ConfirmTarget = { schedule: ClassSchedule; mode: 'book' | 'waitlist' };

export const ClassesScreen: React.FC = () => {
  const nav = useNavigation<NativeStackNavigationProp<ClassesStackParams>>();
  const bottomSpace = useBottomSpace('tab');
  const colors = useThemeColors();

  const [schedules, setSchedules] = useState<ClassSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const data = await getClassSchedules();

      setSchedules(data);
      if (data.length > 0 && !selectedDate) {
        setSelectedDate(new Date(data[0].startTime).toDateString());
      }
    }
    catch (err: unknown) { setError(userMessage(err, 'The timetable didn’t load. Check your connection and try again.')); }
  }, [selectedDate]);

  useEffect(() => { load().finally(() => setLoading(false)); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true); await load(); setRefreshing(false);
  }, [load]);

  const handleBook = useCallback((schedule: ClassSchedule) => {
    setConfirmTarget({ schedule, mode: 'book' });
  }, []);

  const confirmBookClass = async () => {
    if (!confirmTarget) return;
    if (pendingId) return; // no double submit
    const { schedule } = confirmTarget;
    // The sheet stays open, showing its loading state, until the booking lands.
    setPendingId(schedule.id);
    try {
      await bookClass(schedule.id);
      setConfirmTarget(null);
      await load();
      setShowSuccess(true);
    }
    catch (err: unknown) {
      Alert.alert('Not booked', userMessage(err, 'Couldn’t reach the gym. Your spot wasn’t reserved — try again.'));
    }
    finally { setPendingId(null); }
  };

  // The prototype joins the waitlist immediately on tap (no confirm sheet) —
  // only a fresh booking gets the "Confirm Booking" sheet.
  const handleWaitlist = useCallback(async (schedule: ClassSchedule) => {
    setPendingId(schedule.id);
    try {
      await joinWaitlist(schedule.id);
      await load();
      setShowSuccess(true);
    }
    catch (err: unknown) {
      Alert.alert('Not added to the waitlist', userMessage(err, 'Couldn’t reach the gym. Try joining the waitlist again.'));
    }
    finally { setPendingId(null); }
  }, [load]);

  // Derive unique dates from schedules
  const uniqueDatesMap = new Map<string, Date>();
  schedules.forEach(s => {
    const d = new Date(s.startTime);
    const key = d.toDateString();
    if (!uniqueDatesMap.has(key)) uniqueDatesMap.set(key, d);
  });
  const uniqueDates = Array.from(uniqueDatesMap.values()).sort((a, b) => a.getTime() - b.getTime());

  // Filter schedules by selected date
  const filteredSchedules = schedules.filter(sc => {
    if (!selectedDate) return true;
    return new Date(sc.startTime).toDateString() === selectedDate;
  });

  if (loading) {
    return (
      <AnimatedScreen>
        <NavBar colors={colors} onBookingsPress={() => nav.navigate('MyBookings')} />
        <Skeleton style={s.skeletonDays}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <SkeletonBlock key={i} width={46} height={58} radius={RADIUS.md} />
          ))}
        </Skeleton>
        <SkeletonCards count={4} height={84} style={s.skeletonCards} />
      </AnimatedScreen>
    );
  }

  const confirmSchedule = confirmTarget?.schedule;
  const confirmTime = confirmSchedule ? formatTimeParts(confirmSchedule.startTime) : null;

  return (
    <AnimatedScreen>
      <SuccessBurst visible={showSuccess} onDone={() => setShowSuccess(false)} />
      <NavBar colors={colors} onBookingsPress={() => nav.navigate('MyBookings')} />

      <ScrollView
        style={s.root}
        contentContainerStyle={[s.content, { paddingBottom: bottomSpace }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Day Picker Ribbon (`.day-picker`) ── */}
        <DayTabs
          activeStyle="solid"
          activeIndex={Math.max(0, uniqueDates.findIndex((d) => d.toDateString() === selectedDate))}
          onSelect={(i) => setSelectedDate(uniqueDates[i].toDateString())}
          tabs={uniqueDates.map((d) => ({
            key: d.toDateString(),
            day: d.toLocaleDateString('en-IN', { weekday: 'short' }),
            caption: String(d.getDate()),
            accessibilityLabel: d.toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric' }),
          }))}
        />
        <View style={s.dayGap} />

        {/* Error state */}
        {error ? (
          <EmptyState
            icon="warning-outline"
            title="Couldn’t load classes"
            subtitle={error}
            actionLabel="Try Again"
            onAction={() => { setLoading(true); load().finally(() => setLoading(false)); }}
          />
        ) : (
          <>
            {schedules.length === 0 ? (
              <EmptyState
                icon="calendar-outline"
                title="No classes scheduled yet"
                subtitle="Your gym hasn’t put any classes on the timetable. Ask at the front desk what’s coming up."
              />
            ) : null}
            {schedules.length > 0 ? <SectionLabel zeroTop>{formatSectionDate(selectedDate)}</SectionLabel> : null}
            {schedules.length === 0 ? null : filteredSchedules.length === 0 ? (
              <EmptyState
                icon="calendar-outline"
                title="A rest day on the schedule"
                subtitle={`No classes are running on ${selectedDate ? new Date(selectedDate).toLocaleDateString('en-IN', { weekday: 'long', month: 'short', day: 'numeric'}) : 'this day'}. Pick another day to find one.`}
                actionLabel="Browse other days"
                onAction={() => setSelectedDate(uniqueDates.length > 0 ? uniqueDates[0].toDateString() : null)}
              />
            ) : (
              filteredSchedules.map((sc, i) => (
                <ScheduleCard
                  key={sc.id}
                  schedule={sc}
                  index={i}
                  pendingId={pendingId}
                  onBook={handleBook}
                  onWaitlist={handleWaitlist}
                  colors={colors}
                />
              ))
            )}
          </>
        )}
      </ScrollView>

      {/* `#modal-book-class` — sheet-handle / sheet-title / sheet-sub / btn-primary / btn-ghost */}
      <GlassOverlay
        visible={!!confirmTarget}
        title={confirmSchedule?.class?.name ?? 'Confirm Booking'}
        message={
          confirmSchedule && confirmTime
            ? `${relativeDayLabel(confirmSchedule.startTime)} at ${confirmTime.main} ${confirmTime.meridiem}. Can't make it? Cancel at least an hour before so someone else gets your place.`
            : "You're about to reserve your spot in this class"
        }
        confirmLabel="Confirm Booking"
        cancelLabel="Cancel"
        loading={!!pendingId}
        onConfirm={confirmBookClass}
        onCancel={() => {
          if (!pendingId) setConfirmTarget(null);
        }}
      />
    </AnimatedScreen>
  );
};

/* ─── Styles (values from the prototype stylesheet) ─── */

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: GUTTER },
  skeletonDays: { flexDirection: 'row', gap: SPACING.sm, paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: SPACING.md },
  skeletonCards: { paddingHorizontal: GUTTER },

  dayGap: { height: SPACING.sm },

  sectionLabel: { marginTop: SPACING.md - 2, marginBottom: SPACING.sm + 2, marginHorizontal: 2 },
  sectionLabelZero: { marginTop: 0 },

  card: { marginBottom: ROW_GAP },
  cardInner: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md - 4, padding: SPACING.md },

  timeBlock: { width: 52, alignItems: 'center', flexShrink: 0 },
  ctH: { ...TYPOGRAPHY.cardTitle, fontFamily: TYPOGRAPHY.sheetTitle.fontFamily },
  ctM: { ...TYPOGRAPHY.micro, marginTop: 2 },

  infoBlock: { flex: 1 },
  className: TYPOGRAPHY.cardTitle,
  trainerText: { ...TYPOGRAPHY.caption, marginTop: 2 },

  capRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs + 2, marginTop: SPACING.sm },
  capBar: { flex: 1, height: 4, borderRadius: RADIUS.full, overflow: 'hidden' },
  capFill: { height: '100%', borderRadius: RADIUS.full },
  capLabel: { ...TYPOGRAPHY.micro, flexShrink: 0 },

  bookBtn: {
    flexShrink: 0,
    height: 32,
    paddingHorizontal: SPACING.md - 2,
    borderRadius: RADIUS.full,
    minWidth: 76,
    flexDirection: 'row',
    gap: SPACING.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookSpinner: { transform: [{ scale: 0.75 }] },
  bookBtnText: TYPOGRAPHY.captionStrong,
});
