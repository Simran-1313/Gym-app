import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  Pressable,
  TextInput,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';

import { streamAiCoachMessage, sendAiCoachMessage, ChatMessage } from '../../services/aiCoach.service';
import { useAuth } from '../../context/AuthContext';
import { readCache, removeCache, writeCache } from '../../utils/localCache';
import { COMPOSER, FONTS, ICON, RADIUS, SPACING, TYPOGRAPHY } from '../../config/theme';
import { userMessage } from '../../utils/userMessage';
import { IconButton } from '../../components/ui/IconButton';
import { useThemeColors } from '../../hooks/useThemeColors';
import { AnimatedScreen } from '../../components/ui/AnimatedScreen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';

/**
 * Ported from `#screen-ai-coach` in docs/UI_PROTOTYPE.html.
 *
 * Shares its bubble geometry with `#screen-chat-thread` (`.bubble`, 78%
 * max-width, 11/14 padding, 12.5/1.5 type, 5/16/16/16 corner pairs) but adds
 * `.ai-msg-row` (a 26px `.ai-avatar-sm` beside every assistant bubble, 88%
 * row max-width) and `.ai-cursor` (a 2×12 blinking bar, not a text glyph).
 *
 * The header itself is now the shared ScreenHeader ("FitCoach AI", same
 * treatment as every other screen) rather than the prototype's own avatar +
 * lavender tagline — `colors.lavender` still carries the AI identity inside
 * the conversation itself (the assistant avatar, the cursor), just not in
 * the header chrome.
 *
 * The prototype's `.suggestion-row` sits above the composer on every turn,
 * reading as contextual follow-ups ("Give me a lighter option", etc.). This
 * app has no backend that generates per-turn suggestions — only a fixed
 * welcome-state prompt list — so that row is kept where the real feature
 * lives (the empty state) rather than inventing contextual chips with no
 * data behind them.
 */

interface LocalMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  error?: boolean;
  /** On a failed reply: the question it answered, so Retry can ask again. */
  prompt?: string;
}

const SUGGESTIONS = [
  'What should I eat before a workout?',
  'Give me a 5-minute warm-up routine',
  'How much protein do I need daily?',
  'Best exercises for fat loss?',
];

// Unique across launches too: restored messages keep their ids, so a plain
// counter starting at 0 would collide with them.
let _msgId = 0;
const nextId = () => `${Date.now().toString(36)}-${++_msgId}`;

/*
 * The backend doesn't store coach chats (each request carries its own
 * history), so the conversation is kept on this device, one file per member.
 * Only finished, non-error messages are saved, newest MAX_SAVED kept.
 */
const MAX_SAVED = 100;
const historyKey = (userId: string) => `ai-coach.${userId}`;

const toSaved = (messages: LocalMessage[]): LocalMessage[] =>
  messages
    .filter((m) => !m.streaming && !m.error && m.content.trim())
    .slice(-MAX_SAVED)
    .map(({ id, role, content }) => ({ id, role, content }));

const parseSaved = (raw: unknown): LocalMessage[] =>
  Array.isArray(raw)
    ? raw
        .filter(
          (m): m is LocalMessage =>
            !!m &&
            typeof m.id === 'string' &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string',
        )
        .map(({ id, role, content }) => ({ id, role, content }))
    : [];

// ── Blinking cursor (`.ai-cursor`) ───────────────────────────────────────────

const BlinkCursor: React.FC<{ color: string }> = ({ color }) => {
  const opacity = useRef(new Animated.Value(1)).current;
  // Reduce Motion: a steady caret instead of a blinking one.
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return undefined;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0, duration: 450, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 450, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity, reduceMotion]);

  // .ai-cursor { width:2px; height:12px; margin-left:2px }
  return <Animated.View style={[styles.aiCursor, { backgroundColor: color, opacity }]} />;
};

// ─── Screen ───────────────────────────────────────────────────────────────────

