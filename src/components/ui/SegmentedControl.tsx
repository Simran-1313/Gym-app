import React, { useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { DURATION, EASING } from '../../config/motion';
import { RADIUS, TYPOGRAPHY } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';

export interface Segment<K extends string> {
  key: K;
  label: string;
}

interface Props<K extends string> {
  segments: readonly Segment<K>[];
  value: K;
  onChange: (key: K) => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const PAD = 4;

/**
 * iOS-style segmented control: a sliding thumb under equal-width segments.
 * 44pt tall, tab semantics for screen readers, timed thumb (no overshoot).
 */
export function SegmentedControl<K extends string>({
  segments,
  value,
  onChange,
  style,
  accessibilityLabel,
}: Props<K>) {
  const colors = useThemeColors();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, segments.findIndex((sg) => sg.key === value));
  const segW = width > 0 ? (width - PAD * 2) / segments.length : 0;
  const x = useSharedValue(0);

  React.useEffect(() => {
    x.value = withTiming(index * segW, {
      duration: DURATION.base,
      easing: EASING.enter,
      reduceMotion: ReduceMotion.System,
    });
  }, [index, segW, x]);

  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View
      onLayout={onLayout}
      style={[s.track, { backgroundColor: colors.inset }, style]}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {segW > 0 ? (
        <Animated.View
          style={[s.thumb, { width: segW, backgroundColor: colors.surfaceElevated, borderColor: colors.cardBorder }, thumb]}
        />
      ) : null}
      {segments.map((sg) => {
        const active = sg.key === value;
        return (
          <Pressable
            key={sg.key}
            style={s.seg}
            onPress={() => {
              if (active) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(sg.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={sg.label}
          >
            <Text style={[s.text, { color: active ? colors.text : colors.textMuted }]} numberOfLines={1}>
              {sg.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  track: { flexDirection: 'row', height: 44, borderRadius: RADIUS.md, padding: PAD },
  thumb: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: RADIUS.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  seg: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  text: TYPOGRAPHY.captionStrong,
});
