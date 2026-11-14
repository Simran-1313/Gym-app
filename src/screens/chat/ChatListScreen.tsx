import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { CompositeNavigationProp } from '@react-navigation/native';

import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { chatService, deletedLabel, ChatRoom } from '../../services/chat.service';
import { connectSocket } from '../../services/socket';
import { FONTS, ICON, MOTION, RADIUS, SEARCH, SPACING, TYPOGRAPHY } from '../../config/theme';
import { userMessage } from '../../utils/userMessage';
import { useBottomSpace } from '../../hooks/useBottomSpace';
import { useThemeColors } from '../../hooks/useThemeColors';
import { shade, solidFillFor } from '../../utils/color';
import type { ThemeColors } from '../../config/theme';
import { useAuth } from '../../context/AuthContext';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { GlassCard } from '../../components/ui/GlassCard';
import { StaggerItem } from '../../components/ui/StaggerItem';
import { SkeletonBlock, SkeletonRows } from '../../components/ui/SkeletonLoader';
import { SearchField } from '../../components/ui/SearchField';
import { SectionLabel } from '../../components/ui/SectionLabel';
import { EmptyState } from '../../components/ui/EmptyState';
import type { ChatStackParams } from '../../navigation/AppNavigator';
import type { TabParams } from '../../navigation/AppNavigator';

/**
 * Ported from `#screen-chat` in docs/UI_PROTOTYPE.html.
 *
 * `.search-bar` (radius 14, 11/14 padding, gap 8), `.ai-banner` (a flat —
 * unrounded, per the prototype's own CSS — lavender-wash strip, not a
 * `.card`), `.section-label` (10.5/700 uppercase at .08em) and
 * `.thread-row` / `.avatar` / `.thread-meta` are all lifted from that file's
 * stylesheet rather than eyeballed.
 */

const ROW_GAP = SPACING.sm;
/** rgba(lavender, N) alpha suffixes for `colors.lavender` below — the
 *  prototype's fixed AI-Coach accent, distinct from the tenant-brandable teal. */
const LAV_WASH = '24'; // 0.14
const LAV_WASH_SOFT = '08'; // 0.03
const LAV_BORDER = '38'; // 0.22

function formatTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (diffDays === 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return d.toLocaleDateString('en-IN', { weekday: 'short' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function normalizeRooms(rooms: ChatRoom[]): ChatRoom[] {
  const groupRooms = rooms.filter((r) => r.type === 'GROUP');
  const dmRooms = rooms.filter((r) => r.type === 'DIRECT');

  const canonicalGroup = groupRooms.length
    ? groupRooms.sort((a, b) =>
      new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime()
    )[0]
    : null;

  const sortByActivity = (a: ChatRoom, b: ChatRoom) => {
    const aTime = a.messages[0]?.createdAt ? new Date(a.messages[0].createdAt).getTime() : 0;
    const bTime = b.messages[0]?.createdAt ? new Date(b.messages[0].createdAt).getTime() : 0;
    return bTime - aTime;
  };

  const sortedDms = [...dmRooms].sort(sortByActivity);
  return canonicalGroup ? [canonicalGroup, ...sortedDms] : sortedDms;
}

function getInitials(name: string) {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

type ChatListNav = CompositeNavigationProp<
  NativeStackNavigationProp<ChatStackParams, 'ChatList'>,
  BottomTabNavigationProp<TabParams>
>;

/* ─── AI Coach banner (`.ai-banner`) ─── */

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const AiBanner: React.FC<{ colors: ThemeColors; onPress: () => void }> = ({ colors, onPress }) => {
  // Solid, not a wash — a glyph tinted the same near-transparent lavender as
  // its own background reads as pale and washed out, not "polished and
  // intentional." White always clears WCAG AA on this (see solidFillFor).
  const iconFill = solidFillFor(colors.lavender);
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      style={pressStyle}
      onPressIn={() => {
        scale.value = withSpring(0.97, MOTION.press);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, MOTION.press);
      }}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel="Open FitCoach AI"
    >
      <LinearGradient
        colors={[`${colors.lavender}${LAV_WASH}`, `${colors.lavender}${LAV_WASH_SOFT}`]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0.3 }}
        style={[styles.aiBanner, { borderColor: `${colors.lavender}${LAV_BORDER}` }]}
      >
        <View style={[styles.aiBannerIcon, { backgroundColor: iconFill }]}>
          <Ionicons name="sparkles" size={ICON.lg} color={colors.white} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.aiBannerTitle, { color: colors.lavender }]}>FitCoach AI</Text>
          <Text style={[styles.aiBannerSub, { color: colors.textSecondary }]}>
            Ask about your plan, form, or recovery — anytime
          </Text>
        </View>
        <View style={[styles.aiChevWrap, { backgroundColor: `${colors.lavender}1F` }]}>
          <Ionicons name="chevron-forward" size={ICON.xs} color={colors.lavender} />
        </View>
      </LinearGradient>
    </AnimatedPressable>
  );
};

