import React from 'react';
import { ActivityIndicator, Pressable, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemeMode } from '../../utils/theme';
import { useTheme } from '../../services/theme';
import { useInstallmentReminders } from '../../services/installmentNotifications';

export type SettingsStyles = Record<string, any>;

export type SettingsRowProps = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint?: string;
  onPress?: () => void;
  disabled?: boolean;
  busy?: boolean;
  complete?: boolean;
  danger?: boolean;
  last?: boolean;
  styles: SettingsStyles;
  colors: ReturnType<typeof useTheme>['colors'];
};

export function SettingsRow({
  icon,
  title,
  hint,
  onPress,
  disabled = false,
  busy = false,
  complete = false,
  danger = false,
  last = false,
  styles,
  colors,
}: SettingsRowProps) {
  const inactive = disabled || busy;
  const color = danger ? colors.danger : inactive && onPress ? colors.inkMuted : colors.inkSoft;
  const content = (
    <>
      <View style={styles.rowIcon} accessible={false} importantForAccessibility="no-hide-descendants">
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View style={styles.navBody}>
        <Text
          style={[
            styles.navTitle,
            danger && styles.dangerTitle,
            inactive && onPress && styles.disabledTitle,
          ]}
        >
          {title}
        </Text>
        {hint ? <Text style={styles.navHint}>{hint}</Text> : null}
      </View>
      <View
        style={styles.rowAccessory}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        {busy ? (
          <ActivityIndicator size="small" color={color} />
        ) : onPress ? (
          <Ionicons name="chevron-forward" size={18} color={color} />
        ) : complete ? (
          <Ionicons name="checkmark-circle-outline" size={20} color={colors.inkSoft} />
        ) : null}
      </View>
    </>
  );

  return onPress ? (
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
      {content}
    </Pressable>
  ) : (
    <View
      style={[styles.navRow, last && styles.lastRow]}
      accessible
      accessibilityLabel={hint ? `${title}. ${hint}` : title}
    >
      {content}
    </View>
  );
}

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  accessibilityLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { mode: 'light', label: 'Light', accessibilityLabel: 'Tema Light', icon: 'sunny-outline' },
  { mode: 'dark', label: 'Dark', accessibilityLabel: 'Tema Dark', icon: 'moon-outline' },
];

