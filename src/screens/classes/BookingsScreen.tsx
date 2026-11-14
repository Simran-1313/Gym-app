import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, useNavigation } from '@react-navigation/native';

import { getMyBookings, cancelBooking } from '../../services/member.service';
import { ClassBooking } from '../../types';
import { StatusPill } from '../../components/ui/StatusPill';
import { EmptyState } from '../../components/ui/EmptyState';
import { SectionLabel as SharedSectionLabel } from '../../components/ui/SectionLabel';
import { SkeletonRows } from '../../components/ui/SkeletonLoader';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { userMessage } from '../../utils/userMessage';
import { ICON, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { solidFillFor } from '../../utils/color';
import { useThemeColors } from '../../hooks/useThemeColors';
import type { ThemeColors } from '../../config/theme';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { StaggerItem } from '../../components/ui/StaggerItem';
import { GlassOverlay } from '../../components/ui/GlassOverlay';

/**
 * Ported from `#screen-bookings` in docs/UI_PROTOTYPE.html.
 *
 * `.scroll` gutter 18, `.section-label` "Upcoming" / "Past" (10.5/700
 * uppercase), `.booking-row` 14/15 padding with a 9px rhythm, `.checkin-icon`
 * 40×40 r12, `.checkin-name` 13.5/600, `.checkin-meta` 11.5, `.booking-status`
 * 9.5/700 uppercase pill, past rows at 0.75 opacity.
 *
 * Uses the shared ScreenHeader like every other pushed screen.
 */

const GUTTER = SPACING.gutter;
const ROW_GAP = SPACING.sm;
/** rgba(color, 0.14) wash behind `.checkin-icon` / `.booking-status` — same ratio as `#screen-checkins`. */
const WASH = '24';

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

/** `Today` / `Tomorrow` / `Yesterday` / `Mon` / `Last Fri` — matches the four sample rows in the prototype. */
const relativeDayLabel = (iso: string): string => {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((startOf(d) - startOf(new Date())) / 86400000);
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days === -1) return 'Yesterday';
    if (days > 1 && days < 7) return d.toLocaleDateString('en-IN', { weekday: 'short' });
    if (days < -1 && days > -7) return `Last ${d.toLocaleDateString('en-IN', { weekday: 'short' })}`;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  } catch {
    return '—';
  }
};

type StatusKey = ClassBooking['status'];

/**
 * Colors/icons per the prototype's sample rows: Booked → teal, Attended →
 * neutral (surface-2 / text-muted, NOT a tint — the prototype's "Attended" row
 * has no background override), Cancelled → red. NO_SHOW and WAITLISTED aren't
 * in the mockup; they're extended sensibly (danger / accent).
 */
const getStatusConfig = (colors: ThemeColors): Record<StatusKey, { color: string; icon: keyof typeof Ionicons.glyphMap; label: string; neutral?: boolean }> => ({
  BOOKED: { color: colors.primary, icon: 'checkmark-circle-outline', label: 'Booked' },
  ATTENDED: { color: colors.textSecondary, icon: 'checkmark-done-circle', label: 'Attended', neutral: true },
  NO_SHOW: { color: colors.danger, icon: 'close-circle-outline', label: 'No Show' },
  CANCELLED: { color: colors.danger, icon: 'close-circle-outline', label: 'Cancelled' },
  WAITLISTED: { color: colors.accent, icon: 'hourglass-outline', label: 'Waitlisted' },
});

const isUpcoming = (status: StatusKey) => status === 'BOOKED' || status === 'WAITLISTED';

/* ─── Section label (`.section-label`) ─── */

const SectionLabel: React.FC<{ children: string; zeroTop?: boolean }> = ({ children, zeroTop }) => (
  <SharedSectionLabel title={children} style={[s.sectionLabel, zeroTop && s.sectionLabelZero]} />
);

/* ─── Booking row (`.card.booking-row`) ─── */