/* ─── Thread row (`.card.tap.thread-row`) ─── */

interface RoomItemProps {
  room: ChatRoom;
  currentUserId: string;
  colors: ThemeColors;
  index: number;
  onPress: () => void;
}

const RoomItem: React.FC<RoomItemProps> = ({ room, currentUserId, colors, index, onPress }) => {
  const isGroup = room.type === 'GROUP';
  const otherUser = !isGroup
    ? room.members.find((m) => m.user.id !== currentUserId)?.user
    : null;

  const displayName = isGroup
    ? (room.name || 'Gym Group Chat')
    : (otherUser?.name || 'Direct Message');

  const lastMsg = room.messages?.[0] ?? null;
  const preview = !lastMsg
    ? 'No messages yet'
    : lastMsg.isDeleted
      ? deletedLabel(lastMsg, currentUserId)
      : lastMsg.type === 'IMAGE'
        ? (lastMsg.senderId === currentUserId ? 'You: Photo' : 'Photo')
        : (lastMsg.senderId === currentUserId ? `You: ${lastMsg.content}` : lastMsg.content);
  const time = lastMsg ? formatTime(lastMsg.createdAt) : '';
  const unread = room.unreadCount ?? 0;

  return (
    <StaggerItem index={index} style={{ marginBottom: ROW_GAP }}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => pressed && styles.pressed}
        accessibilityRole="button"
        accessibilityLabel={`${displayName}${unread > 0 ? `, ${unread} unread` : ''}. ${preview}`}
      >
        <GlassCard innerStyle={styles.rowInner}>
          {isGroup ? (
            <LinearGradient colors={[colors.primarySolid, shade(colors.primarySolid, -0.18)]} style={styles.avatar}>
              <Ionicons name="people" size={ICON.md} color={colors.white} />
            </LinearGradient>
          ) : (
            <View style={[styles.avatar, { backgroundColor: colors.inset }]}>
              <Text style={[styles.avatarText, { color: colors.primary }]}>
                {getInitials(displayName)}
              </Text>
            </View>
          )}

          <View style={styles.threadBody}>
            <Text style={[styles.threadTitle, { color: colors.text }]} numberOfLines={1}>
              {displayName}
            </Text>
            <Text
              style={[
                styles.threadSub,
                { color: lastMsg ? colors.textSecondary : colors.textMuted },
                !lastMsg && styles.threadSubEmpty,
              ]}
              numberOfLines={1}
            >
              {preview}
            </Text>
          </View>

          <View style={styles.threadMeta}>
            {!!time && <Text style={[styles.threadTime, { color: colors.textMuted }]}>{time}</Text>}
            {unread > 0 && (
              <View style={[styles.unreadDot, { backgroundColor: colors.primarySolid }]}>
                <Text style={[styles.unreadDotText, { color: colors.white }]}>{unread > 99 ? '99+' : unread}</Text>
              </View>
            )}
          </View>
        </GlassCard>
      </Pressable>
    </StaggerItem>
  );
};

