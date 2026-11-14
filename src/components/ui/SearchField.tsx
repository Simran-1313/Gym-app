import React from 'react';
import { Pressable, StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { INPUT, INPUT_TEXT, SEARCH, SPACING } from '../../config/theme';
import { useThemeColors } from '../../hooks/useThemeColors';

interface Props extends Omit<TextInputProps, 'style' | 'value' | 'onChangeText'> {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  style?: StyleProp<ViewStyle>;
}

/** The one search bar: a SEARCH-token pill with a 44pt clear button. */
export const SearchField: React.FC<Props> = ({ value, onChangeText, placeholder, style, ...rest }) => {
  const colors = useThemeColors();
  return (
    <View style={[s.bar, { backgroundColor: colors.surface, borderColor: colors.cardBorder }, style]}>
      <Ionicons name="search-outline" size={SEARCH.iconSize} color={colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        returnKeyType="search"
        autoCorrect={false}
        clearButtonMode="never"
        accessibilityLabel={placeholder.replace(/…$/, '')}
        style={[s.input, { color: colors.text }]}
        {...rest}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          style={s.clear}
        >
          <Ionicons name="close-circle" size={SEARCH.iconSize} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
};

const s = StyleSheet.create({
  bar: {
    height: SEARCH.height,
    borderRadius: SEARCH.radius,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SEARCH.gap,
    paddingLeft: SEARCH.paddingHorizontal,
    paddingRight: SPACING.xs,
  },
  input: { ...INPUT_TEXT, fontSize: SEARCH.fontSize },
  clear: { width: INPUT.hitTarget, height: INPUT.hitTarget, alignItems: 'center', justifyContent: 'center' },
});
