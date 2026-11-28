import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Fonts, Radius, Space } from '../../utils/theme';
import { Input } from '../ui/Input';

export function PinField({
  label,
  accessibilityLabel = label,
  value,
  onChange,
  onSubmit,
  disabled,
}: {
  label: string;
  accessibilityLabel?: string;
  value: string;
  onChange: (text: string) => void;
  onSubmit?: () => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  const styles = useStyles(theme);
  return (
    <Input
      label={label}
      placeholder="••••••"
      value={value}
      onChangeText={onChange}
      keyboardType="number-pad"
      inputMode="numeric"
      maxLength={6}
      secureTextEntry
      autoCorrect={false}
      autoCapitalize="none"
      autoComplete="off"
      textContentType="none"
      contextMenuHidden
      editable={!disabled}
      returnKeyType={onSubmit ? 'done' : 'next'}
      onSubmitEditing={onSubmit}
      accessibilityLabel={accessibilityLabel}
      fieldStyle={styles.pinField}
    />
  );
}

export function LockButton({
  title,
  onPress,
  reducedMotion,
  busy = false,
  disabled = false,
  secondary = false,
  danger = false,
}: {
  title: string;
  onPress: () => void;
  reducedMotion: boolean;
  busy?: boolean;
  disabled?: boolean;
  secondary?: boolean;
  danger?: boolean;
}) {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);
  const inactive = disabled || busy;
  return (
    <Pressable
      onPress={() => {
        if (!inactive) return onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondaryButton,
        danger && styles.dangerButton,
        inactive && styles.inactiveButton,
        pressed && styles.pressed,
        pressed && !reducedMotion && styles.pressedScale,
      ]}
    >
      {busy ? (
        <ActivityIndicator
          size="small"
          color={secondary ? colors.inkMuted : danger ? colors.danger : colors.onInk}
          accessible={false}
        />
      ) : null}
      <Text
        style={[
          styles.buttonText,
          secondary && styles.secondaryButtonText,
          danger && styles.dangerButtonText,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function ActionRow({
  icon,
  title,
  hint,
  onPress,
  disabled,
  reducedMotion,
  busy = false,
  danger = false,
  last = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint: string;
  onPress: () => void;
  disabled: boolean;
  reducedMotion: boolean;
  busy?: boolean;
  danger?: boolean;
  last?: boolean;
}) {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);
  const inactive = disabled || busy;
  const color = danger ? colors.danger : colors.inkSoft;
  return (
    <Pressable
      onPress={() => {
        if (!inactive) onPress();
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [
        styles.actionRow,
        last && styles.lastRow,
        pressed && styles.pressed,
        pressed && !reducedMotion && styles.pressedScale,
      ]}
    >
      <View style={styles.rowIcon} accessible={false} importantForAccessibility="no-hide-descendants">
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View style={styles.rowBody}>
        <Text
          style={[
            styles.rowTitle,
            danger && styles.dangerButtonText,
            inactive && styles.disabledText,
          ]}
        >
          {title}
        </Text>
        <Text style={styles.rowHint}>{hint}</Text>
      </View>
      <View style={styles.rowAccessory} accessible={false} importantForAccessibility="no-hide-descendants">
        {busy ? (
          <ActivityIndicator size="small" color={color} />
        ) : (
          <Ionicons name="chevron-forward" size={18} color={color} />
        )}
      </View>
    </Pressable>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    minHeight: 64,
    paddingVertical: Space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowIcon: {
    width: 24,
    alignItems: 'center',
    flexShrink: 0,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    ...type.bodyStrong,
  },
  rowHint: {
    ...type.caption,
    marginTop: Space.xs,
  },
  rowAccessory: {
    width: 20,
    alignItems: 'center',
    flexShrink: 0,
  },
  disabledText: {
    color: colors.inkMuted,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
    minHeight: 48,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    backgroundColor: colors.ink,
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: Radius.control,
  },
  buttonText: {
    ...type.bodyStrong,
    fontFamily: Fonts.semibold,
    color: colors.onInk,
    flexShrink: 1,
    minWidth: 0,
    textAlign: 'center',
  },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderColor: colors.lineStrong,
  },
  secondaryButtonText: {
    color: colors.ink,
  },
  dangerButton: {
    backgroundColor: colors.dangerTint,
    borderColor: colors.danger,
  },
  dangerButtonText: {
    color: colors.danger,
  },
  inactiveButton: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.75,
  },
  pressedScale: {
    transform: [{ scale: 0.98 }],
  },
  pinField: {
    fontFamily: Fonts.semibold,
    fontSize: 20,
    letterSpacing: 4,
    minHeight: 48,
    fontVariant: ['tabular-nums'],
  },
}));