const BookingRow: React.FC<{
  booking: ClassBooking;
  index: number;
  isPast: boolean;
  colors: ThemeColors;
  onCancelPress: (b: ClassBooking) => void;
}> = ({ booking, index, isPast, colors, onCancelPress }) => {
  const cfg = getStatusConfig(colors)[booking.status] ?? getStatusConfig(colors).BOOKED;
  // A booking can be cancelled, and a place in the queue given up, until class.
  const canCancel = booking.status === 'BOOKED' || booking.status === 'WAITLISTED';
  // Upcoming rows show the next session; past ones, when they were booked
  // (the slot repeats weekly, so its "next session" says nothing about the past).
  const when = isPast ? booking.bookedAt : booking.schedule.startTime;

  const card = (
    <GlassCard style={[s.row, isPast && s.rowPast]} innerStyle={s.rowInner}>
      <View
        style={[
          s.checkinIcon,
          { backgroundColor: cfg.neutral ? colors.inset : `${cfg.color}${WASH}` },
        ]}
      >
        <Ionicons name={cfg.icon} size={ICON.sm} color={cfg.color} />
      </View>

      <View style={s.rowCopy}>
        <Text style={[s.checkinName, { color: colors.text }]} numberOfLines={1}>
          {booking.schedule.class.name}
        </Text>
        <Text style={[s.checkinMeta, { color: colors.textSecondary }]} numberOfLines={1}>
          {isPast ? `Booked ${relativeDayLabel(when)}` : `${relativeDayLabel(when)} · ${formatTime(when)}`}
        </Text>
      </View>

      {/* Solid fill + white text: a 9.5px coloured label on a faint wash of
          the same colour was too low-contrast to read. `solidFillFor` deepens
          each status colour just enough for white to clear AA. */}
      {cfg.neutral ? (
        <StatusPill label={cfg.label} tone="neutral" caps />
      ) : (
        <StatusPill label={cfg.label} solid wash={solidFillFor(cfg.color)} caps />
      )}
      {/* Says the row is tappable (it opens the cancel sheet). */}
      {canCancel ? <Ionicons name="chevron-forward" size={ICON.sm} color={colors.textMuted} /> : null}
    </GlassCard>
  );

  // The prototype has no cancel affordance drawn in the row itself (it's a
  // static mock); tapping a still-confirmed booking is how the existing
  // cancel flow is kept reachable without adding a button the design doesn't
  // show.
  // `reflow`: cancelling moves this exact row from Upcoming to Past (same
  // `booking.id` key, so it's a reposition, not a remount) — without it the
  // row and its now-shifted siblings would snap to their new spot in one frame.
  if (canCancel) {
    return (
      <StaggerItem index={index} reflow>
        <Pressable
          onPress={() => onCancelPress(booking)}
          style={({ pressed }) => pressed && s.pressed}
          accessibilityRole="button"
          accessibilityLabel={
            booking.status === 'WAITLISTED'
              ? `Leave the waitlist for ${booking.schedule.class.name}`
              : `Cancel booking for ${booking.schedule.class.name}`
          }
        >
          {card}
        </Pressable>
      </StaggerItem>
    );
  }

  return (
    <StaggerItem index={index} reflow>
      {card}
    </StaggerItem>
  );
};

