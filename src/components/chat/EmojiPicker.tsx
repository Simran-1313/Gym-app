import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, ReduceMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { CONTENT_EXIT, DURATION, EASING } from '../../config/motion';
import {
  CHAT_EMOJI_GROUPS,
  EmojiGroup,
  getRecentEmojis,
  saveRecentEmoji,
} from '../../constants/chatEmojis';
import { BLUR, DARK_COLORS, ICON, LIGHT_COLORS, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSelect: (emoji: string) => void;
  isDark: boolean;
}

const EMOJI_SIZE = 38;
const NUM_COLS = 8;

/** Opens with a short timed rise from the composer — no spring. */
const PANEL_ENTER = FadeInUp.duration(DURATION.sheetIn).easing(EASING.enter).reduceMotion(ReduceMotion.System);

/**
 * Emoji popover above the chat composer. The host (ChatRoom) owns dismissal:
 * a tap-outside layer behind it and Android back both call `onClose`.
 *
 * There is no text search: the emoji data has no keywords, so typing "smile"
 * could never match anything — a field that can't work is worse than none.
 */
export const EmojiPicker: React.FC<Props> = ({ visible, onClose, onSelect, isDark }) => {
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;
  const [activeTab, setActiveTab] = useState('smileys');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => getRecentEmojis());

  const handleSelect = useCallback((emoji: string) => {
    const updated = saveRecentEmoji(emoji);
    setRecentEmojis(updated);
    onSelect(emoji);
  }, [onSelect]);

  const allGroups = useMemo((): EmojiGroup[] => {
    if (recentEmojis.length === 0) return [...CHAT_EMOJI_GROUPS];
    return [
      { id: 'recent', label: 'Recent', icon: '', emojis: recentEmojis as string[] as readonly string[] },
      ...CHAT_EMOJI_GROUPS,
    ];
  }, [recentEmojis]);

  const activeGroup = allGroups.find((g) => g.id === activeTab) ?? allGroups[0];
  const displayEmojis = activeGroup?.emojis ?? [];

  if (!visible) return null;

  return (
    <Animated.View
      entering={PANEL_ENTER}
      exiting={CONTENT_EXIT}
      style={styles.wrap}
      accessibilityViewIsModal
      accessibilityLabel="Emoji picker"
    >
      <View style={styles.panel}>
        <BlurView
          {...(isDark ? BLUR.dark : BLUR.light)}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.panelInner, {
          backgroundColor: isDark ? 'rgba(18,18,22,0.92)' : 'rgba(248,248,252,0.94)',
          borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
        }]}>
          {/* Category tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabsScroll}
            contentContainerStyle={styles.tabsContent}
            keyboardShouldPersistTaps="always"
            accessibilityRole="tablist"
          >
            {allGroups.map((group) => {
              const isActive = group.id === activeGroup?.id;
              return (
                <Pressable
                  key={group.id}
                  onPress={() => setActiveTab(group.id)}
                  style={({ pressed }) => [
                    styles.tab,
                    isActive && { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)' },
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="tab"
                  accessibilityLabel={group.label}
                  accessibilityState={{ selected: isActive }}
                >
                  {group.id === 'recent' ? (
                    <Ionicons name="time-outline" size={ICON.md} color={colors.textMuted} />
                  ) : (
                    <Text style={styles.tabIcon}>{group.icon}</Text>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={[styles.sectionLabel, { color: colors.textMuted }]} accessibilityRole="header">
            {(activeGroup?.label ?? '').toUpperCase()}
          </Text>

          {/* Grid */}
          <FlatList
            key={activeGroup?.id}
            data={displayEmojis as string[]}
            keyExtractor={(item, i) => `${item}-${i}`}
            numColumns={NUM_COLS}
            keyboardShouldPersistTaps="always"
            showsVerticalScrollIndicator={false}
            style={styles.grid}
            contentContainerStyle={styles.gridContent}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => handleSelect(item)}
                style={({ pressed }) => [styles.emojiBtn, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={item}
              >
                <Text style={styles.emoji}>{item}</Text>
              </Pressable>
            )}
          />
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '100%',
    marginBottom: SPACING.xs + 2,
    zIndex: 50,
  },
  panel: {
    marginHorizontal: SPACING.sm,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    height: 320,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -4 },
    elevation: 16,
  },
  panelInner: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.55 },
  tabsScroll: {
    flexGrow: 0,
    marginTop: SPACING.xs + 2,
    marginBottom: SPACING.xs,
  },
  tabsContent: {
    paddingHorizontal: SPACING.sm,
    gap: 2,
    alignItems: 'center',
  },
  // 44pt targets.
  tab: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIcon: {
    fontSize: 20,
    lineHeight: 24,
  },
  sectionLabel: {
    ...TYPOGRAPHY.eyebrow,
    paddingHorizontal: SPACING.md - 2,
    paddingBottom: SPACING.xs,
  },
  grid: {
    flex: 1,
  },
  gridContent: {
    paddingHorizontal: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  emojiBtn: {
    flex: 1,
    aspectRatio: 1,
    maxWidth: EMOJI_SIZE,
    height: EMOJI_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.sm,
    margin: 1,
  },
  emoji: {
    fontSize: 22,
    lineHeight: 26,
    textAlign: 'center',
  },
});