export const ChatListScreen: React.FC = () => {
  const { user, hasFeature } = useAuth();
  const colors = useThemeColors();
  const bottomSpace = useBottomSpace('tab');
  const navigation = useNavigation<ChatListNav>();

  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    setError(null);
    try {
      const data = await chatService.getRooms();
      setRooms(normalizeRooms(data));
    } catch (err: any) {
      setError(userMessage(err, 'Check your connection and pull down to try again.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    connectSocket().then((socket) => {
      if (!active) return;

      const onMessage = (msg: { roomId: string; senderId: string; content: string; createdAt: string }) => {
        setRooms((prev) => {
          const updated = prev.map((r) => {
            if (r.id !== msg.roomId) return r;
            return {
              ...r,
              messages: [msg as ChatRoom['messages'][0]],
              unreadCount: msg.senderId !== user?.id ? (r.unreadCount ?? 0) + 1 : r.unreadCount,
            };
          });
          return normalizeRooms(updated);
        });
      };

      // A message was deleted — re-fetch so the preview reflects what's left
      const onMessageDeleted = () => { loadRooms(); };

      socket.on('chat:message', onMessage);
      socket.on('chat:message_deleted', onMessageDeleted);
      unsubscribe = () => {
        socket.off('chat:message', onMessage);
        socket.off('chat:message_deleted', onMessageDeleted);
      };
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [user?.id, loadRooms]);

  const openRoom = (room: ChatRoom) => {
    const roomName = room.type === 'GROUP'
      ? (room.name || 'Gym Group Chat')
      : (room.members.find((m) => m.user.id !== user?.id)?.user.name || 'Chat');
    navigation.navigate('ChatRoom', { roomId: room.id, roomName });
  };

  const q = search.trim().toLowerCase();
  const filteredRooms = useMemo(() => {
    if (!q) return rooms;
    return rooms.filter((r) => {
      if (r.type === 'GROUP') {
        return (r.name || 'gym group chat').toLowerCase().includes(q);
      }
      const other = r.members.find((m) => m.user.id !== user?.id)?.user;
      return other?.name.toLowerCase().includes(q);
    });
  }, [rooms, q, user?.id]);

  // Prototype order: Direct Messages, then Groups.
  const sections = useMemo(() => {
    const dms = filteredRooms.filter((r) => r.type === 'DIRECT');
    const group = filteredRooms.filter((r) => r.type === 'GROUP');
    const result: { title: string; data: ChatRoom[] }[] = [];
    if (dms.length) result.push({ title: 'Direct Messages', data: dms });
    if (group.length) result.push({ title: 'Groups', data: group });
    return result;
  }, [filteredRooms]);

  if (loading) {
    return (
      <AnimatedScreen>
        <ScreenHeader title="Chat" variant="large" />
        <View style={styles.skeletonWrap}>
          <SkeletonBlock height={SEARCH.height} radius={SEARCH.radius} />
          <SkeletonRows count={6} />
        </View>
      </AnimatedScreen>
    );
  }

  return (
    <AnimatedScreen>
      <ScreenHeader title="Chat" variant="large" />
      <SectionList
        style={styles.root}
        sections={error ? [] : sections}
        keyExtractor={(r) => r.id}
        contentContainerStyle={[
          styles.content,
          { paddingTop: SPACING.sm, paddingBottom: bottomSpace },
        ]}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); loadRooms(); }}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View>
            {/* Filters by chat / person name as you type. */}
            <SearchField value={search} onChangeText={setSearch} placeholder="Search chats…" style={styles.searchBar} />

            {hasFeature('aiFeatures') ? <AiBanner colors={colors} onPress={() => navigation.navigate('AiCoach')} /> : null}

            {error ? (
              <EmptyState
                icon="warning-outline"
                title="Couldn’t load your chats"
                subtitle={error}
                actionLabel="Try Again"
                onAction={() => { setLoading(true); loadRooms(); }}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !error ? (
            <EmptyState
              icon={search ? 'search-outline' : 'chatbubbles-outline'}
              title={search ? 'No chats match' : 'No conversations yet'}
              subtitle={
                search
                  ? `Nothing found for “${search.trim()}”. Check the spelling or try a trainer’s name.`
                  : 'Messages with your trainers and gym team will appear here.'
              }
              secondaryLabel={search ? 'Clear search' : undefined}
              onSecondary={search ? () => setSearch('') : undefined}
            />
          ) : null
        }
        renderSectionHeader={({ section: { title } }) => (
          <SectionLabel title={title} style={styles.sectionLabel} />
        )}
        renderItem={({ item, index }) => (
          <RoomItem
            room={item}
            currentUserId={user?.id || ''}
            colors={colors}
            index={index}
            onPress={() => openRoom(item)}
          />
        )}
      />
    </AnimatedScreen>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: SPACING.gutter },
  skeletonWrap: { paddingHorizontal: SPACING.gutter, paddingTop: SPACING.sm, gap: SPACING.md },
  pressed: { opacity: 0.75 },

  searchBar: { marginBottom: SPACING.md - 2 },

  aiBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md - 2,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  aiBannerIcon: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  aiBannerTitle: TYPOGRAPHY.cardTitle,
  aiBannerSub: { ...TYPOGRAPHY.caption, marginTop: 2 },
  aiChevWrap: {
    width: 26,
    height: 26,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  sectionLabel: { marginTop: SPACING.md - 2, marginHorizontal: 2 },

  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md - 2,
    paddingVertical: SPACING.md - 2,
    paddingHorizontal: SPACING.md,
  },

  avatar: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarText: { ...TYPOGRAPHY.cardTitle, fontSize: 14, fontFamily: FONTS.bodyBold },

  threadBody: { flex: 1, minWidth: 0 },
  threadTitle: TYPOGRAPHY.cardTitle,
  threadSub: { ...TYPOGRAPHY.caption, marginTop: 2 },
  threadSubEmpty: { fontStyle: 'italic' },

  threadMeta: { alignItems: 'flex-end', gap: SPACING.xs + 2, flexShrink: 0 },
  threadTime: TYPOGRAPHY.micro,
  unreadDot: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDotText: { ...TYPOGRAPHY.micro, fontFamily: FONTS.bodyExtra, letterSpacing: 0 },
});
