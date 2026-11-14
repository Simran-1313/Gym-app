import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';

import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/member.service';
import { AppNotification } from '../../types';
import { ICON, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import type { ThemeColors } from '../../config/theme';
import { RootStackParams } from '../../navigation/AppNavigator';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { SkeletonRows } from '../../components/ui/SkeletonLoader';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { userMessage } from '../../utils/userMessage';
import { EmptyState } from '../../components/ui/EmptyState';
import { StaggerItem } from '../../components/ui/StaggerItem';
import { useThemeColors } from '../../hooks/useThemeColors';

const GUTTER = SPACING.gutter;
/** Alpha suffix for a themed icon-tile tint. */
const TINT_WASH = '24';
const PAGE_SIZE = 20;

/** Icon and tint by `data.type`, the field every notification the API writes carries. */
const kindOf = (type: string | undefined, colors: ThemeColors): { icon: keyof typeof Ionicons.glyphMap; color: string } => {
  switch (type) {
    case 'ADMIN_BROADCAST':
      return { icon: 'megaphone-outline', color: colors.primary };
    case 'BIRTHDAY_GREETING':
    case 'ANNIVERSARY_GREETING':
      return { icon: 'gift-outline', color: colors.accent };
    case 'CLASS_WAITLIST_PROMOTED':
      return { icon: 'barbell-outline', color: colors.success };
    case 'FREEZE_APPROVED':
      return { icon: 'pause-circle-outline', color: colors.success };
    case 'FREEZE_DECLINED':
      return { icon: 'close-circle-outline', color: colors.danger };
    default:
      return { icon: 'notifications-outline', color: colors.primary };
  }
};

/** `.notif-time` — the prototype shows "2m" / "1h" / "Yesterday", never "…ago". */
const formatTimeAgo = (iso: string) => {
  const created = new Date(iso);
  const now = new Date();
  const mins = Math.floor((now.getTime() - created.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(created)) / 86400000);
  if (dayDiff === 1) return 'Yesterday';
  return created.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const NotificationCard: React.FC<{ item: AppNotification; index: number; onPress: (n: AppNotification) => void }> = ({
  item,
  index,
  onPress,
}) => {
  const colors = useThemeColors();

  const { icon, color: typeColor } = kindOf(item.data?.type, colors);
  const isUnread = !item.readAt;

  return (
    <StaggerItem index={index}>
      <Pressable onPress={() => onPress(item)} accessibilityRole="button" accessibilityLabel={item.title}>
      {/* `.notif-row-full.unread { border-color: rgba(teal,0.25) }` — a fixed
          teal-tinted border regardless of notification type. */}
      <GlassCard
        style={[styles.card, isUnread && { borderColor: `${colors.primary}40` }]}
        innerStyle={styles.cardInner}
      >
        {/* `.notif-icon` — tinted background only while unread; read rows fall
            back to the neutral recessed tile background. */}
        <View
          style={[
            styles.iconBox,
            { backgroundColor: isUnread ? `${typeColor}${TINT_WASH}` : colors.inset },
          ]}
        >
          <Ionicons name={icon} size={ICON.sm} color={isUnread ? typeColor : colors.text} />
        </View>

        <View style={styles.details}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={[styles.body, { color: colors.textSecondary }]} numberOfLines={2}>
            {item.body}
          </Text>
        </View>

        <Text style={[styles.time, { color: colors.textMuted }]}>{formatTimeAgo(item.createdAt)}</Text>

        {/* `.notif-unread-dot { top:16; right:14; width:7; height:7 }` */}
        {isUnread ? <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} /> : null}
      </GlassCard>
      </Pressable>
    </StaggerItem>
  );
};

export const NotificationsScreen: React.FC = () => {
  const bottomSpace = useBottomSpace('screen');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const colors = useThemeColors();
  const onBack = navigation.canGoBack() ? () => navigation.goBack() : undefined;

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await getNotifications(1, PAGE_SIZE);
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
      setPage(1);
      setHasMore(data.meta.hasNext);
    } catch (err) {
      setError(userMessage(err, 'Your notifications didn’t load. Check your connection and try again.'));
    }
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await getNotifications(page + 1, PAGE_SIZE);
      setNotifications((prev) => [...prev, ...data.notifications.filter((n) => !prev.some((p) => p.id === n.id))]);
      setPage(page + 1);
      setHasMore(data.meta.hasNext);
    } catch {
      // The next pull or scroll tries again.
    } finally {
      setLoadingMore(false);
    }
  };

  /** Reading one marks it read (optimistically) and opens what it's about. */
  const open = (n: AppNotification) => {
    Haptics.selectionAsync().catch(() => {});
    if (!n.readAt) {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      // Optimistic; if the server didn't take it, put the row back to unread.
      markNotificationRead(n.id).catch(() => {
        setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, readAt: n.readAt } : x)));
        setUnreadCount((c) => c + 1);
      });
    }
    const type = n.data?.type ?? '';
    if (type.startsWith('FREEZE_')) navigation.navigate('Membership');
    else if (type.startsWith('CLASS_')) navigation.dispatch(CommonActions.navigate({ name: 'MainTabs', params: { screen: 'Classes' } }));
  };

  const markAll = () => {
    const now = new Date().toISOString();
    const before = notifications;
    const beforeCount = unreadCount;
    setNotifications((prev) => prev.map((x) => (x.readAt ? x : { ...x, readAt: now })));
    setUnreadCount(0);
    markAllNotificationsRead().catch((err) => {
      setNotifications(before);
      setUnreadCount(beforeCount);
      Alert.alert('Not marked as read', userMessage(err, 'Couldn’t reach the server. Your notifications are unchanged — try again.'));
    });
  };

  const header = (
    <ScreenHeader
      title="Notifications"
      onBack={onBack}
      right={
        unreadCount > 0 ? (
          <Pressable
            onPress={markAll}
            accessibilityRole="button"
            accessibilityLabel="Mark all as read"
            style={({ pressed }) => [styles.markAllBtn, pressed && { opacity: 0.6 }]}
          >
            <Text style={[styles.markAll, { color: colors.primary }]}>Mark all read</Text>
          </Pressable>
        ) : undefined
      }
    />
  );

  if (loading) {
    return (
      <AnimatedScreen>
        {header}
        <SkeletonRows count={6} style={styles.skeleton} />
      </AnimatedScreen>
    );
  }

  if (error) {
    return (
      <AnimatedScreen>
        {header}
        <View style={styles.errorWrap}>
          <EmptyState
            icon="warning-outline"
            title="Couldn’t load notifications"
            subtitle={error}
            actionLabel="Try Again"
            onAction={() => {
              setLoading(true);
              load().finally(() => setLoading(false));
            }}
          />
        </View>
      </AnimatedScreen>
    );
  }

  return (
    <AnimatedScreen>
      {header}
      <FlatList
        style={styles.root}
        contentContainerStyle={[
          styles.content,
          { paddingTop: SPACING.sm, paddingBottom: bottomSpace },
        ]}
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => <NotificationCard item={item} index={index} onPress={open} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <LoadingSpinner /> : null}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        ListEmptyComponent={
          <EmptyState
            icon="notifications-off-outline"
            title="All caught up"
            subtitle="Gym announcements, class updates and replies about your membership will show up here."
          />
        }
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      />
    </AnimatedScreen>
  );
};

const styles = StyleSheet.create({
  markAllBtn: { minHeight: 44, justifyContent: 'center' },
  markAll: TYPOGRAPHY.captionStrong,
  root: { flex: 1 },
  content: { paddingHorizontal: GUTTER },
  skeleton: { paddingHorizontal: GUTTER, paddingTop: SPACING.sm },
  errorWrap: { flex: 1, paddingTop: SPACING.sm, paddingHorizontal: GUTTER },

  card: { marginBottom: SPACING.sm },
  /* GlassCard always pads its children in an inner View, so the row's own
     layout and padding must go on innerStyle, never style. */
  cardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md - 4,
    paddingVertical: SPACING.md - 2,
    paddingHorizontal: SPACING.md,
  },

  iconBox: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: { flex: 1, minWidth: 0 },
  title: TYPOGRAPHY.cardTitle,
  body: { ...TYPOGRAPHY.bodySm, marginTop: 2 },
  time: { ...TYPOGRAPHY.micro, flexShrink: 0 },
  unreadDot: {
    position: 'absolute',
    top: 16,
    right: 14,
    width: 7,
    height: 7,
    borderRadius: RADIUS.full,
  },
});
