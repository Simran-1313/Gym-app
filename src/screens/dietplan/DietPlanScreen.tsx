import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useAuth } from '../../context/AuthContext';
import { usePlans } from '../../context/PlansContext';
import { FONT_SIZE, ICON, SPACING, TYPOGRAPHY } from '../../config/theme';
import { DietPlanDay } from '../../types';
import { RootStackParams } from '../../navigation/AppNavigator';
import { normalizeDietPlanContent } from '../../utils/dietPlan';
import { useThemeColors } from '../../hooks/useThemeColors';
import { ScreenBackground } from '../../components/ui/ScreenBackground';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { AnimatedButton } from '../../components/ui/AnimatedButton';
import { EmptyState } from '../../components/ui/EmptyState';
import { InlineNotice } from '../../components/ui/InlineNotice';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { DayTabs } from '../../components/ui/DayTabs';
import { PlanLoadingState } from '../../components/ui/PlanLoadingState';
import { confirmOnline, useConnectivity } from '../../services/network';
import { PlanSlice, STALL_AFTER_MS } from '../../context/PlansContext';

/**
 * Ported from `#screen-diet-plan` in docs/UI_PROTOTYPE.html: a "Daily Target"
 * card with three macro rings, a 7-day tab strip (`.daytabs`), and one card
 * per meal reading as a single flowing sentence rather than a bullet list.
 */

const formatUpdated = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Each meal card gets an interface icon from its slot name (no emoji — they
 * render differently per platform and read as decoration, not UI). Falls back
 * to a fork/knife for anything that isn't one of the four usual slots. */
const MEAL_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  breakfast: 'sunny-outline',
  lunch: 'restaurant-outline',
  dinner: 'moon-outline',
  snack: 'nutrition-outline',
};

const iconFor = (name: string): keyof typeof Ionicons.glyphMap =>
  MEAL_ICON[name.trim().toLowerCase()] ?? 'restaurant-outline';

/** kcal contribution of each macro, as a % of the day's total calories —
 * derived straight from the plan's own grams (4 kcal/g protein & carbs,
 * 9 kcal/g fat), not an invented target percentage. */
const macroPercents = (macros: { proteinG: number; carbsG: number; fatG: number }, calories: number) => {
  if (!calories) return { protein: 0, carbs: 0, fat: 0 };
  return {
    protein: Math.round((macros.proteinG * 4 * 100) / calories),
    carbs: Math.round((macros.carbsG * 4 * 100) / calories),
    fat: Math.round((macros.fatG * 9 * 100) / calories),
  };
};

/** Headline + icon per failure, so "offline" never reads as "server broken". */
const errorCopy = (slice: PlanSlice): { title: string; icon: 'cloud-offline-outline' | 'server-outline' | 'warning-outline' | 'time-outline' } => {
  switch (slice.errorKind) {
    case 'offline':
      return { title: 'You’re offline', icon: 'cloud-offline-outline' };
    case 'unreachable':
    case 'server':
      return { title: 'Service unavailable', icon: 'server-outline' };
    case 'timeout':
      return {
        title: slice.errorSource === 'generate' ? 'Generation took too long' : 'Server is slow to respond',
        icon: 'time-outline',
      };
    default:
      return {
        title: slice.errorSource === 'generate' ? 'Couldn’t generate your plan' : 'Couldn’t load your diet plan',
        icon: 'warning-outline',
      };
  }
};

const MealCard: React.FC<{ meal: DietPlanDay['meals'][0] }> = ({ meal }) => {
  const colors = useThemeColors();
  const items = Array.isArray(meal.items) ? meal.items : [];

  return (
    <GlassCard innerStyle={s.mealCardInner}>
      <View style={s.mealHeader}>
        <View style={s.mealTitleRow}>
          <Ionicons name={iconFor(meal.name)} size={ICON.sm} color={colors.textSecondary} />
          <Text style={[s.mealName, { color: colors.text }]}>{meal.name}</Text>
        </View>
        <Text style={[s.mealCal, { color: colors.textMuted }]}>{meal.calories} kcal</Text>
      </View>
      {items.length > 0 ? (
        <Text style={[s.mealDesc, { color: colors.textMuted }]}>{items.join(', ')}</Text>
      ) : null}
    </GlassCard>
  );
};

