import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';

export interface DemoBadgeProps {
  /** Renders nothing when false, so screens can pass their `isDemo` flag straight through. */
  visible?: boolean;
  label?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Subtle status pill shown while a screen still renders its design snapshot because
 * the backend endpoint is not available yet. It keeps demo screens distinguishable
 * from screens that are already running on live data.
 */
export const DemoBadge: React.FC<DemoBadgeProps> = ({
  visible = true,
  label = 'Demo Preview · API Pending',
  style,
}) => {
  const { colors } = useTheme();

  if (!visible) return null;

  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: colors.chipBackground, borderColor: colors.border },
        style,
      ]}
      accessibilityRole="text"
      accessibilityLabel={label}
    >
      <Ionicons name="flask-outline" size={12} color={colors.warning} />
      <Text style={[styles.text, { color: colors.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  text: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.2 },
});
