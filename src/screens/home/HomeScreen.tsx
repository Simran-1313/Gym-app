import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Dimensions,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, useNavigation, useFocusEffect } from '@react-navigation/native';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import Svg, { Circle, G } from 'react-native-svg';
import Animated, { LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import { useAuth } from '../../context/AuthContext';
import {
  BLUR,
  DARK_COLORS,
  FONTS,
  ICON,
  INPUT,
  RADIUS,
  SPACING,
  TYPOGRAPHY,
  type ThemeColors,
} from '../../config/theme';
import { DURATION, EASING } from '../../config/motion';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { useThemeColors } from '../../hooks/useThemeColors';
import { AnalyticsDataPoint, MemberProfile, MemberSubscription } from '../../types';
import { getNotifications, getProfile } from '../../services/member.service';
import { getActivityAnalytics } from '../../services/activity.service';
import { getMembership } from '../../services/subscription.service';
import { useActivity } from '../../context/ActivityContext';
import { HydrationCard } from '../../components/activity/HydrationCard';
import { nextMilestone, startOfDay } from '../../utils/activity';
import { RootStackParams, TabParams } from '../../navigation/AppNavigator';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { SectionLabel } from '../../components/ui/SectionLabel';
import { GlassCard } from '../../components/ui/GlassCard';
import { FitnessAvatar } from '../../components/ui/FitnessAvatar';
import { GymLogo } from '../../components/ui/GymLogo';
import { SceneryBackdrop } from '../../components/ui/SceneryBackdrop';
import { GlowLineChart } from '../../components/ui/GlowLineChart';
import { MOTIVATIONAL_QUOTES } from '../../constants/quotes';

type HomeNavProp = CompositeNavigationProp<
  BottomTabNavigationProp<TabParams, 'Home'>,
  NativeStackNavigationProp<RootStackParams>
>;

const { width: SCREEN_W } = Dimensions.get('window');
const GUTTER = SPACING.gutter;
const CARD_W = SCREEN_W - GUTTER * 2;

/** Accent used on the photographic hero. Fixed to the bright lime in both
 *  themes — light mode's deep olive disappears against the dark photo. */
const HERO_ACCENT = DARK_COLORS.primary;

/** Height of the fixed top bar's content row (38pt controls + 10pt bottom pad). */
const HEADER_ROW_H = 48;
/** Scroll content starts this far below the safe-area top: bar row + a breathing gap. */
const HEADER_CLEARANCE = HEADER_ROW_H + SPACING.sm + 2;

/** BMI pip slides between readings — timed, no overshoot. */
const PIP_TRANSITION = LinearTransition.duration(DURATION.base)
  .easing(EASING.enter)
  .reduceMotion(ReduceMotion.System);

/** The IST calendar date of an instant, YYYY-MM-DD — the API buckets days in India time. */
const istKey = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 10);

const addDaysKey = (key: string, days: number) => {
  const d = new Date(`${key}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const daysRemaining = (endDate: string) => {
  const diff = new Date(endDate).getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
};

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
};

const greetingIcon = (): keyof typeof Ionicons.glyphMap => {
  const h = new Date().getHours();
  if (h < 12) return 'partly-sunny-outline';
  if (h < 17) return 'sunny-outline';
  return 'moon-outline';
};

/* ─────────────────────── Sub-components ─────────────────────── */

/** Text links ("View Details") are ~20pt tall; this brings them to a 44pt target. */
const LINK_SLOP = { top: 12, bottom: 12, left: 8, right: 8 };

/** One of the four stat tiles under the hero. */
const MetricTile: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  status: string;
  tint: string;
  colors: ThemeColors;
  isDark: boolean;
  onPress?: () => void;
  delay: number;
}> = ({ icon, label, value, status, tint, colors, isDark, onPress, delay }) => (
  <View style={styles.tileWrap}>
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}, ${status}`}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: pressed ? colors.cardPressed : colors.surface,
          borderColor: colors.cardBorder,
        },
      ]}
    >
      <View style={[styles.tileIcon, { backgroundColor: `${tint}1F` }]}>
        <Ionicons name={icon} size={ICON.sm} color={tint} />
      </View>
      <Text style={[styles.tileLabel, { color: colors.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.tileValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <View style={styles.tileStatusRow}>
        <View style={[styles.tileDot, { backgroundColor: tint }]} />
        <Text style={[styles.tileStatus, { color: colors.textMuted }]} numberOfLines={1}>
          {status}
        </Text>
      </View>
    </Pressable>
  </View>
);

/** A day marker in the weekly strip: hollow when idle, teal arc when trained. */
const DayRing: React.FC<{
  label: string;
  progress: number;
  isToday: boolean;
  colors: ThemeColors;
}> = ({ label, progress, isToday, colors }) => {
  const size = isToday ? 30 : 24;
  const r = size / 2 - 2.5;
  const circumference = 2 * Math.PI * r;

  return (
    <View style={styles.dayCol}>
      <Text
        style={[
          styles.dayLabel,
          {
            color: isToday ? colors.text : colors.textMuted,
            fontFamily: isToday ? FONTS.bodySemi : FONTS.bodyMedium,
          },
        ]}
      >
        {label}
      </Text>
      <View style={styles.dayRingSlot}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={colors.textFaint}
            strokeWidth={2.5}
            fill="none"
          />
          {progress > 0 && (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={colors.primary}
              strokeWidth={2.5}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - Math.min(1, progress))}
              // Start the arc at 12 o'clock instead of 3 o'clock.
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          )}
        </Svg>
      </View>
      {isToday && <Text style={[styles.dayToday, { color: colors.primary }]}>Today</Text>}
    </View>
  );
};

