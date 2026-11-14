import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getCheckIns } from '../../services/member.service';
import { CheckIn, Meta } from '../../types';
import { EmptyState } from '../../components/ui/EmptyState';
import { ICON, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useActivity } from '../../context/ActivityContext';
import { dayKey, startOfDay } from '../../utils/activity';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { SectionLabel } from '../../components/ui/SectionLabel';
import { StatRow } from '../../components/ui/StatRow';
import { StatusPill } from '../../components/ui/StatusPill';
import { Skeleton, SkeletonBlock, SkeletonRows, SkeletonStats } from '../../components/ui/SkeletonLoader';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { userMessage } from '../../utils/userMessage';

/**
 * Session history, Apple Fitness "Workouts" style: a three-up summary that
 * reads from the shared activity store (so it matches Home and Challenges),
 * then the paginated history grouped by day, one card per day.
 */

type Colors = ReturnType<typeof useThemeColors>;

/* ─── Row geometry ─── */

const TILE = 40;
const ROW_PAD_X = SPACING.md;
const ROW_GAP = SPACING.sm + 4;
/** Separators start where the row's text does, like a grouped iOS list. */
const SEPARATOR_INSET = ROW_PAD_X + TILE + ROW_GAP;

/* ─── Helpers ─── */

const METHOD: Record<CheckIn['method'], { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  QR: { label: 'QR check-in', icon: 'qr-code-outline' },
  BIOMETRIC: { label: 'Biometric', icon: 'finger-print-outline' },
  MANUAL: { label: 'Manual check-in', icon: 'hand-left-outline' },
};
const FALLBACK_METHOD = { label: 'Check-in', icon: 'enter-outline' as const };

const formatClock = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

const formatMinutes = (mins: number) => {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
};

const sessionMinutes = (ci: CheckIn): number | null => {
  if (!ci.checkedOutAt) return null;
  const diff = new Date(ci.checkedOutAt).getTime() - new Date(ci.checkedInAt).getTime();
  if (isNaN(diff) || diff < 0) return null;
  return Math.round(diff / 60000);
};

const dayLabel = (iso: string): string => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const days = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
};

interface DayGroup {
  key: string;
  label: string;
  items: CheckIn[];
}

/** Groups in list order — the API returns newest first, so days stay ordered. */
const groupByDay = (checkIns: CheckIn[]): DayGroup[] => {
  const groups: DayGroup[] = [];
  const index = new Map<string, DayGroup>();
  for (const ci of checkIns) {
    const key = dayKey(ci.checkedInAt);
    let group = index.get(key);
    if (!group) {
      group = { key, label: dayLabel(ci.checkedInAt), items: [] };
      index.set(key, group);
      groups.push(group);
    }
    group.items.push(ci);
  }
  return groups;
};

/* ─── Summary ─── */

const SummaryCard: React.FC = () => {
  const { loaded, stats } = useActivity();
  const dash = '—';
  return (
    <StatRow
      items={[
        { value: loaded ? String(stats.weeklyVisits) : dash, label: 'This week' },
        { value: loaded ? formatMinutes(stats.weeklyMinutes) : dash, label: 'Active time' },
        { value: loaded ? String(stats.streak.current) : dash, label: 'Day streak' },
      ]}
    />
  );
};

/* ─── Session row ─── */

