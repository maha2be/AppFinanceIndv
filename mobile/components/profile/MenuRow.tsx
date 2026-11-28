import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../services/theme';

export function MenuRow({
  icon,
  title,
  hint,
  onPress,
  disabled = false,
  busy = false,
  last = false,
  styles,
  colors,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint?: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  last?: boolean;
  styles: Record<string, any>;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  const inactive = disabled || busy;
  const color = inactive ? colors.inkMuted : colors.inkSoft;
  return (
    <Pressable
      onPress={() => {
        if (!inactive) return onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [styles.navRow, last && styles.lastRow, pressed && styles.pressed]}
    >
      <View
        style={styles.rowIcon}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View style={styles.navBody}>
        <Text style={[styles.navTitle, inactive && styles.disabledTitle]}>{title}</Text>
        {hint ? <Text style={styles.navHint}>{hint}</Text> : null}
      </View>
      <View
        style={styles.rowAccessory}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        {busy ? (
          <ActivityIndicator size="small" color={color} />
        ) : (
          <Ionicons name="chevron-forward" size={18} color={color} />
        )}
      </View>
    </Pressable>
  );
}