export const AiCoachScreen: React.FC = () => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  // Don't save until the stored chat has been read, or an empty first render
  // would overwrite it.
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const listRef = useRef<FlatList<LocalMessage>>(null);
  const abortRef = useRef<AbortController | null>(null);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  // Restore this member's earlier conversation.
  useEffect(() => {
    let cancelled = false;
    setHistoryLoaded(false);
    if (!userId) {
      setMessages([]);
      return;
    }
    readCache<unknown>(historyKey(userId)).then((raw) => {
      if (cancelled) return;
      const saved = parseSaved(raw);
      // A message sent before the read finished goes after the saved ones.
      setMessages((current) => [...saved, ...current]);
      setHistoryLoaded(true);
      if (saved.length) setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 120);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Save after every finished reply (not on each streamed token).
  useEffect(() => {
    if (!userId || !historyLoaded || streamingId) return;
    const saved = toSaved(messages);
    if (saved.length) writeCache(historyKey(userId), saved);
    else removeCache(historyKey(userId));
  }, [messages, streamingId, historyLoaded, userId]);

  const clearChat = useCallback(() => {
    Alert.alert('Clear chat?', 'This deletes your conversation with FitCoach on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          abortRef.current?.abort();
          setMessages([]);
          if (userId) removeCache(historyKey(userId));
        },
      },
    ]);
  }, [userId]);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || busy) return;

      setInput('');
      setBusy(true);

      const userMsg: LocalMessage = { id: nextId(), role: 'user', content: trimmed };

      // Build history before adding the new user message
      setMessages((prev) => {
        const history = prev;
        // kick off AI call after state update
        setTimeout(() => startAi(trimmed, history), 0);
        return [...prev, userMsg];
      });

      scrollToBottom();
    },
    [busy, scrollToBottom], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const startAi = useCallback(
    async (userText: string, priorMessages: LocalMessage[]) => {
      const assistantId = nextId();
      setMessages((prev) => [
        ...prev,
        { id: assistantId, role: 'assistant', content: '', streaming: true },
      ]);
      setStreamingId(assistantId);
      scrollToBottom();

      // Build OpenRouter-compatible history from prior messages
      // Error bubbles aren't coach replies, so they aren't sent as history.
      // The backend keeps only the last 8 turns anyway; 20 messages covers it.
      const history: ChatMessage[] = priorMessages
        .filter((m) => !m.error && m.content.trim())
        .slice(-20)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const abort = new AbortController();
      abortRef.current = abort;

      try {
        // Try streaming first; fall back to non-streaming if body API unavailable
        if (typeof ReadableStream !== 'undefined') {
          await streamAiCoachMessage(
            userText,
            history,
            (token) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + token } : m,
                ),
              );
              scrollToBottom();
            },
            abort.signal,
          );
        } else {
          const reply = await sendAiCoachMessage(userText, history);
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: reply } : m)),
          );
        }

        // Mark streaming done
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)),
        );
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: userMessage(err, 'FitCoach couldn’t answer just now. Your question is kept — try again.'),
                  streaming: false,
                  error: true,
                  prompt: userText,
                }
              : m,
          ),
        );
      } finally {
        setStreamingId(null);
        setBusy(false);
        scrollToBottom();
      }
    },
    [scrollToBottom],
  );

  // Ask a failed question again: drop the error reply and re-run it with the
  // same history it originally had.
  const retryReply = useCallback(
    (failed: LocalMessage) => {
      if (busy || !failed.prompt) return;
      const prompt = failed.prompt;
      setBusy(true);
      setMessages((prev) => {
        const at = prev.findIndex((m) => m.id === failed.id);
        if (at < 0) return prev;
        const without = prev.filter((m) => m.id !== failed.id);
        // History = everything before the user question this replied to.
        const history = without.slice(0, Math.max(0, at - 1));
        setTimeout(() => startAi(prompt, history), 0);
        return without;
      });
    },
    [busy, startAi],
  );

  // Cleanup on unmount
  useEffect(() => () => { abortRef.current?.abort(); }, []);

  // ─── Render helpers ──────────────────────────────────────────────────────────

  const renderMessage = useCallback(
    ({ item }: { item: LocalMessage }) => {
      const isUser = item.role === 'user';
      const isStreaming = item.streaming && item.id === streamingId;

      const bubble = (
        <View
          style={[
            styles.bubble,
            isUser ? styles.bubbleCornerOwn : styles.bubbleCornerOther,
            isUser
              ? { backgroundColor: colors.primarySolid }
              : { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.surfaceBorder },
            item.error && { borderColor: colors.danger, borderWidth: 1 },
          ]}
        >
          <Text style={{ flexShrink: 1 }}>
            {(() => {
              const baseStyle = [
                styles.bubbleText,
                { color: isUser ? colors.white : colors.text },
                item.error && { color: colors.danger },
              ];
              const boldStyle = { fontFamily: FONTS.bodyBold };

              if (!item.content) return null;
              const parts = item.content.split(/(\*\*.*?\*\*)/g);
              return parts.map((part, index) => {
                if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                  return (
                    <Text key={index} style={[baseStyle, boldStyle]}>
                      {part.slice(2, -2)}
                    </Text>
                  );
                }
                return (
                  <Text key={index} style={baseStyle}>
                    {part}
                  </Text>
                );
              });
            })()}
            {isStreaming && !isUser && (
              <BlinkCursor color={colors.lavender} />
            )}
          </Text>
        </View>
      );

      if (isUser) {
        return <View style={[styles.msgRow, styles.msgRowUser]}>{bubble}</View>;
      }

      const bubbleWithRetry =
        item.error && item.prompt ? (
          <View style={styles.errorCol}>
            {bubble}
            <Pressable
              onPress={() => retryReply(item)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Try asking again"
              style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
            >
              <Ionicons name="refresh" size={ICON.xs} color={colors.primary} />
              <Text style={[styles.retryText, { color: colors.primary }]}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          bubble
        );

      // .ai-msg-row { gap:10; max-width:88%; align-self:flex-start } — the
      // bubble sits directly alongside the avatar (not in an extra flexShrink
      // wrapper) so its own 78% max-width resolves against this row, not an
      // unconstrained intermediate view.
      return (
        <View style={[styles.msgRow, styles.msgRowAi]}>
          <View style={[styles.aiAvatarSm, { backgroundColor: `${colors.lavender}2E` }]}>
            <Ionicons name="shield-checkmark-outline" size={ICON.xs} color={colors.lavender} />
          </View>
          {bubbleWithRetry}
        </View>
      );
    },
    [colors, streamingId, busy, retryReply],
  );

  const isEmpty = messages.length === 0;

  return (
    <AnimatedScreen>
      <ScreenHeader
        title="FitCoach AI"
        onBack={() => navigation.goBack()}
        right={
          isEmpty ? null : (
            <IconButton
              icon="trash-outline"
              accessibilityLabel="Clear chat"
              onPress={clearChat}
              disabled={busy}
              color={busy ? colors.textMuted : colors.text}
            />
          )
        }
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderMessage}
          contentContainerStyle={[
            styles.listContent,
            isEmpty && styles.listContentEmpty,
            { paddingBottom: SPACING.md - 4, paddingTop: SPACING.md - 4 },
          ]}
          ListHeaderComponent={
            isEmpty ? (
              <View style={styles.emptyState}>
                <View style={[styles.emptyIcon, { backgroundColor: `${colors.lavender}2E` }]}>
                  <Ionicons name="shield-checkmark-outline" size={ICON.xl + 6} color={colors.lavender} />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>FitCoach AI</Text>
                <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                  Your personal AI fitness &amp; nutrition coach.{'\n'}Ask me anything about workouts, diet, or wellness.
                </Text>
                {/* `.suggestion-row` — the fixed welcome-state prompt list */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.suggestionRow}
                  style={styles.suggestionRowOuter}
                >
                  {SUGGESTIONS.map((s) => (
                    <Pressable
                      key={s}
                      style={({ pressed }) => [
                        styles.chip,
                        { backgroundColor: colors.surface, borderColor: colors.overlayBorder },
                        pressed && styles.pressed,
                      ]}
                      onPress={() => send(s)}
                      accessibilityRole="button"
                      accessibilityHint="Asks FitCoach this question"
                    >
                      <Text style={[styles.chipText, { color: colors.text }]}>{s}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null
          }
          removeClippedSubviews={false}
        />

        {/* `.chat-input` */}
        <View
          style={[
            styles.inputBar,
            {
              borderTopColor: colors.surfaceBorder,
              // Same composer inset rule as ChatRoom.
              paddingBottom: Math.max(insets.bottom, SPACING.md - 2),
            },
          ]}
        >
          <TextInput
            style={[
              styles.input,
              { color: colors.text, backgroundColor: colors.surface, borderColor: colors.overlayBorder },
            ]}
            value={input}
            onChangeText={setInput}
            placeholder="Ask FitCoach anything…"
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={() => send(input)}
            blurOnSubmit={false}
            editable={!busy}
            accessibilityLabel="Ask FitCoach"
          />

          {/* Stop button while streaming, send button otherwise */}
          {busy ? (
            <Pressable
              style={({ pressed }) => [styles.sendBtn, { backgroundColor: colors.danger }, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Stop answer"
              onPress={() => {
                abortRef.current?.abort();
                setStreamingId(null);
                setBusy(false);
                // Mark last assistant message as not streaming
                setMessages((prev) =>
                  prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
                );
              }}
            >
              <Ionicons name="stop" size={ICON.sm} color={colors.white} />
            </Pressable>
          ) : (
            <Pressable
              style={({ pressed }) => [
                styles.sendBtn,
                { backgroundColor: input.trim() ? colors.primarySolid : colors.inset },
                pressed && styles.pressed,
              ]}
              onPress={() => send(input)}
              disabled={!input.trim()}
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !input.trim() }}
            >
              <Ionicons name="send" size={ICON.sm} color={input.trim() ? colors.white : colors.textMuted} />
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </AnimatedScreen>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // .chat-msgs { gap:10px; padding:12px 16px }
  listContent: { paddingHorizontal: SPACING.md, gap: SPACING.sm + 2 },
  listContentEmpty: { flexGrow: 1, justifyContent: 'center' },
  pressed: { opacity: 0.7 },

  emptyState: { alignItems: 'center', paddingHorizontal: SPACING.sm, gap: SPACING.md - 2 },
  emptyIcon: { width: 68, height: 68, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: TYPOGRAPHY.heading,
  emptySubtitle: { ...TYPOGRAPHY.bodySm, textAlign: 'center' },

  suggestionRowOuter: { width: '100%', marginTop: 2 },
  suggestionRow: { gap: SPACING.sm, paddingHorizontal: 2, paddingVertical: SPACING.xs },
  // 44pt targets.
  chip: {
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md - 2,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipText: TYPOGRAPHY.label,

  msgRow: { flexDirection: 'row', alignItems: 'flex-end' },
  msgRowUser: { justifyContent: 'flex-end' },
  // .ai-msg-row { gap:10 } — left unstretched at the row level (no
  // alignSelf/max-width of its own): the bubble's *own* 78% max-width is what
  // the prototype actually renders as the visible cap, and letting this row
  // keep the FlatList row's default full-width stretch is what lets that
  // percentage resolve against a definite width instead of a content-sized
  // (and therefore circular) parent.
  msgRowAi: { justifyContent: 'flex-start', alignItems: 'flex-start', gap: SPACING.sm + 2 },
  errorCol: { flex: 1, alignItems: 'flex-start' },
  retryBtn: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 44, paddingHorizontal: SPACING.xs },
  retryText: TYPOGRAPHY.captionStrong,

  // .ai-avatar-sm { 26x26; radius:50%; margin-top:2 }
  aiAvatarSm: {
    width: 26,
    height: 26,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 2,
  },

  // .bubble { max-width:78%; padding:11px 14px; font-size:12.5; line-height:1.5 }
  bubble: { maxWidth: '78%', borderRadius: RADIUS.md, paddingHorizontal: SPACING.md - 2, paddingVertical: SPACING.sm + 2 },
  // .bubble.me { radius: 16 5 16 16 } / .bubble.them { radius: 5 16 16 16 }
  bubbleCornerOwn: { borderTopRightRadius: 5 },
  bubbleCornerOther: { borderTopLeftRadius: 5 },
  // Same as ChatRoom: body copy, not the system font.
  bubbleText: TYPOGRAPHY.body,

  // .ai-cursor { 2x12; margin-left:2 }
  aiCursor: { width: 2, height: 12, marginLeft: 2 },

  // .chat-input { gap:9px; padding:11px 16px 14px }
  inputBar: {
    flexDirection: 'row',
    // Buttons stay on the baseline row as the composer grows.
    alignItems: 'flex-end',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm + 2,
    borderTopWidth: 1,
  },
  // .chat-input input { radius:100; padding:12px 16px; font-size:12.5 }
  input: {
    flex: 1,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    paddingHorizontal: COMPOSER.paddingHorizontal,
    paddingTop: COMPOSER.paddingVertical,
    paddingBottom: COMPOSER.paddingVertical,
    minHeight: COMPOSER.minHeight,
    fontFamily: FONTS.body,
    fontSize: COMPOSER.fontSize,
    lineHeight: COMPOSER.lineHeight,
    includeFontPadding: false,
    textAlignVertical: 'center',
    maxHeight: 120,
  },
  // .send-btn { 39x39; radius:50% }
  sendBtn: {
    width: COMPOSER.buttonSize,
    height: COMPOSER.buttonSize,
    borderRadius: COMPOSER.buttonSize / 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