const SessionRow: React.FC<{ item: CheckIn; colors: Colors }> = ({ item, colors }) => {
  const method = METHOD[item.method] ?? FALLBACK_METHOD;
  const inProgress = !item.checkedOutAt;
  const mins = sessionMinutes(item);

  const time = inProgress
    ? `Since ${formatClock(item.checkedInAt)}`
    : `${formatClock(item.checkedInAt)} – ${formatClock(item.checkedOutAt as string)}`;

  return (
    <View
      style={s.row}
      accessible
      accessibilityLabel={`Gym session, ${time}, ${method.label}${inProgress ? ', in progress' : mins != null ? `, ${formatMinutes(mins)}` : ''}`}
    >
      <View style={[s.tile, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={method.icon} size={ICON.md} color={colors.primary} />
      </View>

      <View style={s.rowCopy}>
        <Text style={[s.rowTitle, { color: colors.text }]} numberOfLines={1}>
          Gym session
        </Text>
        <Text style={[s.rowMeta, { color: colors.textSecondary }]} numberOfLines={1}>
          {time} · {method.label}
        </Text>
      </View>

      {inProgress ? (
        <StatusPill label="In progress" tone="success" dot />
      ) : (
        <Text style={[s.duration, { color: colors.text }]}>{mins != null ? formatMinutes(mins) : '—'}</Text>
      )}
    </View>
  );
};

const DaySection: React.FC<{ group: DayGroup; colors: Colors }> = ({ group, colors }) => (
  <View>
    <SectionLabel title={group.label} style={s.sectionLabel} />
    <GlassCard noPadding>
      {group.items.map((ci, i) => (
        <View key={ci.id}>
          {i > 0 ? <View style={[s.separator, { backgroundColor: colors.cardBorder }]} /> : null}
          <SessionRow item={ci} colors={colors} />
        </View>
      ))}
    </GlassCard>
  </View>
);

/* ─── Loading skeleton: the summary card and one day of rows ─── */

const HistorySkeleton: React.FC = () => (
  <View style={s.skeleton}>
    <SkeletonStats />
    <View>
      <Skeleton>
        <SkeletonBlock width={70} height={11} style={s.skelSection} />
      </Skeleton>
      <SkeletonRows count={4} />
    </View>
  </View>
);

/* ─── Main Screen ─── */

export const CheckInsScreen: React.FC = () => {
  const bottomSpace = useBottomSpace('tab');
  const colors = useThemeColors();
  const { refresh: refreshActivity } = useActivity();

  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (pg = 1) => {
    try {
      setError(null);
      const result = await getCheckIns(pg);
      if (pg === 1) { setCheckIns(result.checkIns); } else { setCheckIns((prev) => [...prev, ...result.checkIns]); }
      setMeta(result.meta);
      setPage(pg);
    } catch (err: unknown) {
      if (pg === 1) setError(userMessage(err, 'We couldn’t load your check-ins. Pull down or tap Try Again.'));
    }
  }, []);

  useEffect(() => { load(1).finally(() => setLoading(false)); }, [load]);

  // The summary reads the shared store; reuse a recent load if one exists.
  useEffect(() => { refreshActivity().catch(() => {}); }, [refreshActivity]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([load(1), refreshActivity(true).catch(() => {})]);
    setRefreshing(false);
  }, [load, refreshActivity]);

  const loadMore = useCallback(async () => {
    if (!meta?.hasNext || loadingMore) return;
    setLoadingMore(true); await load(page + 1); setLoadingMore(false);
  }, [meta, loadingMore, load, page]);

  const groups = useMemo(() => groupByDay(checkIns), [checkIns]);

  const retry = () => { setLoading(true); load(1).finally(() => setLoading(false)); };

  return (
    <AnimatedScreen>
      <ScreenHeader title="Check-Ins" variant="large" />

      {loading ? (
        <View style={[s.content, { paddingTop: SPACING.md }]}>
          <HistorySkeleton />
        </View>
      ) : (
        <FlatList
          style={s.root}
          contentContainerStyle={[s.content, { paddingTop: SPACING.md, paddingBottom: bottomSpace }]}
          data={error ? [] : groups}
          keyExtractor={(g) => g.key}
          renderItem={({ item }) => <DaySection group={item} colors={colors} />}
          ListHeaderComponent={<SummaryCard />}
          showsVerticalScrollIndicator={false}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            error ? (
              <EmptyState
                icon="warning-outline"
                tone="error"
                title="Couldn’t load your sessions"
                subtitle={error}
                actionLabel="Try Again"
                onAction={retry}
              />
            ) : (
              <EmptyState
                icon="barbell-outline"
                title="Your first session awaits"
                subtitle="Check in at the gym and each visit lands here, with its duration and your streak."
              />
            )
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={s.footer}>
                <LoadingSpinner />
              </View>
            ) : null
          }
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
        />
      )}
    </AnimatedScreen>
  );
};

/* ─── Styles ─── */

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: SPACING.gutter, gap: SPACING.lg },

  /* Day groups */
  sectionLabel: { marginLeft: SPACING.xs },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: SEPARATOR_INSET },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ROW_GAP,
    paddingHorizontal: ROW_PAD_X,
    paddingVertical: SPACING.sm + 4,
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: { flex: 1 },
  rowTitle: TYPOGRAPHY.cardTitle,
  rowMeta: { ...TYPOGRAPHY.caption, marginTop: 2, fontVariant: ['tabular-nums'] },
  duration: { ...TYPOGRAPHY.sectionTitle, fontVariant: ['tabular-nums'] },

  footer: { paddingVertical: SPACING.md },

  /* Skeleton */
  skeleton: { gap: SPACING.lg },
  skelSection: { marginBottom: SPACING.sm + 2, marginLeft: SPACING.xs },
});