export const DietPlanScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const route = useRoute<RouteProp<RootStackParams, 'DietPlan'>>();
  const bottomSpace = useBottomSpace();
  const { user, refreshUser } = useAuth();
  const colors = useThemeColors();
  const { diet, loadPlan, generatePlan, setPlan, retry } = usePlans();
  const { isOffline } = useConnectivity();

  const [selectedDay, setSelectedDay] = useState(0);

  // Hydrate once on mount — never re-run on context updates (prevents flicker).
  // A generation started during onboarding is tracked by PlansContext, which
  // keeps watching for the plan whether or not this screen is open.
  useEffect(() => {
    const paramPlan = route.params?.plan ?? null;
    const shouldGenerate = !!route.params?.generate;

    if (paramPlan) {
      setPlan('DIET', paramPlan);
      return;
    }
    if (shouldGenerate) {
      generatePlan('DIET');
      return;
    }
    loadPlan('DIET');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const plan = diet.plan;
  const content = plan ? normalizeDietPlanContent(plan.content) : null;
  const cameFromOnboarding = !user?.isOnboarded || !!route.params?.fromOnboarding;

  // Re-render once the watched generation counts as stalled, to offer a retry.
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (!diet.awaitingSince) {
      setStalled(false);
      return;
    }
    const remaining = diet.awaitingSince + STALL_AFTER_MS - Date.now();
    if (remaining <= 0) {
      setStalled(true);
      return;
    }
    setStalled(false);
    const t = setTimeout(() => setStalled(true), remaining);
    return () => clearTimeout(t);
  }, [diet.awaitingSince]);

  const handleRetry = useCallback(async () => {
    // Re-check before spending a request; the connectivity event may be stale.
    await confirmOnline();
    await retry('DIET');
  }, [retry]);

  const handleGenerateNew = useCallback(() => {
    if (isOffline) {
      Alert.alert('You’re offline', 'Connect to the internet to generate a new plan. Your current plan stays available.');
      return;
    }
    Alert.alert(
      'Generate a fresh plan?',
      'This builds a new 7-day diet plan from your current fitness profile. It can take up to a minute.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate',
          onPress: async () => {
            setSelectedDay(0);
            await generatePlan('DIET');
          },
        },
      ],
    );
  }, [generatePlan, isOffline]);

  const handleDone = async () => {
    await refreshUser();

    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    if (navigation.getState()?.routeNames.includes('MainTabs')) {
      navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'MainTabs' }] }));
    }
  };
  // refreshUser is a network call — lock the button while it runs so a
  // second tap can't navigate twice.
  const continueAction = useAsyncAction(handleDone);

  const renderBody = () => {
    if (!content && diet.generating) {
      return (
        <PlanLoadingState
          icon="nutrition-outline"
          title="Building your diet plan"
          message={
            isOffline
              ? 'You’re offline. We’ll check on your plan as soon as you reconnect.'
              : 'Our AI nutritionist is balancing your meals and macros. This usually takes under a minute.'
          }
          hint="You can keep using the app — your plan will be here when it’s ready."
        >
          {stalled && !isOffline ? (
            <AnimatedButton label="Taking too long? Try Again" onPress={handleRetry} />
          ) : null}
          {navigation.canGoBack() ? (
            <AnimatedButton label="Keep Exploring" variant="secondary" onPress={() => navigation.goBack()} />
          ) : null}
        </PlanLoadingState>
      );
    }

    if (!content && (diet.loading || !diet.loaded)) {
      return (
        <PlanLoadingState
          icon="nutrition-outline"
          title="Loading your diet plan"
          message="Fetching your saved plan…"
        />
      );
    }

    if (!content && diet.error) {
      const copy = errorCopy(diet);
      return (
        <EmptyState
          icon={copy.icon}
          tone="error"
          title={copy.title}
          subtitle={diet.error}
          actionLabel={diet.errorSource === 'generate' ? 'Try Generating Again' : 'Try Again'}
          onAction={handleRetry}
          secondaryLabel={diet.errorKind === 'validation' ? 'Update Fitness Profile' : undefined}
          onSecondary={diet.errorKind === 'validation' ? () => navigation.navigate('Onboarding') : undefined}
        />
      );
    }

    if (!content) {
      // A plan exists but its content isn't in a shape we can render — say
      // so honestly rather than presenting it as a working plan.
      if (plan) {
        return (
          <EmptyState
            icon="warning-outline"
            title="This plan couldn’t be displayed"
            subtitle="The saved plan is incomplete. Generate a fresh one from your fitness profile."
            actionLabel="Generate New Plan"
            onAction={() => generatePlan('DIET')}
          />
        );
      }
      return (
        <EmptyState
          icon="nutrition-outline"
          title="No diet plan yet"
          subtitle="Generate a personalised 7-day diet plan from your fitness profile."
          actionLabel={isOffline ? 'Connect to Generate' : 'Generate My Diet Plan'}
          onAction={() => (isOffline ? handleRetry() : generatePlan('DIET'))}
          secondaryLabel="Update Fitness Profile"
          onSecondary={() => navigation.navigate('Onboarding')}
        />
      );
    }

    const activeDay = content.days[selectedDay] ?? content.days[0];
    const updatedLabel = formatUpdated(plan?.createdAt);
    const pct = macroPercents(content.macros, content.calories);

    return (
      <ScrollView
        style={s.root}
        contentContainerStyle={[s.scroll, { paddingBottom: bottomSpace }]}
        refreshControl={
          <RefreshControl
            refreshing={diet.loading}
            onRefresh={() => {
              if (!isOffline) loadPlan('DIET', true);
            }}
            tintColor={colors.primary}
          />
        }
      >
        {diet.generating && (
          <InlineNotice tone="progress" message="Generating a fresh plan… you can leave this screen." />
        )}

        {diet.fromCache && (
          <InlineNotice
            tone="warning"
            icon="cloud-offline-outline"
            // Same warning wash this banner always had.
            style={{ backgroundColor: `${colors.warning}12`, borderColor: `${colors.warning}40` }}
            message={
              diet.errorKind === 'offline'
                ? 'You’re offline — showing the copy saved on this device. It’ll refresh when you reconnect.'
                : 'Couldn’t reach the server — showing the copy saved on this device. Pull down to refresh.'
            }
          />
        )}

        {!diet.generating && diet.errorSource === 'generate' && diet.error && (
          <InlineNotice
            tone="error"
            style={{ backgroundColor: `${colors.danger}10`, borderColor: `${colors.danger}40` }}
            message="Couldn’t generate a new plan. Your previous plan is still here."
            actionLabel="Retry"
            onAction={handleRetry}
          />
        )}

        {/* ── Daily Target ──
            The calorie readout and the three rings used to share one row
            (`justifyContent:'space-between'`, neither side allowed to shrink
            or wrap): on a narrow phone the two together need more width than
            the card has, and since nothing could give, the third ring was
            simply clipped by the card's edge. Stacking them — calories on
            their own row, rings on a full-width row below — means the rings
            always have the whole card's width to themselves, on any device,
            with no cropping possible regardless of screen size. */}
        <GlassCard elevated style={s.targetCard} innerStyle={s.targetCardInner}>
          <Text style={[s.eyebrow, { color: colors.textMuted }]}>DAILY TARGET</Text>
          <Text style={[s.targetValue, { color: colors.text }]}>
            {content.calories.toLocaleString('en-IN')}{' '}
            <Text style={[s.targetUnit, { color: colors.textMuted }]}>kcal</Text>
          </Text>
          <View style={s.ringsRow}>
            <ProgressRing progress={pct.protein / 100} size={68} strokeWidth={6} color={colors.primary} value={`${pct.protein}%`} label="Protein" />
            <ProgressRing progress={pct.carbs / 100} size={68} strokeWidth={6} color={colors.warning} value={`${pct.carbs}%`} label="Carbs" />
            <ProgressRing progress={pct.fat / 100} size={68} strokeWidth={6} color={colors.lavender} value={`${pct.fat}%`} label="Fat" />
          </View>
          {!!updatedLabel && (
            <View style={s.updatedRow}>
              <Ionicons name="time-outline" size={ICON.xs} color={colors.textMuted} />
              <Text style={[s.updatedText, { color: colors.textMuted }]}>Updated {updatedLabel}</Text>
            </View>
          )}
        </GlassCard>

        {/* ── Day tabs (`.daytabs`) ── */}
        <DayTabs
          activeIndex={selectedDay}
          onSelect={setSelectedDay}
          tabs={content.days.map((day, i) => ({
            key: day.day,
            day: day.day.slice(0, 3),
            caption: String(i + 1),
          }))}
        />

        <View key={selectedDay} style={s.mealList}>
          {(activeDay.meals ?? []).map((meal, idx) => (
            <MealCard key={`${meal.name}-${idx}`} meal={meal} />
          ))}
        </View>

        <AnimatedButton
          label="Generate New Plan"
          variant="secondary"
          onPress={handleGenerateNew}
          loading={diet.generating}
          statusLabels={{ pending: 'Generating…', slow: 'Still generating…' }}
          icon={<Ionicons name="sparkles" size={ICON.md} color={colors.primary} />}
        />

        {cameFromOnboarding && (
          <AnimatedButton
            label="Continue to App"
            onPress={continueAction.run}
            status={continueAction.status}
            errorText={continueAction.error}
            statusLabels={{ pending: 'Opening…', error: 'Try again' }}
          />
        )}
      </ScrollView>
    );
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="My Diet Plan"
        // The onboarding flow reaches this screen with nothing to go back to
        // (headerBackVisible: false on that route) — same rule here.
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      />
      <View style={s.shell}>{renderBody()}</View>
    </ScreenBackground>
  );
};

const s = StyleSheet.create({
  shell: { flex: 1 },
  root: { flex: 1 },
  scroll: { paddingHorizontal: SPACING.gutter, paddingTop: SPACING.lg, gap: SPACING.md },

  targetCard: { marginBottom: 2 },
  targetCardInner: { padding: SPACING.md + 2 },
  eyebrow: TYPOGRAPHY.eyebrow,
  targetValue: { ...TYPOGRAPHY.hero, fontSize: FONT_SIZE.xxxl, lineHeight: 36, marginTop: SPACING.xs + 2 },
  targetUnit: TYPOGRAPHY.label,
  // Full card width, evenly distributed — see the comment above the JSX for
  // why this moved off the calorie readout's row.
  ringsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: SPACING.md + 4 },
  updatedRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginTop: SPACING.md - 4 },
  updatedText: TYPOGRAPHY.caption,

  mealList: { gap: SPACING.sm + 2 },
  mealCardInner: { padding: SPACING.md, gap: SPACING.sm },
  mealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mealTitleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexShrink: 1 },
  mealName: TYPOGRAPHY.cardTitle,
  mealCal: TYPOGRAPHY.caption,
  mealDesc: TYPOGRAPHY.bodySm,
});