export function ThemeRow({
  mode,
  onSelect,
  stacked,
  disabled = false,
  styles,
  colors,
}: {
  mode: ThemeMode;
  onSelect: (mode: ThemeMode) => void;
  stacked: boolean;
  disabled?: boolean;
  styles: SettingsStyles;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  return (
    <View style={[styles.themeRow, stacked && styles.stackedDetail]}>
      <View style={styles.themeMeta}>
        <Text style={styles.themeLabel}>Tema tampilan</Text>
        <Text style={styles.navHint}>{mode === 'dark' ? 'Mode gelap aktif' : 'Mode terang aktif'}</Text>
      </View>
      <View
        style={[styles.themeOptions, stacked && styles.themeOptionsStacked]}
        accessibilityRole="radiogroup"
        accessibilityLabel="Tema tampilan"
      >
        {THEME_OPTIONS.map((option) => {
          const active = mode === option.mode;
          return (
            <Pressable
              key={option.mode}
              onPress={() => {
                if (!disabled) onSelect(option.mode);
              }}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityLabel={option.accessibilityLabel}
              accessibilityState={{ checked: active, selected: active, disabled }}
              style={({ pressed }) => [
                styles.themeOption,
                stacked && styles.themeOptionStacked,
                active && styles.themeOptionActive,
                pressed && !disabled && styles.themeOptionPressed,
              ]}
            >
              <Ionicons
                name={option.icon}
                size={15}
                color={active ? colors.onInk : colors.inkSoft}
              />
              <Text style={[styles.themeOptionText, active && styles.themeOptionTextActive]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const REMINDER_HOURS = [8, 9, 20] as const;

function formatHour(hour: number, minute = 0): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function ReminderRow({
  reminders,
  stacked,
  disabled = false,
  testing = false,
  onToggle,
  onSelectHour,
  onTest,
  styles,
  colors,
}: {
  reminders: ReturnType<typeof useInstallmentReminders>;
  stacked: boolean;
  disabled?: boolean;
  testing?: boolean;
  onToggle: (enabled: boolean) => void;
  onSelectHour: (hour: number) => void;
  onTest: () => void;
  styles: SettingsStyles;
  colors: ReturnType<typeof useTheme>['colors'];
}) {
  const hint = !reminders.supported
    ? 'Notifikasi perangkat tidak tersedia di versi web.'
    : !reminders.enabled
    ? 'Nonaktif · Pengingat jatuh tempo cicilan dimatikan'
    : reminders.permission === 'denied'
    ? 'Izin notifikasi ditolak · Aktifkan di pengaturan perangkat'
    : reminders.permission === 'granted'
    ? `Aktif · Pengingat H-3, H-1 & hari-H pukul ${formatHour(reminders.hour, reminders.minute)} (${reminders.scheduledCount} terjadwal)`
    : `Siap · Aktifkan izin atau uji notifikasi (${formatHour(reminders.hour, reminders.minute)})`;

  return (
    <View style={styles.reminderBlock}>
      <View style={styles.reminderTop}>
        <View style={styles.themeMeta}>
          <Text style={styles.themeLabel}>Pengingat cicilan</Text>
          <Text style={styles.navHint}>{hint}</Text>
        </View>
        {reminders.supported ? (
          <Switch
            value={reminders.enabled}
            onValueChange={onToggle}
            disabled={disabled}
            trackColor={{ false: colors.lineStrong, true: colors.inkSoft }}
            thumbColor={colors.surface}
            ios_backgroundColor={colors.lineStrong}
            accessibilityLabel="Aktifkan pengingat cicilan"
          />
        ) : null}
      </View>

      {reminders.supported && reminders.enabled ? (
        <View style={[styles.reminderControls, stacked && styles.reminderControlsStacked]}>
          <View
            style={styles.hourOptions}
            accessibilityRole="radiogroup"
            accessibilityLabel="Jam pengingat cicilan"
          >
            {REMINDER_HOURS.map((hour) => {
              const active = reminders.hour === hour;
              const label = formatHour(hour);
              return (
                <Pressable
                  key={hour}
                  onPress={() => {
                    if (!disabled) onSelectHour(hour);
                  }}
                  disabled={disabled}
                  accessibilityRole="radio"
                  accessibilityLabel={`Jam pengingat ${label}`}
                  accessibilityState={{ checked: active, selected: active, disabled }}
                  style={({ pressed }) => [
                    styles.hourPill,
                    active && styles.themeOptionActive,
                    pressed && !disabled && styles.themeOptionPressed,
                  ]}
                >
                  <Text style={[styles.themeOptionText, active && styles.themeOptionTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={onTest}
            disabled={disabled || testing}
            accessibilityRole="button"
            accessibilityLabel="Uji notifikasi cicilan"
            accessibilityState={{ disabled: disabled || testing, busy: testing }}
            style={({ pressed }) => [
              styles.testNotifyButton,
              pressed && !disabled && !testing && styles.themeOptionPressed,
            ]}
          >
            {testing ? (
              <ActivityIndicator size="small" color={colors.ink} />
            ) : (
              <Ionicons name="notifications-outline" size={15} color={colors.ink} />
            )}
            <Text style={styles.testNotifyText}>Uji notifikasi</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export function DetailRow({
  label,
  value,
  stacked,
  last = false,
  styles,
}: {
  label: string;
  value: string;
  stacked: boolean;
  last?: boolean;
  styles: SettingsStyles;
}) {
  return (
    <View style={[styles.detailRow, stacked && styles.stackedDetail, last && styles.lastRow]}>
      <Text style={[styles.rowLabel, stacked && styles.stackedValue]}>{label}</Text>
      <Text style={[styles.rowValue, stacked && styles.stackedValue]}>{value}</Text>
    </View>
  );
}