export const BookingsScreen: React.FC = () => {
  const bottomSpace = useBottomSpace('screen');
  const colors = useThemeColors();
  const navigation = useNavigation();

  const [bookings, setBookings] = useState<ClassBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ClassBooking | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await getMyBookings();
      setBookings(data);
    } catch (err: unknown) {
      setError(userMessage(err, 'Your bookings didn’t load. Check your connection and try again.'));
    }
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const confirmCancel = async () => {
    if (!cancelTarget || cancellingId) return;
    setCancellingId(cancelTarget.id);
    try {
      await cancelBooking(cancelTarget.id);
      await load();
      setCancelTarget(null);
    } catch (err: unknown) {
      const leaving = cancelTarget.status === 'WAITLISTED';
      setCancelTarget(null);
      Alert.alert(
        leaving ? 'Still on the waitlist' : 'Booking not cancelled',
        userMessage(err, 'Couldn’t reach the gym. Nothing changed — try again.'),
      );
    } finally {
      setCancellingId(null);
    }
  };

  if (loading) {
    return (
      <AnimatedScreen>
        <ScreenHeader title="My Bookings" onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
        <SkeletonRows count={5} style={styles.skeleton} />
      </AnimatedScreen>
    );
  }

  const upcoming = bookings.filter((b) => isUpcoming(b.status));
  const past = bookings.filter((b) => !isUpcoming(b.status));

  return (
    <AnimatedScreen>
      <ScreenHeader
        title="My Bookings"
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      />
      <GlassOverlay
        visible={!!cancelTarget}
        title={cancelTarget?.status === 'WAITLISTED' ? 'Leave Waitlist' : 'Cancel Booking'}
        message={
          cancelTarget?.status === 'WAITLISTED'
            ? `Give up your place in the queue for ${cancelTarget.schedule.class.name}?`
            : `Cancel your booking for ${cancelTarget?.schedule.class.name ?? 'this class'}? Your place goes to the next person waiting.`
        }
        confirmLabel={cancelTarget?.status === 'WAITLISTED' ? 'Leave Waitlist' : 'Yes, Cancel'}
        cancelLabel={cancelTarget?.status === 'WAITLISTED' ? 'Stay in Line' : 'Keep Booking'}
        destructive
        loading={!!cancellingId}
        onConfirm={confirmCancel}
        onCancel={() => {
          if (!cancellingId) setCancelTarget(null);
        }}
      />

      <ScrollView
        style={styles.root}
        contentContainerStyle={[styles.content, { paddingTop: SPACING.md - 4, paddingBottom: bottomSpace }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        {error ? (
          <EmptyState
            icon="warning-outline"
            title="Couldn’t load your bookings"
            subtitle={error}
            actionLabel="Try Again"
            onAction={() => { setLoading(true); load().finally(() => setLoading(false)); }}
          />
        ) : bookings.length === 0 ? (
          <EmptyState
            icon="bookmark-outline"
            title="No classes booked yet"
            subtitle="Book a place in a class and it’ll show up here."
            actionLabel="Browse Classes"
            onAction={() => navigation.dispatch(CommonActions.navigate({ name: 'MainTabs', params: { screen: 'Classes' } }))}
          />
        ) : (
          <>
            {upcoming.length > 0 && (
              <>
                <SectionLabel zeroTop>Upcoming</SectionLabel>
                {upcoming.map((b, i) => (
                  <BookingRow
                    key={b.id}
                    booking={b}
                    index={i}
                    isPast={false}
                    colors={colors}
                    onCancelPress={setCancelTarget}
                  />
                ))}
              </>
            )}
            {past.length > 0 && (
              <>
                <SectionLabel zeroTop={upcoming.length === 0}>Past</SectionLabel>
                {past.map((b, i) => (
                  <BookingRow
                    key={b.id}
                    booking={b}
                    index={upcoming.length + i}
                    isPast
                    colors={colors}
                    onCancelPress={setCancelTarget}
                  />
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>
    </AnimatedScreen>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: GUTTER },
  skeleton: { paddingHorizontal: GUTTER, paddingTop: SPACING.md - 4 },
});

const s = StyleSheet.create({
  sectionLabel: { marginTop: SPACING.md - 2, marginBottom: SPACING.sm + 2, marginHorizontal: 2 },
  sectionLabelZero: { marginTop: 0 },
  pressed: { opacity: 0.7 },

  row: { marginBottom: ROW_GAP },
  rowPast: { opacity: 0.75 },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md - 4,
    paddingVertical: SPACING.md - 2,
    paddingHorizontal: SPACING.md,
  },
  rowCopy: { flex: 1 },

  checkinIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },

  checkinName: TYPOGRAPHY.cardTitle,
  checkinMeta: { ...TYPOGRAPHY.caption, marginTop: 2 },

});