/** Small ring gauge behind the hero's bolt icon — the energy score drawn as an
 *  arc, not just a static badge, so the number on the left has a visual echo. */
const EnergyDial: React.FC<{ progress: number }> = ({ progress }) => {
  const size = 44;
  const r = size / 2 - 4;
  const circumference = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.18)" strokeWidth={3.5} fill="none" />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={HERO_ACCENT}
            strokeWidth={3.5}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - Math.min(1, Math.max(0, progress)))}
          />
        </G>
      </Svg>
      <View style={StyleSheet.absoluteFill}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="flash" size={ICON.sm} color={HERO_ACCENT} />
        </View>
      </View>
    </View>
  );
};

/* ─────────────────────── Screen ─────────────────────── */

export const HomeScreen: React.FC = () => {
  const { user, refreshUser, gym, theme, hasFeature } = useAuth();
  const nav = useNavigation<HomeNavProp>();
  const insets = useSafeAreaInsets();
  const bottomSpace = useBottomSpace('tab');
  const isDark = theme === 'dark';
  const colors = useThemeColors();
  const onPrimary = colors.white;

  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  // Check-ins, goals, water and streak come from the shared activity store,
  // so this screen, Activity and Challenges always show the same numbers.
  const { checkIns, summary, water, stats, refresh: refreshActivity } = useActivity();
  const [sub, setSub] = useState<MemberSubscription | null>(null);
  const [unread, setUnread] = useState(0);
  // Last 7 days (IST) from the API: calories feed the sparkline, minutes the week strip.
  const [dailyCalories, setDailyCalories] = useState<AnalyticsDataPoint[]>([]);
  const [dailyMinutes, setDailyMinutes] = useState<AnalyticsDataPoint[]>([]);

  // The BMI card's weight/height steppers used to open on fake defaults
  // (75kg/175cm) regardless of the signed-in member's real stats — showing a
  // BMI computed from someone else's numbers as if it were theirs. They now
  // seed from the real profile once it loads, and the card hides until then
  // rather than show a number that isn't the member's.
  const [weight, setWeight] = useState<number | null>(null);
  const [height, setHeight] = useState<number | null>(null);

  const loadActivityData = useCallback(async (force = false) => {
    try {
      const [profileRes] = await Promise.all([
        getProfile(),
        refreshActivity(force),
        // Each of these is optional on Home: a failure leaves its card as it was.
        getMembership().then((m) => setSub(m.subscription)).catch(() => {}),
        getNotifications(1, 1).then((n) => setUnread(n.unreadCount)).catch(() => {}),
        getActivityAnalytics('CALORIES', 'DAILY').then((r) => setDailyCalories(r.points)).catch(() => {}),
        getActivityAnalytics('DURATION', 'DAILY').then((r) => setDailyMinutes(r.points)).catch(() => {}),
      ]);
      if (profileRes) {
        setProfile(profileRes);
        setWeight((w) => w ?? profileRes.weight);
        setHeight((h) => h ?? profileRes.height);
      }
    } catch (e) {
      console.log('Failed to fetch home activity data:', e);
    }
  }, [refreshActivity]);

  useFocusEffect(
    useCallback(() => {
      loadActivityData();
    }, [loadActivityData]),
  );

  const activeDays = sub?.status === 'ACTIVE' ? daysRemaining(sub.endDate) : 0;

  /* ── Derived activity figures ── */

  const {
    ready,
    weeklyVisits,
    weeklyMinutes: totalMinutes,
    weeklyCalories: totalCalories,
    moveProgress,
    exerciseProgress,
    waterProgress,
  } = stats;
  const waterLogged = water.totalMl;
  const waterGoal = water.goalMl;
  const streak = stats.streak.current;

  // Composite readiness score. There is no wearable integration, so this is an
  // average of the three goals the backend does track — not a sensor reading.
  const energyScore = Math.round(
    ((moveProgress + exerciseProgress + waterProgress) / 3) * 100,
  );

  const energyCopy =
    energyScore >= 75
      ? 'Strong momentum. Keep going.'
      : energyScore >= 40
        ? 'Good momentum. Keep going.'
        : 'Just getting started today.';

  /** Per-day calories for the last 7 days, oldest first — feeds the sparkline. */
  const dailySeries = useMemo(
    () => (dailyCalories.length ? dailyCalories.map((p) => p.value) : Array(7).fill(0)),
    [dailyCalories],
  );

  /** Mon–Sun strip for the weekly progress card, in India time like the API's week. */
  const weekDays = useMemo(() => {
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const minutesByDay = new Map(
      dailyMinutes.filter((p) => p.timestamp).map((p) => [istKey(p.timestamp as string), p.value]),
    );
    const todayKey = istKey(new Date().toISOString());
    let monday = summary?.week.start;
    if (!monday) {
      const today = startOfDay(new Date());
      monday = addDaysKey(todayKey, -((today.getDay() + 6) % 7));
    }
    return labels.map((label, i) => {
      const key = addDaysKey(monday as string, i);
      return {
        label,
        progress: Math.min(1, (minutesByDay.get(key) ?? 0) / 45),
        isToday: key === todayKey,
      };
    });
  }, [dailyMinutes, summary]);

  // null until the real profile has loaded — see the weight/height state above.
  const hasBmiInputs = weight != null && height != null;
  const bmi = hasBmiInputs ? (weight / Math.pow(height / 100, 2)).toFixed(1) : '—';
  const bmiValue = hasBmiInputs ? parseFloat(bmi) : 0;
  let bmiCategory = 'Normal';
  let bmiColor: string = colors.success;
  if (hasBmiInputs && bmiValue < 18.5) {
    bmiCategory = 'Underweight';
    bmiColor = colors.info;
  } else if (hasBmiInputs && bmiValue > 30) {
    bmiCategory = 'Obese';
    bmiColor = colors.danger;
  } else if (hasBmiInputs && bmiValue > 25) {
    bmiCategory = 'Overweight';
    bmiColor = colors.warning;
  }

  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000,
  );
  const quote = MOTIVATIONAL_QUOTES[dayOfYear % MOTIVATIONAL_QUOTES.length];

  /* ── Handlers ── */

  const requireProfile = (): boolean => {
    if (!user?.isOnboarded) {
      Alert.alert(
        'Profile Required',
        'Complete your fitness profile before generating AI plans.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Set Up Profile', onPress: () => nav.navigate('Onboarding') },
        ],
      );
      return false;
    }
    return true;
  };

  const openRootScreen = (name: 'DietPlan' | 'WorkoutPlan') => {
    nav.dispatch(CommonActions.navigate({ name }));
  };

  const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

  const handleCreateDiet = () => {
    if (!requireProfile()) return;
    openRootScreen('DietPlan');
  };

  const handleCreateWorkout = () => {
    tap();
    if (!requireProfile()) return;
    openRootScreen('WorkoutPlan');
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshUser(), loadActivityData(true)]);
    setRefreshing(false);
  }, [refreshUser, loadActivityData]);

  // The hero's backdrop is a photograph: it cannot recolour, so that card is a
  // dark media surface in both themes and its copy is always light. The workout
  // card is still vector art that follows the theme, hence the two sets.
  const onPhoto = colors.white;
  const onPhotoMuted = 'rgba(255,255,255,0.68)';
  const onPhotoRule = 'rgba(255,255,255,0.16)';
  const onPhotoFill = 'rgba(255,255,255,0.10)';

  const onArt = colors.text;
  const onArtMuted = colors.textSecondary;
  const onArtRule = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,29,45,0.12)';
  const onArtFill = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,29,45,0.05)';

  const headerTop = Math.max(insets.top, 12);

  return (
    <AnimatedScreen noBackground>
      {/* ── Fixed top bar ── */}
      <View style={[styles.header, { paddingTop: headerTop }]}>
        <BlurView
          {...(isDark ? BLUR.dark : BLUR.light)}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={
            isDark
              ? ['rgba(8,11,17,0.95)', 'rgba(8,11,17,0.55)']
              : ['rgba(245,247,250,0.96)', 'rgba(245,247,250,0.6)']
          }
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <GymLogo name={gym?.name} logo={gym?.logo} size={30} />
            <Text style={[styles.wordmark, { color: colors.text }]} numberOfLines={1}>
              {(gym?.name ?? 'Clasendra').toUpperCase()}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => {
                tap();
                setUnread(0);
                nav.navigate('Notifications');
              }}
              hitSlop={3}
              accessibilityRole="button"
              accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: pressed ? colors.cardPressed : colors.surface,
                  borderColor: colors.cardBorder,
                },
              ]}
            >
              <Ionicons name="notifications-outline" size={ICON.md} color={colors.text} />
              {unread > 0 ? (
                <View style={[styles.bellBadge, { backgroundColor: colors.danger, borderColor: colors.surface }]}>
                  <Text style={styles.bellBadgeText}>{unread > 9 ? '9+' : unread}</Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              onPress={() => {
                tap();
                nav.navigate('Profile');
              }}
              hitSlop={3}
              accessibilityRole="button"
              accessibilityLabel="Your profile"
            >
              <FitnessAvatar name={user?.name} uri={user?.avatarUrl} size={38} />
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.root}
        contentContainerStyle={{
          paddingBottom: bottomSpace,
          paddingTop: headerTop + HEADER_CLEARANCE,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            progressViewOffset={headerTop + HEADER_CLEARANCE}
          />
        }
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
      >
        {/* ── Greeting + streak ── */}
        <View style={styles.greetBlock}>
          <View style={styles.greetCopy}>
            <View style={styles.greetRow}>
              <Ionicons name={greetingIcon()} size={ICON.sm} color={colors.textSecondary} />
              <Text style={[styles.greetLabel, { color: colors.textSecondary }]}>
                {greeting()},
              </Text>
            </View>
            <Text style={[styles.greetName, { color: colors.text }]} numberOfLines={1}>
              {user?.name?.split(' ')[0] ?? 'Member'}
            </Text>
            <Text style={[styles.greetQuote, { color: colors.textMuted }]} numberOfLines={2}>
              {quote}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              tap();
              nav.navigate('Challenges');
            }}
            accessibilityRole="button"
            accessibilityLabel={`${streak} day streak. Open challenges`}
            style={({ pressed }) => [
              styles.streakPill,
              {
                backgroundColor: pressed ? colors.cardPressed : colors.surface,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <Ionicons name="flame" size={ICON.sm} color={colors.tint.energy} />
            <View style={styles.streakCopy}>
              <Text style={[styles.streakTitle, { color: colors.text }]}>
                {streak} Day{streak === 1 ? '' : 's'}
              </Text>
              <Text style={[styles.streakSub, { color: colors.textMuted }]}>
                {(() => {
                  const next = nextMilestone(streak);
                  if (!next) return 'All badges unlocked';
                  const left = next.days - streak;
                  return `${left} day${left === 1 ? '' : 's'} to ${next.name}`;
                })()}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={ICON.xs} color={colors.textMuted} />
          </Pressable>
        </View>

        {/* ── Membership status (`.sub-status-card`) ── */}
        {sub ? (
          <View style={styles.block}>
            <Pressable
              onPress={() => {
                tap();
                nav.navigate('Membership');
              }}
              accessibilityRole="button"
              accessibilityHint="Opens your membership"
              style={({ pressed }) => [
                styles.subStatusCard,
                {
                  backgroundColor: pressed ? colors.cardPressed : colors.surfaceElevated,
                  borderColor: colors.cardBorder,
                },
              ]}
            >
              <View
                style={[
                  styles.subStatusDot,
                  { backgroundColor: sub.status === 'ACTIVE' ? colors.success : colors.warning },
                ]}
              />
              <View style={styles.subStatusCopy}>
                <Text style={[styles.subStatusTitle, { color: colors.text }]} numberOfLines={1}>
                  {sub.planName} · {sub.status === 'ACTIVE' ? 'Active' : sub.status.charAt(0) + sub.status.slice(1).toLowerCase()}
                </Text>
                <Text style={[styles.subStatusSub, { color: colors.textMuted }]} numberOfLines={1}>
                  {sub.balanceDue > 0
                    ? `₹${sub.balanceDue.toLocaleString('en-IN')} due · pay at the front desk`
                    : sub.status === 'ACTIVE'
                      ? `Ends in ${activeDays} day${activeDays === 1 ? '' : 's'}`
                      : sub.status === 'FROZEN'
                        ? 'Paused for now'
                        : 'See your membership'}
                </Text>
              </View>
              <Text style={[styles.subStatusCta, { color: colors.primary }]}>View</Text>
            </Pressable>
          </View>
        ) : null}

        {/* ── Hero: today's energy ── */}
        <View style={styles.block}>
          <Pressable
            onPress={() => {
              tap();
              nav.navigate('Activity');
            }}
            accessibilityRole="button"
            accessibilityLabel={`Today's energy ${energyScore} percent. ${energyCopy} Open activity dashboard`}
            style={({ pressed }) => [
              styles.heroCard,
              { borderColor: colors.cardBorder, opacity: pressed ? 0.94 : 1 },
            ]}
          >
            <SceneryBackdrop variant="mountains" />

            <View style={styles.heroTop}>
              <View style={styles.heroCopy}>
                <Text style={[styles.eyebrow, { color: onPhotoMuted }]}>
                  TODAY'S ENERGY
                </Text>
                <Text style={[styles.heroValue, { color: onPhoto }]}>{energyScore}%</Text>
                <Text style={[styles.heroSub, { color: onPhotoMuted }]}>
                  {energyCopy}
                </Text>
              </View>

              <EnergyDial progress={energyScore / 100} />
            </View>

            <GlowLineChart
              data={dailySeries}
              color={HERO_ACCENT}
              width={CARD_W}
              height={68}
              style={styles.heroChart}
            />

            <View style={[styles.heroFooter, { borderTopColor: onPhotoRule }]}>
              {[
                { label: 'Calories', value: ready ? `${totalCalories}` : '—' },
                { label: 'Active Time', value: ready ? `${totalMinutes} min` : '—' },
                { label: 'Gym Visits', value: ready ? `${weeklyVisits}` : '—' },
              ].map((stat, i) => (
                <View
                  key={stat.label}
                  style={[
                    styles.heroStat,
                    i > 0 && { borderLeftWidth: 1, borderLeftColor: onPhotoRule },
                  ]}
                >
                  <Text style={[styles.heroStatLabel, { color: onPhotoMuted }]}>
                    {stat.label}
                  </Text>
                  <Text style={[styles.heroStatValue, { color: onPhoto }]}>{stat.value}</Text>
                </View>
              ))}
              <View style={[styles.heroArrow, { backgroundColor: 'rgba(199,255,74,0.18)' }]}>
                <Ionicons name="arrow-forward" size={ICON.sm} color={HERO_ACCENT} />
              </View>
            </View>
          </Pressable>
        </View>

        {/* ── Metric tiles ── */}
        <View style={[styles.block, styles.tileGrid]}>
          <MetricTile
            icon="flame"
            label="Calories"
            value={
              !ready ? '—' : totalCalories >= 1000 ? `${(totalCalories / 1000).toFixed(1)}k` : `${totalCalories}`
            }
            status={ready ? `${Math.round(moveProgress * 100)}% of weekly goal` : 'This week'}
            tint={colors.tint.energy}
            colors={colors}
            isDark={isDark}
            onPress={() => nav.navigate('MetricDetail', { metric: 'CALORIES' })}
            delay={90}
          />
          <MetricTile
            icon="fitness"
            label="Active"
            value={ready ? `${totalMinutes}m` : '—'}
            status={ready ? `${Math.round(exerciseProgress * 100)}% of weekly goal` : 'This week'}
            tint={colors.tint.recovery}
            colors={colors}
            isDark={isDark}
            onPress={() => nav.navigate('MetricDetail', { metric: 'DURATION' })}
            delay={120}
          />
          <MetricTile
            icon="water"
            label="Hydration"
            value={`${(waterLogged / 1000).toFixed(1)}L`}
            status={waterLogged >= waterGoal ? 'Goal met' : `of ${(waterGoal / 1000).toFixed(1)}L`}
            tint={colors.tint.hydration}
            colors={colors}
            isDark={isDark}
            onPress={() => nav.navigate('MetricDetail', { metric: 'WATER' })}
            delay={150}
          />
          <MetricTile
            icon="trophy"
            label="Gym Visits"
            value={ready ? `${weeklyVisits}` : '—'}
            status="This week"
            tint={colors.tint.oxygen}
            colors={colors}
            isDark={isDark}
            onPress={() => nav.navigate('CheckIns')}
            delay={180}
          />
        </View>

        {/* ── Today's workout — AI plans are a gym plan feature ── */}
        {hasFeature('aiFeatures') ? (
        <View style={styles.block}>
          <View
            style={[
              styles.workoutCard,
              { borderColor: colors.cardBorder },
            ]}
          >
            <SceneryBackdrop variant="equipment" scrimStrength={1.1} />

            <View style={styles.workoutBody}>
              <Text style={[styles.eyebrow, { color: onArtMuted }]}>
                TODAY'S WORKOUT
              </Text>
              <Text style={[styles.workoutTitle, { color: onArt }]} numberOfLines={1}>
                {user?.isOnboarded ? 'Your Training Split' : 'Build Your Plan'}
              </Text>
              <Text style={[styles.workoutMeta, { color: onArtMuted }]}>
                {user?.isOnboarded ? 'Your plan for today' : 'Personalised by AI'}
              </Text>

              <Pressable
                onPress={handleCreateWorkout}
                accessibilityRole="button"
                accessibilityLabel="View workout plan"
                style={({ pressed }) => [
                  styles.workoutBtn,
                  {
                    backgroundColor: pressed ? onArtRule : onArtFill,
                    borderColor: onArtRule,
                  },
                ]}
              >
                <Text style={[styles.workoutBtnText, { color: onArt }]}>View Plan</Text>
                <Ionicons name="arrow-forward" size={ICON.xs} color={onArt} />
              </Pressable>
            </View>

            {/* Same action as "View Plan" — a large thumb target, hidden from
                screen readers so the action isn't announced twice. */}
            <Pressable
              onPress={handleCreateWorkout}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={({ pressed }) => [
                styles.playFab,
                { backgroundColor: colors.primarySolid, transform: [{ scale: pressed ? 0.93 : 1 }] },
              ]}
            >
              <Ionicons name="play" size={ICON.lg} color={onPrimary} style={styles.playGlyph} />
            </Pressable>
          </View>
        </View>
        ) : null}

        {/* ── Weekly progress ── */}
        <View style={styles.block}>
          <GlassCard>
            <View style={styles.weekHead}>
              <View style={styles.weekTitleRow}>
                <View style={[styles.weekIcon, { backgroundColor: colors.primarySoft }]}>
                  <Ionicons name="stats-chart" size={ICON.xs} color={colors.primary} />
                </View>
                <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">Weekly Progress</Text>
              </View>
              <Pressable
                onPress={() => nav.navigate('Activity')}
                hitSlop={LINK_SLOP}
                style={styles.sectionAction}
                accessibilityRole="button"
                accessibilityLabel="View weekly progress details"
              >
                <Text style={[styles.sectionActionText, { color: colors.textSecondary }]}>
                  View Details
                </Text>
                <Ionicons name="chevron-forward" size={ICON.xs} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.weekStrip}>
              {weekDays.map((d) => (
                <DayRing
                  key={d.label}
                  label={d.label}
                  progress={d.progress}
                  isToday={d.isToday}
                  colors={colors}
                />
              ))}
            </View>
          </GlassCard>
        </View>

        {/* ── Coach insight — the API's read on the week; tap through to the
            coach when the gym has it, otherwise to the activity detail ── */}
        {summary?.aiInsight ? (
        <View style={styles.block}>
          <Pressable
            onPress={() => {
              tap();
              if (hasFeature('aiFeatures')) nav.navigate('Chat');
              else nav.navigate('Activity');
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.coachCard,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.primaryBorder,
                opacity: pressed ? 0.88 : 1,
              },
            ]}
          >
            <View style={[styles.coachIcon, { backgroundColor: colors.primarySolid }]}>
              <Ionicons name="sparkles" size={ICON.sm} color={onPrimary} />
            </View>
            <View style={styles.coachCopy}>
              <Text style={[styles.coachTitle, { color: colors.primary }]}>
                {hasFeature('aiFeatures') ? 'Your Coach' : 'This Week'}
              </Text>
              <Text style={[styles.coachText, { color: colors.text }]} numberOfLines={3}>
                {summary.aiInsight}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={ICON.sm} color={colors.primary} />
          </Pressable>
        </View>
        ) : null}

        {/* ── Hydration ── */}
        <View style={styles.block}>
          <HydrationCard />
        </View>

        {/* ── Quick actions ── */}
        <View style={styles.block}>
          <SectionLabel title="Quick Actions" variant="heading" style={styles.quickActionsLabel} />
          <View style={styles.actionGrid}>
            {(
              [
                { title: 'Diet Plan', icon: 'nutrition', tint: colors.tint.recovery, onPress: handleCreateDiet, feature: 'aiFeatures' },
                { title: 'Classes', icon: 'calendar', tint: colors.tint.hydration, onPress: () => nav.navigate('Classes'), feature: 'classes' },
                { title: 'Body Profile', icon: 'body', tint: colors.tint.energy, onPress: () => nav.navigate('Onboarding'), feature: null },
                { title: 'Membership', icon: 'card', tint: colors.tint.oxygen, onPress: () => nav.navigate('Membership'), feature: null },
                { title: 'Store', icon: 'bag-handle', tint: colors.tint.sleep, onPress: () => nav.navigate('Products'), feature: 'pos' },
              ] as const
            )
              // Only what this gym's plan includes; four at most, to keep the grid even.
              .filter((a) => a.feature === null || hasFeature(a.feature))
              .slice(0, 4)
              .map((a, i) => (
              <View key={a.title} style={styles.actionWrap}>
                <Pressable
                  onPress={() => {
                    tap();
                    a.onPress();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={a.title}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    {
                      backgroundColor: pressed ? colors.cardPressed : colors.surface,
                      borderColor: colors.cardBorder,
                    },
                  ]}
                >
                  <View style={[styles.actionIcon, { backgroundColor: `${a.tint}1F` }]}>
                    <Ionicons name={a.icon} size={ICON.md} color={a.tint} />
                  </View>
                  <Text style={[styles.actionLabel, { color: colors.text }]} numberOfLines={1}>
                    {a.title}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
        </View>

        {/* ── Upcoming class ── */}
        <View style={styles.block}>
          <Pressable
            onPress={() => {
              tap();
              nav.navigate('Classes');
            }}
            accessibilityRole="button"
            accessibilityLabel="Book a class. See this week's schedule"
            style={({ pressed }) => [
              styles.upcomingCard,
              {
                backgroundColor: pressed ? colors.cardPressed : colors.surface,
                borderColor: colors.cardBorder,
              },
            ]}
          >
            <View style={[styles.upcomingIcon, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="calendar" size={ICON.md} color={colors.primary} />
            </View>
            <View style={styles.upcomingCopy}>
              <Text style={[styles.upcomingTitle, { color: colors.text }]}>Book a Class</Text>
              <Text style={[styles.upcomingSub, { color: colors.textMuted }]}>
                See this week's schedule
              </Text>
            </View>
            <View style={[styles.upcomingCta, { backgroundColor: colors.primarySolid }]}>
              <Text style={[styles.upcomingCtaText, { color: onPrimary }]}>Browse</Text>
            </View>
          </Pressable>
        </View>

        {/* ── BMI — hidden until the real profile loads, rather than open on
             placeholder weight/height that could read as the member's own ── */}
        {hasBmiInputs && weight != null && height != null ? (
        <View style={styles.block}>
          <GlassCard>
            <View style={styles.weekHead}>
              <View style={styles.weekTitleRow}>
                <View style={[styles.weekIcon, { backgroundColor: `${bmiColor}1F` }]}>
                  <Ionicons name="body" size={ICON.xs} color={bmiColor} />
                </View>
                <Text style={[styles.cardTitle, { color: colors.text }]} accessibilityRole="header">Body Mass Index</Text>
              </View>
              <View style={[styles.bmiBadge, { backgroundColor: `${bmiColor}1F` }]}>
                <Text style={[styles.bmiBadgeText, { color: bmiColor }]}>{bmiCategory}</Text>
              </View>
            </View>

            <View style={styles.bmiRow}>
              {/* Fixed-width so the digit count (BMI can read "9.5" one moment
                  and "24.7" the next as weight/height change) never nudges
                  the steppers beside it — that width swing was the root
                  cause of the +/- buttons visibly shifting per tap.
                  tabular-nums keeps even same-length values from
                  micro-jittering, since most fonts don't give every digit
                  the same width by default. */}
              <View style={styles.bmiHero}>
                <Text
                  style={[styles.bmiValue, { color: colors.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {bmi}
                </Text>
                <Text style={[styles.bmiUnit, { color: colors.textMuted }]}>kg/m²</Text>
              </View>

              <View style={styles.bmiControls}>
                {(
                  [
                    { label: 'Weight (kg)', name: 'weight', unit: 'kg', value: weight, set: setWeight, min: 30, max: 250 },
                    { label: 'Height (cm)', name: 'height', unit: 'cm', value: height, set: setHeight, min: 100, max: 230 },
                  ] as const
                ).map((c) => {
                  const atMin = c.value <= c.min;
                  const atMax = c.value >= c.max;
                  return (
                    <View key={c.label} style={styles.bmiControl}>
                      <Text style={[styles.bmiControlLabel, { color: colors.textMuted }]}>
                        {c.label}
                      </Text>
                      <View style={[styles.bmiStepper, { backgroundColor: colors.inset }]}>
                        <Pressable
                          hitSlop={4}
                          disabled={atMin}
                          accessibilityRole="button"
                          accessibilityLabel={`Decrease ${c.name}`}
                          accessibilityHint={`Currently ${c.value} ${c.unit}`}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            c.set((v) => Math.max(c.min, (v ?? c.min) - 1));
                          }}
                          style={({ pressed }) => [
                            styles.bmiStepBtn,
                            pressed && !atMin && { backgroundColor: colors.cardPressed },
                          ]}
                        >
                          <Ionicons
                            name="remove"
                            size={ICON.md}
                            color={atMin ? colors.textFaint : colors.textSecondary}
                          />
                        </Pressable>
                        <Text
                          style={[styles.bmiControlValue, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {c.value}
                        </Text>
                        <Pressable
                          hitSlop={4}
                          disabled={atMax}
                          accessibilityRole="button"
                          accessibilityLabel={`Increase ${c.name}`}
                          accessibilityHint={`Currently ${c.value} ${c.unit}`}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            c.set((v) => Math.min(c.max, (v ?? c.max) + 1));
                          }}
                          style={({ pressed }) => [
                            styles.bmiStepBtn,
                            pressed && !atMax && { backgroundColor: colors.cardPressed },
                          ]}
                        >
                          <Ionicons
                            name="add"
                            size={ICON.md}
                            color={atMax ? colors.textFaint : colors.primary}
                          />
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            <View style={styles.bmiScale}>
              <View style={[styles.bmiSeg, { backgroundColor: colors.info, flex: 1.85 }]} />
              <View style={[styles.bmiSeg, { backgroundColor: colors.success, flex: 0.65 }]} />
              <View style={[styles.bmiSeg, { backgroundColor: colors.warning, flex: 0.5 }]} />
              <View style={[styles.bmiSeg, { backgroundColor: colors.danger, flex: 1 }]} />
              <Animated.View
                layout={PIP_TRANSITION}
                style={[
                  styles.bmiPip,
                  {
                    left: `${Math.min(97, Math.max(0, ((bmiValue - 10) / 30) * 100))}%`,
                    backgroundColor: colors.text,
                  },
                ]}
              />
            </View>
          </GlassCard>
        </View>
        ) : null}
      </ScrollView>
    </AnimatedScreen>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },

  /* Header */
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: GUTTER,
    height: HEADER_ROW_H,
    paddingBottom: SPACING.sm + 2,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm + 2, flexShrink: 1 },
  // The one branded header in the app: a letter-spaced wordmark instead of a title.
  wordmark: { ...TYPOGRAPHY.sectionTitle, fontSize: 15, letterSpacing: 2.6, flexShrink: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm + 2 },
  bellBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: RADIUS.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: { color: DARK_COLORS.white, fontSize: 10, lineHeight: 12, fontFamily: FONTS.bodyBold },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },

  /* Layout */
  block: { paddingHorizontal: GUTTER, marginBottom: SPACING.md },

  /* Greeting */
  greetBlock: {
    paddingHorizontal: GUTTER,
    paddingTop: SPACING.sm,
    marginBottom: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  greetCopy: { flex: 1 },
  greetRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs + 2 },
  greetLabel: { ...TYPOGRAPHY.body, fontFamily: FONTS.bodyMedium },
  greetName: { ...TYPOGRAPHY.hero, marginTop: 1 },
  greetQuote: { ...TYPOGRAPHY.bodySm, marginTop: 2 },

  // `.sub-status-card` — a slim membership-renewal nudge above the hero.
  subStatusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    minHeight: 56,
    paddingVertical: SPACING.sm + 4,
    paddingHorizontal: SPACING.md,
  },
  subStatusDot: { width: 8, height: 8, borderRadius: RADIUS.full, flexShrink: 0 },
  subStatusCopy: { flex: 1 },
  subStatusTitle: { ...TYPOGRAPHY.label, fontFamily: FONTS.bodyBold },
  subStatusSub: { ...TYPOGRAPHY.caption, fontSize: 11, lineHeight: 14, marginTop: 2 },
  subStatusCta: { ...TYPOGRAPHY.captionStrong, fontFamily: FONTS.bodyBold },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: INPUT.hitTarget,
    paddingLeft: SPACING.sm + 4,
    paddingRight: SPACING.sm + 2,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    marginTop: SPACING.xs,
  },
  streakCopy: { alignItems: 'flex-start' },
  streakTitle: { ...TYPOGRAPHY.label, fontFamily: FONTS.bodySemi, fontSize: 14, letterSpacing: -0.2 },
  streakSub: { ...TYPOGRAPHY.caption, fontSize: 11, lineHeight: 14, marginTop: 1 },

  /* Hero */
  heroCard: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    minHeight: 250,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: SPACING.md + 2,
    paddingBottom: 0,
  },
  heroCopy: { flex: 1 },
  eyebrow: { ...TYPOGRAPHY.eyebrow },
  heroValue: { ...TYPOGRAPHY.display, marginTop: SPACING.xs + 2 },
  heroSub: { ...TYPOGRAPHY.body, marginTop: 2 },
  heroBadge: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  heroChart: { marginTop: -6 },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    // Pinned: the card's minHeight exceeds its content, and without this the
    // footer floats mid-card with a strip of artwork stranded below the rule.
    marginTop: 'auto',
    borderTopWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
    gap: SPACING.xs,
  },
  heroStat: { flex: 1, paddingHorizontal: SPACING.sm },
  heroStatLabel: { ...TYPOGRAPHY.caption, fontSize: 11, lineHeight: 14 },
  heroStatValue: { ...TYPOGRAPHY.sectionTitle, fontSize: 15, lineHeight: 20, marginTop: 2 },
  heroArrow: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Metric tiles */
  tileGrid: { flexDirection: 'row', gap: SPACING.sm },
  tileWrap: { flex: 1 },
  tile: {
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    padding: SPACING.sm + 2,
    minHeight: 108,
  },
  tileIcon: {
    width: 26,
    height: 26,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  tileLabel: { ...TYPOGRAPHY.caption, fontSize: 11, lineHeight: 14 },
  tileValue: { ...TYPOGRAPHY.title, fontSize: 20, lineHeight: 26, letterSpacing: -0.5, marginTop: 2 },
  tileStatusRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginTop: SPACING.xs + 2 },
  tileDot: { width: 5, height: 5, borderRadius: RADIUS.full },
  tileStatus: { ...TYPOGRAPHY.micro, fontFamily: FONTS.body, letterSpacing: 0, flex: 1 },

  /* Today's workout */
  workoutCard: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth * 1.5,
    minHeight: 172,
    justifyContent: 'flex-end',
  },
  workoutBody: { padding: SPACING.md + 2, paddingRight: 88 },
  workoutTitle: { ...TYPOGRAPHY.title, marginTop: SPACING.xs + 2 },
  workoutMeta: { ...TYPOGRAPHY.bodySm, marginTop: 2 },
  // Same 44pt height as AnimatedButton size="sm"; keeps its on-artwork colours.
  workoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    alignSelf: 'flex-start',
    height: INPUT.hitTarget,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    marginTop: SPACING.md,
  },
  workoutBtnText: { ...TYPOGRAPHY.label, fontFamily: FONTS.bodySemi },
  playGlyph: { marginLeft: 2 },
  playFab: {
    position: 'absolute',
    right: SPACING.md + 2,
    bottom: SPACING.md + 2,
    width: 54,
    height: 54,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Cards */
  cardTitle: TYPOGRAPHY.sectionTitle,
  weekHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  weekTitleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flexShrink: 1 },
  weekIcon: {
    width: 26,
    height: 26,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionsLabel: { marginBottom: SPACING.sm + 2 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sectionActionText: TYPOGRAPHY.label,

  /* Weekly strip */
  weekStrip: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', flex: 1 },
  dayLabel: { ...TYPOGRAPHY.caption, fontSize: 11, lineHeight: 14 },
  dayRingSlot: { height: 32, justifyContent: 'center', marginTop: SPACING.sm },
  dayToday: { ...TYPOGRAPHY.micro, fontFamily: FONTS.bodyMedium, letterSpacing: 0, marginTop: 2 },

  /* Coach */
  coachCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 4,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  coachIcon: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachCopy: { flex: 1 },
  coachTitle: { ...TYPOGRAPHY.captionStrong, fontSize: 13, marginBottom: 2 },
  coachText: TYPOGRAPHY.bodySm,

  /* Quick actions */
  actionGrid: { flexDirection: 'row', gap: SPACING.sm },
  actionWrap: { flex: 1 },
  actionBtn: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.xs + 2,
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  actionLabel: { ...TYPOGRAPHY.caption, fontFamily: FONTS.bodyMedium, fontSize: 11, lineHeight: 14 },

  /* Upcoming */
  upcomingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 4,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth * 1.5,
  },
  upcomingIcon: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upcomingCopy: { flex: 1 },
  upcomingTitle: TYPOGRAPHY.sectionTitle,
  upcomingSub: { ...TYPOGRAPHY.caption, marginTop: 2 },
  // Decorative: the whole card is the target.
  upcomingCta: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: RADIUS.full },
  upcomingCtaText: { ...TYPOGRAPHY.captionStrong, fontSize: 13 },

  /* BMI */
  bmiBadge: { paddingHorizontal: SPACING.sm + 2, paddingVertical: SPACING.xs, borderRadius: RADIUS.full },
  bmiBadgeText: { ...TYPOGRAPHY.captionStrong, fontSize: 11, lineHeight: 14 },
  bmiRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.lg, marginTop: SPACING.xs },
  // Fixed width: the widest realistic reading ("250.0") at this size/weight
  // never needs more room than this, so the steppers beside it hold still.
  bmiHero: { width: 96 },
  bmiValue: { ...TYPOGRAPHY.hero, fontSize: 40, lineHeight: 46, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  bmiUnit: { ...TYPOGRAPHY.caption, fontFamily: FONTS.bodyMedium, marginTop: 2 },
  bmiControls: { flex: 1, gap: SPACING.sm + 4 },
  bmiControl: {},
  bmiControlLabel: { ...TYPOGRAPHY.caption, fontFamily: FONTS.bodyMedium, fontSize: 11, lineHeight: 14, marginBottom: SPACING.xs + 2 },
  bmiStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.xs,
  },
  // Fixed square touch targets — an Ionicon at a fixed `size` prop is already
  // pixel-stable, but the *tap target* around it staying fixed too is what
  // keeps the whole row's rhythm from feeling like it's breathing.
  bmiStepBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Centered within a fixed-width slot (not just "whatever space is left
  // between two icons") — weight swings from 2 digits to 3, height stays 3,
  // and neither should visibly nudge the icons flanking it.
  bmiControlValue: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    minWidth: 34,
    textAlign: 'center',
  },
  bmiScale: {
    flexDirection: 'row',
    height: 6,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
    marginTop: SPACING.md,
  },
  bmiSeg: { height: '100%' },
  bmiPip: {
    position: 'absolute',
    top: -3,
    width: 3,
    height: 12,
    borderRadius: RADIUS.full,
  },
});
