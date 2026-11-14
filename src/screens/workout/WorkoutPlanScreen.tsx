import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { usePlans } from '../../context/PlansContext';
import { ICON, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { WorkoutDay, WorkoutExercise } from '../../types';
import { RootStackParams } from '../../navigation/AppNavigator';
import { useThemeColors } from '../../hooks/useThemeColors';
import { ScreenBackground } from '../../components/ui/ScreenBackground';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { AnimatedButton } from '../../components/ui/AnimatedButton';
import { InlineNotice } from '../../components/ui/InlineNotice';
import { StatRow } from '../../components/ui/StatRow';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { EmptyState } from '../../components/ui/EmptyState';
import { DayTabs } from '../../components/ui/DayTabs';
import { PlanLoadingState } from '../../components/ui/PlanLoadingState';

/**
 * Ported from `#screen-workout-plan` in docs/UI_PROTOTYPE.html: a 3-stat pill
 * row, a 7-day tab strip that highlights today and marks rest days, and one
 * `.wi-row` per exercise for the selected day.
 *
 * The prototype's exercise rows also carry a Done/Next/Pending status pill —
 * that requires per-set completion history the backend has no endpoint for
 * (`POST /member/activity/workouts` only logs a session-level summary, not
 * individual sets), so it isn't rendered here rather than faked with numbers
 * that would look real but aren't backed by anything.
 */

const formatUpdated = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

const WEEKDAY_MATCH = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** True when `day.day` names the same weekday as `now` — plans are generated
 * with weekday-named days (or a rest day) rather than calendar dates. */
const isToday = (day: string, now: Date): boolean => {
  const key = day.trim().toLowerCase().slice(0, 3);
  return WEEKDAY_MATCH[now.getDay()] === key;
};

const isRestDay = (day: WorkoutDay): boolean =>
  (day.exercises?.length ?? 0) === 0 || /\brest\b/i.test(day.focus ?? '');

const ExerciseRow: React.FC<{ exercise: WorkoutExercise }> = ({ exercise }) => {
  const colors = useThemeColors();
  return (
    <GlassCard innerStyle={s.wiRowInner}>
      <View style={[s.wiIcon, { backgroundColor: colors.inset }]}>
        <Ionicons name="barbell-outline" size={ICON.md} color={colors.text} />
      </View>
      <View style={s.flex1}>
        <Text style={[s.wiName, { color: colors.text }]} numberOfLines={1}>
          {exercise.name}
        </Text>
        <Text style={[s.wiMeta, { color: colors.textMuted }]}>
          {exercise.sets} sets × {exercise.reps} · rest {exercise.rest}
        </Text>
      </View>
    </GlassCard>
  );
};

export const WorkoutPlanScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const route = useRoute<RouteProp<RootStackParams, 'WorkoutPlan'>>();
  const bottomSpace = useBottomSpace();
  const { workout, loadPlan, generatePlan, setPlan, retry } = usePlans();
  const colors = useThemeColors();

  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  useEffect(() => {
    const paramPlan = route.params?.plan ?? null;
    const shouldGenerate = !!route.params?.generate;

    if (paramPlan) {
      setPlan('WORKOUT', paramPlan);
      return;
    }
    if (shouldGenerate) {
      generatePlan('WORKOUT');
      return;
    }
    loadPlan('WORKOUT');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const plan = workout.plan;
  const content = plan ? (plan.content as { weeklyPlan: WorkoutDay[] }) : null;
  const days = content?.weeklyPlan ?? [];
  const showBlockingLoader = (workout.generating || workout.loading) && days.length === 0;

  const now = useMemo(() => new Date(), []);
  const todayIndex = useMemo(() => {
    const idx = days.findIndex((d) => isToday(d.day, now));
    return idx >= 0 ? idx : 0;
  }, [days, now]);

  const activeIndex = selectedDay ?? todayIndex;
  const activeDay = days[activeIndex];

  const handleGenerateNew = useCallback(() => {
    Alert.alert(
      'Generate a fresh plan?',
      'This builds a new weekly workout split from your current fitness profile. It can take up to a minute.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Generate', onPress: () => { setSelectedDay(null); generatePlan('WORKOUT'); } },
      ],
    );
  }, [generatePlan]);

  const renderBody = () => {
    if (showBlockingLoader) {
      return (
        <PlanLoadingState
          icon="barbell-outline"
          title={workout.generating ? 'Building your workout split' : 'Loading your workout plan'}
          message={
            workout.generating
              ? 'Our AI coach is structuring your training week. This may take up to a minute.'
              : 'Fetching your saved plan…'
          }
        />
      );
    }

    if (days.length === 0) {
      return workout.error ? (
        <EmptyState
          icon="warning-outline"
          tone="error"
          title="Couldn’t load your workout plan"
          subtitle={workout.error}
          actionLabel="Try Again"
          onAction={() => retry('WORKOUT')}
        />
      ) : (
        <EmptyState
          icon="barbell-outline"
          title="No workout plan yet"
          subtitle="Generate a personalised training split from your fitness profile."
          actionLabel="Generate My Workout Plan"
          onAction={() => generatePlan('WORKOUT')}
          secondaryLabel="Update Fitness Profile"
          onSecondary={() => navigation.navigate('Onboarding')}
        />
      );
    }

    const trainingDays = days.filter((d) => !isRestDay(d));
    const totalExercises = trainingDays.reduce((sum, d) => sum + (d.exercises?.length ?? 0), 0);
    const totalSets = trainingDays.reduce(
      (sum, d) => sum + (d.exercises ?? []).reduce((s2, ex) => s2 + (ex.sets || 0), 0),
      0,
    );
    const updatedLabel = formatUpdated(plan?.createdAt);
    const activeIsRest = activeDay ? isRestDay(activeDay) : false;
    const activeIsToday = activeIndex === todayIndex;

    return (
      <ScrollView
        style={s.root}
        contentContainerStyle={[s.scroll, { paddingBottom: bottomSpace }]}
        refreshControl={
          <RefreshControl refreshing={workout.loading} onRefresh={() => loadPlan('WORKOUT', true)} tintColor={colors.primary} />
        }
      >
        {workout.generating && <InlineNotice tone="progress" message="Generating a fresh plan…" />}

        {/* ── Plan summary — every value is real ── */}
        <StatRow
          items={[
            { value: String(trainingDays.length), label: 'Days / week', icon: 'calendar-outline', iconColor: colors.primary },
            { value: String(totalExercises), label: 'Exercises', icon: 'barbell-outline', iconColor: colors.warning },
            { value: String(totalSets), label: 'Total sets', icon: 'repeat-outline', iconColor: colors.lavender },
          ]}
        />

        {/* ── Day tabs (`.daytabs`) ── */}
        <DayTabs
          activeIndex={activeIndex}
          onSelect={setSelectedDay}
          tabs={days.map((day, i) => {
            const rest = isRestDay(day);
            return {
              key: `${day.day}-${i}`,
              day: day.day.slice(0, 3),
              caption: rest ? 'Rest' : day.focus,
              disabled: rest,
              today: i === todayIndex && !rest,
            };
          })}
        />

        {/* ── Today card ── */}
        {activeDay ? (
          <GlassCard elevated style={s.todayCard} innerStyle={s.todayCardInner}>
            <Text style={[s.eyebrow, { color: colors.textMuted }]}>
              {activeIsToday ? `TODAY · ${activeDay.day.toUpperCase()}` : activeDay.day.toUpperCase()}
            </Text>
            <Text style={[s.todayTitle, { color: colors.text }]}>
              {activeIsRest ? 'Rest Day' : activeDay.focus}
            </Text>
            {!activeIsRest && (
              <Text style={[s.todaySub, { color: colors.textMuted }]}>
                {(activeDay.exercises ?? []).length} exercises planned
              </Text>
            )}
          </GlassCard>
        ) : null}

        {activeDay && !activeIsRest ? (
          <AnimatedButton
            label="Start Workout"
            onPress={() => navigation.navigate('WorkoutSession', { day: activeDay })}
            icon={<Ionicons name="play" size={ICON.sm} color={colors.white} />}
          />
        ) : null}

        {!!updatedLabel && (
          <View style={s.updatedRow}>
            <Ionicons name="time-outline" size={ICON.xs} color={colors.textMuted} />
            <Text style={[s.updatedText, { color: colors.textMuted }]}>Updated {updatedLabel}</Text>
          </View>
        )}

        {activeDay && !activeIsRest ? (
          <View style={s.exerciseList}>
            {(activeDay.exercises ?? []).map((ex, idx) => (
              <ExerciseRow key={`${ex.name}-${idx}`} exercise={ex} />
            ))}
          </View>
        ) : null}

        <AnimatedButton
          label="Generate New Plan"
          variant="secondary"
          onPress={handleGenerateNew}
          loading={workout.generating}
          statusLabels={{ pending: 'Generating…', slow: 'Still generating…' }}
          icon={<Ionicons name="sparkles" size={ICON.md} color={colors.primary} />}
        />
      </ScrollView>
    );
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="My Workout Plan"
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      />
      <View style={s.shell}>{renderBody()}</View>
    </ScreenBackground>
  );
};

const s = StyleSheet.create({
  shell: { flex: 1 },
  root: { flex: 1 },
  flex1: { flex: 1 },
  scroll: { paddingHorizontal: SPACING.gutter, paddingTop: SPACING.lg, gap: SPACING.md },

  todayCard: { marginBottom: 2 },
  todayCardInner: { padding: SPACING.md + 2 },
  eyebrow: TYPOGRAPHY.eyebrow,
  todayTitle: { ...TYPOGRAPHY.sectionTitle, marginTop: SPACING.xs },
  todaySub: { ...TYPOGRAPHY.caption, marginTop: 2 },

  updatedRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  updatedText: TYPOGRAPHY.caption,

  exerciseList: { gap: SPACING.sm },
  wiRowInner: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md - 2, padding: SPACING.md },
  wiIcon: { width: 40, height: 40, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center' },
  wiName: TYPOGRAPHY.cardTitle,
  wiMeta: { ...TYPOGRAPHY.caption, marginTop: 2 },
});
