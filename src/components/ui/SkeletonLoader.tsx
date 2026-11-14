import React, { useEffect } from 'react';
import { DimensionValue, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { EASING } from '../../config/motion';
import { RADIUS, SPACING } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';
import { GlassCard } from './GlassCard';

/**
 * Loading placeholders. Static shapes in the layout's own geometry under one
 * slow opacity breathe — content arrives into the space it already occupies,
 * so nothing jumps when data lands. Under Reduce Motion the breathe stops and
 * the shapes simply sit there.
 *
 * Compose a screen-shaped skeleton from <SkeletonBlock>s inside <Skeleton>,
 * or use a preset (SkeletonRows / SkeletonCards / SkeletonStats).
 */

/** The breathing wrapper. Put every block of one skeleton inside a single one. */
export const Skeleton: React.FC<{ style?: StyleProp<ViewStyle>; children: React.ReactNode }> = ({
  style,
  children,
}) => {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(0.55, { duration: 900, easing: EASING.standard, reduceMotion: ReduceMotion.System }),
      -1,
      true,
      undefined,
      ReduceMotion.System,
    );
  }, [opacity]);
  const breathe = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      style={[style, breathe]}
      accessible
      accessibilityLabel="Loading"
      accessibilityState={{ busy: true }}
    >
      {children}
    </Animated.View>
  );
};

export const SkeletonBlock: React.FC<{
  width?: DimensionValue;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ width = '100%', height, radius = RADIUS.sm / 2, style }) => {
  const colors = useThemeColors();
  return <View style={[{ width, height, borderRadius: radius, backgroundColor: colors.inset }, style]} />;
};

/** List rows in one card: leading tile, two text lines, trailing value. */
export const SkeletonRows: React.FC<{ count?: number; style?: StyleProp<ViewStyle> }> = ({ count = 5, style }) => {
  const colors = useThemeColors();
  return (
    <Skeleton style={style}>
      <GlassCard noPadding>
        {Array.from({ length: count }, (_, i) => (
          <View key={i}>
            {i > 0 ? <View style={[s.separator, { backgroundColor: colors.cardBorder }]} /> : null}
            <View style={s.row}>
              <SkeletonBlock width={40} height={40} radius={RADIUS.sm} />
              <View style={s.rowCopy}>
                <SkeletonBlock width="55%" height={12} />
                <SkeletonBlock width="75%" height={9} />
              </View>
              <SkeletonBlock width={40} height={14} />
            </View>
          </View>
        ))}
      </GlassCard>
    </Skeleton>
  );
};

/** A stack of card-sized placeholders (class cards, plan days, products). */
export const SkeletonCards: React.FC<{ count?: number; height?: number; style?: StyleProp<ViewStyle> }> = ({
  count = 3,
  height = 96,
  style,
}) => (
  <Skeleton style={[s.cards, style]}>
    {Array.from({ length: count }, (_, i) => (
      <GlassCard key={i} innerStyle={[s.card, { height }]}>
        <SkeletonBlock width="40%" height={12} />
        <SkeletonBlock width="70%" height={16} />
        <SkeletonBlock width="30%" height={9} />
      </GlassCard>
    ))}
  </Skeleton>
);

/** A row of stat placeholders (value over label), as on CheckIns / Challenges. */
export const SkeletonStats: React.FC<{ count?: number; style?: StyleProp<ViewStyle> }> = ({ count = 3, style }) => (
  <Skeleton style={style}>
    <GlassCard innerStyle={s.stats}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={s.stat}>
          <SkeletonBlock width={36} height={22} radius={RADIUS.sm / 2} />
          <SkeletonBlock width={52} height={9} />
        </View>
      ))}
    </GlassCard>
  </Skeleton>
);

/** @deprecated kept for older imports — a single card-height placeholder. */
export const SkeletonLoader: React.FC<{ height?: number; style?: StyleProp<ViewStyle> }> = ({ height = 72, style }) => (
  <SkeletonCards count={1} height={height} style={style} />
);

const s = StyleSheet.create({
  separator: { height: StyleSheet.hairlineWidth, marginLeft: SPACING.md + 40 + SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md },
  rowCopy: { flex: 1, gap: SPACING.sm },
  cards: { gap: SPACING.md },
  card: { justifyContent: 'center', gap: SPACING.sm },
  stats: { flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', gap: SPACING.sm },
});
