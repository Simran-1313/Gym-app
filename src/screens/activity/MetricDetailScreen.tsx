import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

import { getActivityAnalytics } from '../../services/activity.service';
import { AnalyticsDataPoint } from '../../types';
import { FONTS, ICON, RADIUS, SPACING, TYPOGRAPHY, metricTint } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { InlineNotice } from '../../components/ui/InlineNotice';
import { SectionLabel } from '../../components/ui/SectionLabel';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Skeleton, SkeletonBlock } from '../../components/ui/SkeletonLoader';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { AppleBarChart } from '../../components/ui/AppleBarChart';
import { RootStackParams } from '../../navigation/AppNavigator';

type Metric = 'CALORIES' | 'DURATION' | 'WATER';
type Period = 'HOURLY' | 'DAILY' | 'MONTHLY';

/**
 * Prototype's D/W/M/Y segmented control has no real yearly granularity in
 * this API — `getActivityAnalytics` only accepts HOURLY/DAILY/MONTHLY — so
 * this is a 3-way Day/Week/Month segment, not a 4th fabricated option.
 */
const SEGMENTS: { key: Period; label: string }[] = [
  { key: 'HOURLY', label: 'Day' },
  { key: 'DAILY', label: 'Week' },
  { key: 'MONTHLY', label: 'Month' },
];

const PERIOD_CONTEXT: Record<Period, string> = {
  HOURLY: 'Today',
  DAILY: 'This week',
  MONTHLY: 'Last 6 months',
};

export const METRIC_TITLES: Record<Metric, string> = {
  CALORIES: 'Calories',
  DURATION: 'Active Minutes',
  WATER: 'Water',
};

const METRIC_META: Record<Metric, { about: string }> = {
  CALORIES: {
    about:
      "Your daily calorie burn reflects energy spent through workouts and everyday movement — useful for judging whether you're in a deficit or surplus for your goals.",
  },
  DURATION: {
    about:
      'Active minutes track the time you spend in logged workouts and sessions — a measure of consistency and volume, not just intensity.',
  },
  WATER: {
    about:
      'Staying hydrated supports recovery, performance, and everyday energy — logging your intake helps you build a consistent habit.',
  },
};

/** Switching metric happens here, in place — not by backing out to Activity
 *  and drilling into a different screen. */
const METRIC_TABS: { key: Metric; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'CALORIES', label: 'Move', icon: 'flame' },
  { key: 'DURATION', label: 'Exercise', icon: 'fitness' },
  { key: 'WATER', label: 'Hydration', icon: 'water' },
];

const sum = (points: AnalyticsDataPoint[]) => points.reduce((total, p) => total + p.value, 0);

/** Formats a real computed total next to the unit the API returned for it. */
const formatHeadline = (metric: Metric, total: number, unit: string): string => {
  if (metric === 'WATER' && total >= 1000 && /ml/i.test(unit)) {
    return `${(total / 1000).toLocaleString('en-US', { maximumFractionDigits: 2 })}L`;
  }
  const rounded = Math.round(total * 100) / 100;
  return `${rounded.toLocaleString('en-US')} ${unit}`;
};

type MetricDetailRoute = RouteProp<RootStackParams, 'MetricDetail'>;

