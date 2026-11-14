import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  Pressable,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';

import {
  getActivityAnalytics,
  logWorkout,
} from '../../services/activity.service';
import { useActivity } from '../../context/ActivityContext';
import { HydrationCard } from '../../components/activity/HydrationCard';
import { GoalsSheet } from '../../components/activity/GoalsSheet';
import {
  AnalyticsDataPoint,
  WorkoutType,
} from '../../types';
import { FONTS, ICON, RADIUS, SPACING, TYPOGRAPHY, metricTint } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { shade, solidFillFor } from '../../utils/color';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { IconButton } from '../../components/ui/IconButton';
import { AnimatedChip } from '../../components/ui/AnimatedChip';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { InlineNotice } from '../../components/ui/InlineNotice';
import { Skeleton, SkeletonBlock, SkeletonCards } from '../../components/ui/SkeletonLoader';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { userMessage } from '../../utils/userMessage';
import { AppleActivityRings } from '../../components/ui/AppleActivityRings';
import { AppleBarChart } from '../../components/ui/AppleBarChart';
import { AnimatedButton } from '../../components/ui/AnimatedButton';
import { RootStackParams } from '../../navigation/AppNavigator';

const DAYS_OF_WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The IST date key of day `index` (0 = Monday) of the week starting `weekStart` (YYYY-MM-DD). */
const weekDayKey = (weekStart: string, index: number): string => {
  const d = new Date(`${weekStart}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + index);
  return d.toISOString().slice(0, 10);
};

const formatTimer = (sec: number) => {
  const mins = Math.floor(sec / 60);
  const remainderSec = sec % 60;
  return `${mins.toString().padStart(2, '0')}:${remainderSec.toString().padStart(2, '0')}`;
};

const PERIODS = [
  { key: 'DAILY', label: 'Week' },
  { key: 'MONTHLY', label: 'Month' },
] as const;

const WORKOUT_TYPES: { type: WorkoutType; label: string; icon: keyof typeof Ionicons.glyphMap; calPerMin: number }[] = [
  { type: 'HIIT', label: 'HIIT Training', icon: 'flame', calPerMin: 12 },
  { type: 'STRENGTH', label: 'Strength', icon: 'barbell', calPerMin: 8 },
  { type: 'CARDIO', label: 'Cardio', icon: 'heart', calPerMin: 10 },
  { type: 'RUNNING', label: 'Running', icon: 'walk', calPerMin: 11 },
  { type: 'YOGA', label: 'Yoga', icon: 'leaf', calPerMin: 5 },
];

export const ActivityScreen: React.FC = () => {
  const bottomSpace = useBottomSpace('screen');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const onBack = navigation.canGoBack() ? () => navigation.goBack() : undefined;
  const colors = useThemeColors();
  const onPrimary = colors.white;
  // colors.accent isn't tenant-overridden, but it's still a bright teal that
  // white fails against directly — same fix as colors.primarySolid.
  const accentSolid = solidFillFor(colors.accent);
  const onAccent = colors.white;

  // Check-ins, goals and water are the shared activity store's — the same
  // numbers Home and Challenges show.
  const { loaded, summary, water, stats, refresh } = useActivity();
  const [chartPoints, setChartPoints] = useState<AnalyticsDataPoint[]>([]);
  const [chartError, setChartError] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeMetric, setActiveMetric] = useState<'CALORIES' | 'DURATION' | 'WATER'>('CALORIES');
  const [viewMode, setViewMode] = useState<'DAILY' | 'MONTHLY'>('DAILY');

  const [isWorkoutModalOpen, setIsWorkoutModalOpen] = useState(false);
  const [selectedWorkout, setSelectedWorkout] = useState<typeof WORKOUT_TYPES[0]>(WORKOUT_TYPES[0]);
  const [isWorkoutActive, setIsWorkoutActive] = useState(false);
  const [workoutElapsedSec, setWorkoutElapsedSec] = useState(0);
  const timerRef = useRef<any>(null);

  const loadChart = useCallback(() => {
    setChartError(false);
    return getActivityAnalytics(activeMetric, viewMode)
      .then((res) => setChartPoints(res.points))
      .catch(() => {
        setChartPoints([]);
        setChartError(true);
      });
  }, [activeMetric, viewMode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([refresh(true), loadChart()]);
    } catch (err) {
      setError(userMessage(err, 'Couldn’t load your activity. Check your connection and try again.'));
    } finally {
      setLoading(false);
    }
  }, [refresh, loadChart]);

  useFocusEffect(
    useCallback(() => {
      loadData();
      // Switching metric or period reloads only the chart (below).
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  useEffect(() => {
    loadChart();
  }, [loadChart]);

  useEffect(() => {
    if (isWorkoutActive) {
      timerRef.current = setInterval(() => setWorkoutElapsedSec((prev) => prev + 1), 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isWorkoutActive]);

  const handleMetricSelect = (metric: typeof activeMetric) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    // Switch the chart in place; the full breakdown is one tap away via
    // "Details", rather than every chip throwing you onto another screen.
    setActiveMetric(metric);
  };

  const handleStartWorkoutSession = () => { setWorkoutElapsedSec(0); setIsWorkoutActive(true); };

  const closeWorkoutSheet = () => {
    setIsWorkoutActive(false);
    setWorkoutElapsedSec(0);
    setIsWorkoutModalOpen(false);
  };

  // Close, back and scrim all land here. A session with time on the clock is
  // never thrown away silently.
  const requestCloseWorkout = () => {
    if (saving) return;
    if (workoutElapsedSec === 0) {
      closeWorkoutSheet();
      return;
    }
    Alert.alert('Discard this workout?', `${formatTimer(workoutElapsedSec)} of ${selectedWorkout.label} won’t be saved.`, [
      { text: 'Keep Going', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: closeWorkoutSheet },
    ]);
  };

  const handleFinishWorkoutSession = async () => {
    setIsWorkoutActive(false);
    setSaving(true);
    const minutes = Math.max(1, Math.round(workoutElapsedSec / 60));
    const calories = Math.round(minutes * selectedWorkout.calPerMin);
    try {
      await logWorkout({
        workoutType: selectedWorkout.type,
        startTime: new Date(Date.now() - workoutElapsedSec * 1000).toISOString(),
        endTime: new Date().toISOString(),
        durationMinutes: minutes,
        caloriesBurned: calories,
        source: 'APP_TIMER',
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
      setIsWorkoutModalOpen(false);
      Alert.alert('Workout saved', `${minutes} min of ${selectedWorkout.label}, about ${calories} kcal.`);
      loadData();
    } catch (err) {
      // Keep the sheet open with the time on it, so trying again doesn't lose the session.
      Alert.alert(
        'Workout not saved',
        `${userMessage(err, 'We couldn’t reach the server.')} Your time is still here — tap Finish & Save to try again.`,
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading && !loaded) {
    return (
      <AnimatedScreen>
        <ScreenHeader title="Activity Dashboard" onBack={onBack} />
        {/* Same column as the dashboard: rings card, hydration, snapshot, banner. */}
        <Skeleton style={[styles.content, styles.skeleton]}>
          <SkeletonBlock height={144} radius={RADIUS.lg} />
          <SkeletonBlock height={120} radius={RADIUS.lg} />
          <SkeletonBlock height={96} radius={RADIUS.lg} />
          <SkeletonBlock height={78} radius={RADIUS.lg} />
        </Skeleton>
      </AnimatedScreen>
    );
  }

  if (error) {
    return (
      <AnimatedScreen>
        <ScreenHeader title="Activity Dashboard" onBack={onBack} />
        <View style={styles.stateWrap}>
          <EmptyState icon="warning-outline" tone="error" title="Couldn’t load your activity" subtitle={error} actionLabel="Try Again" onAction={loadData} />
        </View>
      </AnimatedScreen>
    );
  }

  const {
    ready,
    weeklyVisits,
    weeklyMinutes,
    weeklyCalories,
    exerciseGoal,
    calorieGoal,
    moveProgress,
    exerciseProgress,
    waterProgress,
  } = stats;

  const activeColor = metricTint(colors, activeMetric);
  // Until the summary loads, readings show a dash rather than a zero that looks real.
  const totalMinutes = ready ? `${weeklyMinutes}` : '—';
  const totalCalories = ready ? `${weeklyCalories}` : '—';
  const visitDays = summary?.week.visitDays ?? [];
  const weekStart = summary?.week.start;

  return (
    <AnimatedScreen>
      <ScreenHeader title="Activity Dashboard" onBack={onBack} />
      <ScrollView
        style={styles.root}
        contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ═══ RINGS — the three goals, each with its reading beside it ═══ */}
        <GlassCard innerStyle={styles.ringsCard}>
          <AppleActivityRings
            moveProgress={moveProgress}
            exerciseProgress={exerciseProgress}
            standProgress={waterProgress}
            size={112}
          />
          <View style={styles.ringsLegend}>
            {[
              { icon: 'flame' as const, color: metricTint(colors, 'CALORIES'), label: 'Move', value: totalCalories, goal: `/ ${calorieGoal} kcal` },
              { icon: 'fitness' as const, color: metricTint(colors, 'DURATION'), label: 'Exercise', value: totalMinutes, goal: `/ ${exerciseGoal} min` },
              { icon: 'water' as const, color: metricTint(colors, 'WATER'), label: 'Hydrate', value: (water.totalMl / 1000).toFixed(1), goal: `/ ${(water.goalMl / 1000).toFixed(1)} L` },
            ].map((r) => (
              <View key={r.label} style={styles.ringsRow}>
                <Ionicons name={r.icon} size={ICON.xs} color={r.color} />
                <Text style={[styles.ringsLabel, { color: colors.textSecondary }]}>{r.label}</Text>
                <Text style={[styles.ringsValue, { color: colors.text }]} numberOfLines={1}>
                  {r.value}
                  <Text style={[styles.ringsGoal, { color: colors.textMuted }]}> {r.goal}</Text>
                </Text>
              </View>
            ))}
            <Pressable
              onPress={() => setGoalsOpen(true)}
              hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
              style={({ pressed }) => [styles.goalsLink, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Edit goals"
            >
              <Ionicons name="options-outline" size={ICON.xs} color={colors.primary} />
              <Text style={[styles.detailsLinkText, { color: colors.primary }]}>Edit goals</Text>
            </Pressable>
          </View>
        </GlassCard>

        {/* ═══ HYDRATION — same card, same store as Home ═══ */}
        <HydrationCard />

        {/* ═══ WEEKLY SNAPSHOT — 3-stat row ═══ */}
        <View>
          <GlassCard glowColor={colors.primary} style={{ marginBottom: 0 }}>
            <View style={styles.snapshotHeader}>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">WEEKLY SNAPSHOT</Text>
              <Ionicons name="bar-chart" size={ICON.sm} color={colors.primary} />
            </View>
            <View style={styles.snapshotStatsRow}>
              <View style={styles.snapshotStat}>
                <Text style={[styles.snapshotStatValue, { color: colors.text }]}>{ready ? weeklyVisits : '—'}</Text>
                <Text style={[styles.snapshotStatLabel, { color: colors.textSecondary }]}>GYM VISITS</Text>
              </View>
              <View style={[styles.snapshotDivider, { backgroundColor: colors.inset }]} />
              <View style={styles.snapshotStat}>
                <Text style={[styles.snapshotStatValue, { color: colors.text }]}>
                  {ready && weeklyCalories >= 1000 ? `${(weeklyCalories / 1000).toFixed(1)}k` : totalCalories}
                </Text>
                <Text style={[styles.snapshotStatLabel, { color: colors.textSecondary }]}>KCAL BURNED</Text>
              </View>
              <View style={[styles.snapshotDivider, { backgroundColor: colors.inset }]} />
              <View style={styles.snapshotStat}>
                <Text style={[styles.snapshotStatValue, { color: colors.text }]}>{ready ? `${weeklyMinutes}m` : '—'}</Text>
                <Text style={[styles.snapshotStatLabel, { color: colors.textSecondary }]}>ACTIVE TIME</Text>
              </View>
            </View>
          </GlassCard>
        </View>

        {/* ═══ START WORKOUT — Premium Gradient Banner ═══ */}
        <View>
          <Pressable
            onPress={() => setIsWorkoutModalOpen(true)}
            style={({ pressed }) => [pressed && { opacity: 0.92, transform: [{ scale: 0.98 }] }]}
            accessibilityRole="button"
            accessibilityLabel="Start live workout"
            accessibilityHint="Opens a timer that tracks the session and estimated calories"
          >
            <LinearGradient
              colors={[accentSolid, shade(accentSolid, -0.18)]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.workoutBanner}
            >
              <View style={styles.workoutBannerGlow} />
              <View style={styles.workoutBannerContent}>
                <View style={styles.workoutBannerIcon}>
                  <Ionicons name="stopwatch" size={ICON.xl - 2} color={onAccent} />
                </View>
                <View style={styles.workoutBannerCopy}>
                  <Text style={[styles.workoutBannerTitle, { color: onAccent }]}>Start Live Workout</Text>
                  <Text style={[styles.workoutBannerSub, { color: `${onAccent}B8` }]}>Track session with real-time calorie burn</Text>
                </View>
                <View style={styles.workoutBannerPlayBtn} importantForAccessibility="no-hide-descendants">
                  <Ionicons name="play" size={ICON.md} color={colors.accent} />
                </View>
              </View>
            </LinearGradient>
          </Pressable>
        </View>

        {/* ═══ THIS WEEK — the API's read on the week, from real numbers ═══ */}
        {summary?.aiInsight ? (
        <View>
          <GlassCard glowColor={colors.accent}>
            <View style={styles.insightRow}>
              <View style={[styles.insightIconWrap, { backgroundColor: `${colors.accent}15` }]}>
                <Ionicons name="sparkles" size={ICON.lg} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.insightLabel, { color: colors.accent }]}>This week</Text>
                <Text style={[styles.insightBody, { color: colors.text }]}>
                  {summary.aiInsight}
                </Text>
              </View>
            </View>
          </GlassCard>
        </View>
        ) : null}

        {/* ═══ ANALYTICS & INTERACTIVE CHART ═══ */}
        <View>
          <GlassCard glowColor={activeColor}>
            {/* Header */}
            <View style={styles.analyticsHeader}>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">ANALYTICS</Text>
              <Pressable
                onPress={() => navigation.navigate('MetricDetail', { metric: activeMetric })}
                hitSlop={{ top: 14, bottom: 14, left: 10, right: 10 }}
                style={({ pressed }) => [styles.detailsLink, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Details"
                accessibilityHint="Opens the full breakdown for this metric"
              >
                <Text style={[styles.detailsLinkText, { color: colors.primary }]}>Details</Text>
                <Ionicons name="chevron-forward" size={ICON.xs} color={colors.primary} />
              </Pressable>
            </View>
            <SegmentedControl
              segments={PERIODS}
              value={viewMode}
              onChange={setViewMode}
              accessibilityLabel="Chart period"
              style={styles.periodSegment}
            />

            {/* Metric Selector — 3 tappable metric cards */}
            <View style={styles.metricCardsRow} accessibilityRole="tablist">
              {([
                { key: 'CALORIES' as const, label: 'Move', value: totalCalories, unit: 'kcal', icon: 'flame' as const, color: metricTint(colors, 'CALORIES') },
                { key: 'DURATION' as const, label: 'Exercise', value: totalMinutes, unit: 'min', icon: 'fitness' as const, color: metricTint(colors, 'DURATION') },
                { key: 'WATER' as const, label: 'Hydration', value: `${(water.totalMl / 1000).toFixed(1)}`, unit: 'L', icon: 'water' as const, color: metricTint(colors, 'WATER') },
              ]).map((m) => {
                const isActive = activeMetric === m.key;
                return (
                  <Pressable
                    key={m.key}
                    onPress={() => handleMetricSelect(m.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={`${m.label}, ${m.value} ${m.unit}`}
                    style={[
                      styles.metricCard,
                      { backgroundColor: colors.inset },
                      isActive && { backgroundColor: `${m.color}18`, borderColor: `${m.color}55` },
                    ]}
                  >
                    <Ionicons name={m.icon} size={ICON.sm} color={isActive ? m.color : colors.textMuted} />
                    <Text style={[styles.metricCardLabel, { color: colors.textMuted }]}>{m.label}</Text>
                    <Text style={[styles.metricCardValue, { color: isActive ? m.color : colors.text }]}>
                      {m.value} <Text style={styles.metricCardUnit}>{m.unit}</Text>
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Chart */}
            {chartError ? (
              <View style={styles.chartError}>
                <InlineNotice
                  tone="error"
                  message="Couldn’t load the chart. Your activity is still saved."
                  actionLabel="Retry"
                  onAction={loadChart}
                />
              </View>
            ) : (
              <AppleBarChart metricType={activeMetric} viewMode={viewMode} customData={chartPoints} />
            )}
          </GlassCard>
        </View>

        {/* ═══ WEEKLY STREAK / CONSISTENCY ═══ */}
        <View>
          <GlassCard glowColor={colors.primary}>
            <View style={styles.snapshotHeader}>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">WEEKLY CONSISTENCY</Text>
              <Ionicons name="calendar-outline" size={ICON.sm} color={colors.primary} />
            </View>

            <Text style={[styles.streakText, { color: colors.text }]}>
              You attended gym <Text style={{ fontFamily: FONTS.bodyExtra, color: colors.primary }}>{visitDays.length} {visitDays.length === 1 ? 'day' : 'days'}</Text> this week
            </Text>

            <View style={styles.daysRow}>
              {DAYS_OF_WEEK.map((day, index) => {
                const active = weekStart ? visitDays.includes(weekDayKey(weekStart, index)) : false;
                return (
                  <View
                    key={index}
                    style={styles.dayCol}
                    accessible
                    accessibilityLabel={`${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][index]}: ${active ? 'visited' : 'no visit'}`}
                  >
                    <View
                      style={[
                        styles.dayCircle,
                        {
                          backgroundColor: colors.inset,
                          borderColor: colors.insetBorder,
                        },
                        active && { backgroundColor: colors.primarySolid, borderColor: colors.primarySolid },
                      ]}
                    >
                      {active ? (
                        <Ionicons name="checkmark" size={ICON.xs} color={onPrimary} />
                      ) : (
                        <Text style={[styles.dayCircleText, { color: colors.textMuted }]}>{day}</Text>
                      )}
                    </View>
                    <Text style={[styles.dayLabel, { color: active ? colors.primary : colors.textMuted }]}>{day}</Text>
                  </View>
                );
              })}
            </View>
          </GlassCard>
        </View>
      </ScrollView>

      {/* ═══ LIVE WORKOUT SHEET ═══ */}
      <BottomSheet
        visible={isWorkoutModalOpen}
        onClose={requestCloseWorkout}
        dismissible={!saving}
        accessibilityLabel="Live workout"
        header={
          <View style={styles.modalHeader}>
            <View style={styles.modalTitleRow}>
              <Ionicons name="stopwatch-outline" size={ICON.lg} color={colors.primary} />
              <Text style={[styles.modalTitle, { color: colors.text }]} accessibilityRole="header">
                Live Workout
              </Text>
            </View>
            <IconButton
              icon="close"
              accessibilityLabel="Close live workout"
              onPress={requestCloseWorkout}
              disabled={saving}
              variant="tonal"
              size="sm"
              color={colors.textMuted}
            />
          </View>
        }
      >
        <View style={styles.sheetBody}>
          {/* Workout Type Selector */}
          <Text style={[styles.selectorLabel, { color: colors.textMuted }]}>SELECT TYPE</Text>
          <View style={styles.typeGrid}>
            {WORKOUT_TYPES.map((w, i) => (
              <AnimatedChip
                key={w.type}
                index={i}
                icon={w.icon}
                label={w.label}
                selected={selectedWorkout.type === w.type}
                onPress={() => setSelectedWorkout(w)}
                disabled={isWorkoutActive || workoutElapsedSec > 0}
                // The live-workout picker's own look, unchanged: soft primary wash when selected.
                palette={{
                  selectedBg: `${colors.primary}25`,
                  selectedBorder: colors.primary,
                  selectedText: colors.primary,
                  idleBg: colors.inset,
                  idleText: colors.text,
                  idleIcon: colors.textMuted,
                  radius: RADIUS.md,
                }}
              />
            ))}
          </View>

          {/* Stopwatch & Calorie Counter */}
          <View style={styles.timerDisplay} accessible accessibilityLiveRegion="none" accessibilityLabel={`Elapsed ${formatTimer(workoutElapsedSec)}`}>
            <Text style={[styles.timerSec, { color: colors.text }]}>{formatTimer(workoutElapsedSec)}</Text>
            <Text style={[styles.timerMeta, { color: colors.primary }]}>
              ~{Math.round(Math.max(1, workoutElapsedSec / 60) * selectedWorkout.calPerMin)} EST. KCAL
            </Text>
          </View>

          {!isWorkoutActive && workoutElapsedSec === 0 ? (
            <AnimatedButton
              label="Start Session"
              onPress={handleStartWorkoutSession}
              icon={<Ionicons name="play" size={ICON.md} color={colors.white} />}
            />
          ) : (
            <AnimatedButton
              label="Finish & Save"
              statusLabels={{ pending: 'Saving…' }}
              loading={saving}
              onPress={handleFinishWorkoutSession}
              icon={<Ionicons name="checkmark-done" size={ICON.md} color={colors.white} />}
            />
          )}
        </View>
      </BottomSheet>

      <GoalsSheet visible={goalsOpen} onClose={() => setGoalsOpen(false)} />
    </AnimatedScreen>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: SPACING.gutter, paddingTop: SPACING.md, gap: SPACING.sm },
  skeleton: { gap: SPACING.sm },
  stateWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: SPACING.gutter },
  pressed: { opacity: 0.6 },

  sectionTitle: { ...TYPOGRAPHY.eyebrow, letterSpacing: 0.6 },

  detailsLink: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 20 },
  goalsLink: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, alignSelf: 'flex-start' },
  chartError: { height: 160, justifyContent: 'center' },
  detailsLinkText: TYPOGRAPHY.captionStrong,

  /* ── RINGS ── */
  ringsCard: { flexDirection: 'row', alignItems: 'center', gap: SPACING.lg },
  ringsLegend: { flex: 1, gap: SPACING.sm + 4 },
  ringsRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  ringsLabel: { ...TYPOGRAPHY.label, width: 62 },
  ringsValue: { ...TYPOGRAPHY.sectionTitle, flex: 1, fontVariant: ['tabular-nums'] },
  ringsGoal: { ...TYPOGRAPHY.caption, fontFamily: FONTS.bodyMedium },

  /* ── WEEKLY SNAPSHOT ── */
  snapshotHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  snapshotStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.xs,
  },
  snapshotStat: { flex: 1, alignItems: 'center', gap: SPACING.xs },
  snapshotStatValue: { ...TYPOGRAPHY.metric, fontSize: 22, lineHeight: 28, fontVariant: ['tabular-nums'] },
  snapshotStatLabel: TYPOGRAPHY.micro,
  snapshotDivider: { width: 1, height: 28, marginHorizontal: SPACING.sm },

  /* ── WORKOUT BANNER ── */
  workoutBanner: { borderRadius: RADIUS.lg, padding: SPACING.md, overflow: 'hidden' },
  workoutBannerGlow: {
    position: 'absolute',
    top: -20,
    right: -20,
    width: 80,
    height: 80,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  workoutBannerContent: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm + 4 },
  workoutBannerIcon: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  workoutBannerCopy: { flex: 1, gap: 2 },
  workoutBannerTitle: { ...TYPOGRAPHY.cardTitle, fontFamily: FONTS.bodyBold, fontSize: 16 },
  workoutBannerSub: TYPOGRAPHY.captionStrong,
  workoutBannerPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.full,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* ── AI INSIGHT ── */
  insightRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm + 4 },
  insightIconWrap: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightLabel: { ...TYPOGRAPHY.cardTitle, fontFamily: FONTS.bodyBold, marginBottom: SPACING.xs },
  insightBody: { ...TYPOGRAPHY.body, fontSize: 14, lineHeight: 20 },

  /* ── ANALYTICS ── */
  analyticsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  periodSegment: { marginBottom: SPACING.sm },
  metricCardsRow: { flexDirection: 'row', gap: SPACING.xs, marginBottom: SPACING.xs },
  metricCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.xs + 2,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: SPACING.xs,
  },
  metricCardLabel: TYPOGRAPHY.micro,
  metricCardValue: { ...TYPOGRAPHY.captionStrong, fontFamily: FONTS.bodyExtra, fontSize: 13 },
  metricCardUnit: { ...TYPOGRAPHY.micro, opacity: 0.6 },

  /* ── WEEKLY STREAK ── */
  streakText: { ...TYPOGRAPHY.body, fontFamily: FONTS.bodySemi, fontSize: 14, lineHeight: 20, marginBottom: SPACING.sm },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: SPACING.xs },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  dayCircleText: { ...TYPOGRAPHY.captionStrong, fontFamily: FONTS.bodyBold, fontSize: 11 },
  dayLabel: TYPOGRAPHY.micro,

  /* ── LIVE WORKOUT SHEET ── */
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  modalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  modalTitle: TYPOGRAPHY.title,
  sheetBody: { gap: SPACING.md },
  selectorLabel: { ...TYPOGRAPHY.eyebrow, letterSpacing: 1 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  timerDisplay: { alignItems: 'center', paddingVertical: SPACING.md, gap: SPACING.xs + 2 },
  timerSec: { ...TYPOGRAPHY.display, fontFamily: FONTS.displayBold, letterSpacing: 2, fontVariant: ['tabular-nums'] },
  timerMeta: { ...TYPOGRAPHY.captionStrong, letterSpacing: 1 },
});