export const MetricDetailScreen: React.FC = () => {
  const bottomSpace = useBottomSpace('screen');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const colors = useThemeColors();
  const { params } = useRoute<MetricDetailRoute>();
  const metric = params.metric;
  const meta = METRIC_META[metric];
  const onBack = navigation.canGoBack() ? () => navigation.goBack() : undefined;

  const [period, setPeriod] = useState<Period>('HOURLY');
  const [chartPoints, setChartPoints] = useState<AnalyticsDataPoint[]>([]);
  const [chartUnit, setChartUnit] = useState('');
  const [weeklyPoints, setWeeklyPoints] = useState<AnalyticsDataPoint[]>([]);
  const [weeklyUnit, setWeeklyUnit] = useState('');
  const [loading, setLoading] = useState(true);
  // Failures are shown, not swallowed: a zero headline would look like real data.
  const [chartError, setChartError] = useState(false);
  const [weeklyError, setWeeklyError] = useState(false);

  // Chart + headline number always come from the same call, for the currently
  // selected segment — never mixed with a different source.
  const loadChart = useCallback(async (p: Period) => {
    setChartError(false);
    try {
      const res = await getActivityAnalytics(metric, p);
      setChartPoints(res.points);
      setChartUnit(res.unit);
    } catch (err) {
      console.log('[MetricDetailScreen] chart load error:', err);
      setChartPoints([]);
      setChartError(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metric]);

  // The "7-day overview" strip is always week-scoped (DAILY), independent of
  // whichever segment the chart above is currently showing.
  const loadWeekly = useCallback(async () => {
    setWeeklyError(false);
    try {
      const res = await getActivityAnalytics(metric, 'DAILY');
      setWeeklyPoints(res.points);
      setWeeklyUnit(res.unit);
    } catch (err) {
      console.log('[MetricDetailScreen] weekly load error:', err);
      setWeeklyPoints([]);
      setWeeklyError(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metric]);

  const loadAll = useCallback(() => {
    setLoading(true);
    return Promise.all([loadChart(period), loadWeekly()]).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadChart, loadWeekly, period]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metric]);

  useEffect(() => {
    loadChart(period);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period]);

  const handleMetricSelect = (m: Metric) => {
    if (m === metric) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    navigation.setParams({ metric: m });
  };

  if (loading && chartPoints.length === 0 && !chartError) {
    return (
      <AnimatedScreen>
        <ScreenHeader title={METRIC_TITLES[metric]} onBack={onBack} />
        {/* Tabs, headline, segment, chart, summary — the page's own shape. */}
        <Skeleton style={[styles.content, styles.skeleton]}>
          <SkeletonBlock height={44} radius={RADIUS.full} />
          <SkeletonBlock width="50%" height={34} />
          <SkeletonBlock height={44} radius={RADIUS.md} />
          <SkeletonBlock height={220} radius={RADIUS.lg} />
          <SkeletonBlock height={72} radius={RADIUS.lg} />
        </Skeleton>
      </AnimatedScreen>
    );
  }

  // Both requests failed: nothing on this page would be real.
  if (!loading && chartError && weeklyError) {
    return (
      <AnimatedScreen>
        <ScreenHeader title={METRIC_TITLES[metric]} onBack={onBack} />
        <View style={styles.stateWrap}>
          <EmptyState
            icon="cloud-offline-outline"
            tone="error"
            title={`Couldn’t load your ${METRIC_TITLES[metric].toLowerCase()}`}
            subtitle="Your logged activity is safe. We just couldn’t reach the server to chart it."
            actionLabel="Try Again"
            onAction={loadAll}
          />
        </View>
      </AnimatedScreen>
    );
  }

  const headlineTotal = sum(chartPoints);
  const headlineText = formatHeadline(metric, headlineTotal, chartUnit || '');

  const weeklyTotal = sum(weeklyPoints);
  const mostActive = weeklyPoints.reduce<AnalyticsDataPoint | null>(
    (best, p) => (!best || p.value > best.value ? p : best),
    null,
  );
  const leastActive = weeklyPoints.reduce<AnalyticsDataPoint | null>(
    (worst, p) => (!worst || p.value < worst.value ? p : worst),
    null,
  );

  return (
    <AnimatedScreen>
      <ScreenHeader title={METRIC_TITLES[metric]} onBack={onBack} />
      <ScrollView
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          { paddingTop: SPACING.md, paddingBottom: bottomSpace },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* `.metric-num{ font-size:36px; font-weight:800 }` — headline block.
            Prototype's source-tag ("via Apple Health") is dropped entirely:
            this app has no wearable/HealthKit integration, so there is no
            real data source to attribute the number to. */}
        <View style={styles.metricTabs} accessibilityRole="tablist">
          {METRIC_TABS.map((t) => {
            const active = t.key === metric;
            const tint = metricTint(colors, t.key);
            return (
              <Pressable
                key={t.key}
                onPress={() => handleMetricSelect(t.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t.label}
                style={({ pressed }) => [
                  styles.metricTab,
                  {
                    backgroundColor: active ? `${tint}1F` : pressed ? colors.cardPressed : colors.surface,
                    borderColor: active ? `${tint}66` : colors.cardBorder,
                  },
                ]}
              >
                <Ionicons name={t.icon} size={ICON.sm} color={active ? tint : colors.textMuted} />
                <Text
                  style={[styles.metricTabText, { color: active ? colors.text : colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.headlineBlock}>
          <Text style={[styles.metricNum, { color: colors.text }]}>{chartError ? '—' : headlineText}</Text>
          <Text style={[styles.metricContext, { color: colors.textMuted }]}>
            {PERIOD_CONTEXT[period]}
          </Text>
        </View>

        <SegmentedControl
          segments={SEGMENTS}
          value={period}
          onChange={setPeriod}
          accessibilityLabel="Chart period"
          style={styles.segmented}
        />

        {/* `.chart-card{ padding:18px 16px 12px; margin:16px 0 }` — reuses the
            same bar chart the Activity dashboard's ANALYTICS card uses, so
            the visual language matches and the live re-draw when switching
            segments comes for free from its existing layout animation.
            The prototype's dual-line Today-vs-Yesterday comparison chart is
            not implemented: `getActivityAnalytics` returns one series for
            the requested period, with no previous-period series to compare
            against, and fabricating a second line would violate "preserve
            real data end to end". */}
        <GlassCard style={styles.chartCard} innerStyle={styles.chartCardInner}>
          {chartError ? (
            <View style={styles.chartError}>
              <InlineNotice
                tone="error"
                message="Couldn’t load this chart. Your activity is still saved."
                actionLabel="Retry"
                onAction={() => loadChart(period)}
              />
            </View>
          ) : (
            // The chart only knows week vs month axes; Day and Week both use its daily axis.
            <AppleBarChart
              metricType={metric}
              viewMode={period === 'MONTHLY' ? 'MONTHLY' : 'DAILY'}
              customData={chartPoints}
            />
          )}
        </GlassCard>

        {/* `.section-row{ margin:24px 2px 12px }`, overridden to 6px top here
            since the chart card above it already carries a 16px margin. */}
        <SectionLabel title="7-day overview" variant="heading" style={styles.sectionRow} />

        {/* `.summary-strip{ display:grid; grid-template-columns:1fr 1fr 1fr; padding:16px 0 }` */}
        {weeklyError ? (
          <InlineNotice
            tone="error"
            message="Couldn’t load the 7-day overview."
            actionLabel="Retry"
            onAction={loadWeekly}
          />
        ) : (
        <GlassCard style={styles.summaryCard} innerStyle={styles.summaryInner}>
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryValue, { color: colors.text }]}>
              {formatHeadline(metric, weeklyTotal, weeklyUnit || '')}
            </Text>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Total</Text>
          </View>
          <View style={[styles.summaryItem, styles.summaryDivider, { borderLeftColor: colors.cardBorder }]}>
            <Text style={[styles.summaryValue, { color: colors.text }]}>
              {mostActive?.displayValue ?? '—'}
            </Text>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Most active</Text>
          </View>
          <View style={[styles.summaryItem, styles.summaryDivider, { borderLeftColor: colors.cardBorder }]}>
            <Text style={[styles.summaryValue, { color: colors.text }]}>
              {leastActive?.displayValue ?? '—'}
            </Text>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Least active</Text>
          </View>
        </GlassCard>
        )}

        {/* `.about-block{ font-size:12.5px; line-height:1.65; padding:16px 2px 24px }` */}
        <Text style={[styles.aboutBlock, { color: colors.textMuted }]}>
          <Text style={[styles.aboutBold, { color: colors.text }]}>
            About {METRIC_TITLES[metric].toLowerCase()}.{' '}
          </Text>
          {meta.about}
        </Text>
      </ScrollView>
    </AnimatedScreen>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: SPACING.gutter },
  skeleton: { paddingTop: SPACING.md, gap: SPACING.md },
  stateWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: SPACING.gutter },

  metricTabs: { flexDirection: 'row', gap: SPACING.sm },
  metricTab: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  metricTabText: { ...TYPOGRAPHY.label, fontFamily: FONTS.bodySemi },

  headlineBlock: { marginTop: SPACING.lg, marginHorizontal: 2, marginBottom: SPACING.xs },
  metricNum: { ...TYPOGRAPHY.hero, fontFamily: FONTS.displayBold, fontVariant: ['tabular-nums'] },
  metricContext: { ...TYPOGRAPHY.label, marginTop: SPACING.xs + 2 },

  segmented: { marginTop: SPACING.md, marginBottom: SPACING.xs },

  chartCard: { marginVertical: SPACING.md },
  chartCardInner: { paddingTop: 18, paddingHorizontal: SPACING.md, paddingBottom: SPACING.sm + 4 },
  chartError: { minHeight: 160, justifyContent: 'center' },

  sectionRow: { marginTop: SPACING.xs + 2, marginHorizontal: 2, marginBottom: SPACING.sm + 4 },

  summaryCard: { marginBottom: 0 },
  summaryInner: {
    flexDirection: 'row',
    paddingVertical: SPACING.md,
    paddingHorizontal: 0,
  },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryDivider: { borderLeftWidth: StyleSheet.hairlineWidth * 1.5 },
  summaryValue: { ...TYPOGRAPHY.sectionTitle, fontVariant: ['tabular-nums'] },
  summaryLabel: { ...TYPOGRAPHY.caption, fontFamily: FONTS.bodyMedium, marginTop: 2 },

  aboutBlock: {
    ...TYPOGRAPHY.bodySm,
    lineHeight: 20,
    paddingTop: SPACING.md,
    paddingHorizontal: 2,
    paddingBottom: SPACING.lg,
  },
  aboutBold: { fontFamily: FONTS.bodyBold },
});
