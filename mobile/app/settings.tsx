import { AppAlert as Alert } from '../services/appAlert';
import React, { useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius, Space } from '../utils/theme';
import { createThemedStyles, useTheme } from '../services/theme';
import { useSettingsProfile } from '../hooks/useSettingsProfile';
import { Screen } from '../components/ui/Screen';
import { FadeIn } from '../components/ui/FadeIn';
import { DetailRow, ReminderRow, SettingsRow, ThemeRow } from '../components/settings/SettingsRows';
import { LinkGoogleSheet } from '../components/auth/LinkGoogleSheet';
import { getAppLockState, subscribeAppLock } from '../services/appLock';
import {
  sendTestInstallmentNotification,
  setInstallmentRemindersEnabled,
  setInstallmentReminderTime,
  useInstallmentReminders,
} from '../services/installmentNotifications';

export default function SettingsScreen() {
  const {
    mounted,
    focused,
    user,
    error,
    profileLoading,
    googleAvailable,
    linkSheetVisible,
    linking,
    unlinking,
    profileReady,
    accountBusy,
    profileActionsDisabled,
    canUseProfile,
    loadProfile,
    openGoogleLinkSheet,
    closeGoogleLinkSheet,
    handleGoogleLinked,
    handleLinkTelegram,
    handleUnlinkTelegram,
  } = useSettingsProfile();
  const { width, fontScale } = useWindowDimensions();
  const stackDetails = width < 360 || fontScale > 1.3;
  const appLock = useSyncExternalStore(
    subscribeAppLock,
    getAppLockState,
    getAppLockState
  );
  const theme = useTheme();
  const { mode: themeMode, colors, setThemeMode } = theme;
  const reminders = useInstallmentReminders();
  const [testingReminder, setTestingReminder] = useState(false);
  const styles = useStyles(theme);

  const profileStatus = profileLoading ? 'Loading account details...' : 'Account details unavailable.';
  const lockHint = !appLock.ready
    ? 'Memuat status keamanan perangkat...'
    : !appLock.supported
    ? 'Tidak tersedia di perangkat ini.'
    : appLock.enabled
    ? appLock.patternEnabled && appLock.biometricsEnabled
      ? 'Aktif · PIN 6 digit, pola kunci, dan sidik jari / biometrik'
      : appLock.patternEnabled
      ? 'Aktif · PIN 6 digit dan pola kunci'
      : appLock.biometricsEnabled
      ? 'Aktif · PIN 6 digit dan sidik jari / biometrik'
      : 'Aktif · PIN 6 digit'
    : 'Nonaktif · Lindungi aplikasi dengan PIN 6 digit';
  const googleLinkable = profileReady && googleAvailable === true && user?.has_password === true;
  const googleTitle = !profileReady
    ? 'Google'
    : user?.google_linked
    ? 'Google tertaut'
    : googleLinkable
    ? 'Tautkan akun Google'
    : googleAvailable === null
    ? 'Google'
    : 'Google belum tersedia';
  const googleHint = !profileReady
    ? profileStatus
    : user?.google_linked
    ? 'Kamu bisa masuk memakai akun Google yang sudah ditautkan.'
    : googleAvailable === null
    ? 'Checking availability...'
    : googleLinkable
    ? 'Masuk lebih cepat dengan akun Google yang emailnya sama.'
    : googleAvailable === false
    ? 'Google sign-in is not available in this build.'
    : 'Google linking requires an account password.';

  return (
    <Screen bottomInset contentStyle={styles.content}>
      <FadeIn>
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={8}
            style={styles.back}
            accessibilityRole="button"
            accessibilityLabel="Kembali"
          >
            <Ionicons name="arrow-back" size={20} color={colors.ink} />
          </Pressable>
          <Text style={styles.title} accessibilityRole="header">Pengaturan</Text>
        </View>

        {error ? (
          <View style={styles.errorPanel}>
            <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text>
            <SettingsRow
              icon="refresh-outline"
              title="Coba lagi"
              onPress={loadProfile}
              disabled={profileLoading || accountBusy}
              busy={profileLoading}
              styles={styles}
              colors={colors}
              last
            />
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel} accessibilityRole="header">Account security</Text>
          <SettingsRow
            icon="lock-closed-outline"
            title="Kunci aplikasi"
            hint={lockHint}
            onPress={() => router.push('/app-lock' as never)}
            disabled={accountBusy}
            styles={styles}
            colors={colors}
          />
          <SettingsRow
            icon="key-outline"
            title="Change password"
            hint={!profileReady
              ? profileStatus
              : user?.has_password === false
              ? 'Signed in with Google. View password management info.'
              : 'Update your password and sign out other devices.'}
            onPress={() => {
              if (canUseProfile()) router.push('/change-password');
            }}
            disabled={profileActionsDisabled}
            styles={styles}
            colors={colors}
            last
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel} accessibilityRole="header">Connected accounts</Text>
          <SettingsRow
            icon="paper-plane-outline"
            title={profileReady && user?.telegram_linked ? 'New Telegram link code' : 'Hubungkan akun Telegram'}
            hint={!profileReady
              ? profileStatus
              : user?.telegram_linked
              ? 'Connected. Request a new code to switch Telegram accounts.'
              : 'Not linked. Request a code, then send /link <code> to APundi Telegram bot.'}
            onPress={handleLinkTelegram}
            disabled={profileActionsDisabled}
            busy={linking}
            styles={styles}
            colors={colors}
          />
          {(profileReady || unlinking) && user?.telegram_linked ? (
            <SettingsRow
              icon="unlink-outline"
              title="Putuskan tautan Telegram"
              hint="Your financial records stay intact."
              onPress={handleUnlinkTelegram}
              disabled={profileActionsDisabled}
              busy={unlinking}
              styles={styles}
              colors={colors}
            />
          ) : null}
          <SettingsRow
            icon="logo-google"
            title={googleTitle}
            hint={googleHint}
            onPress={googleLinkable && !user?.google_linked ? openGoogleLinkSheet : undefined}
            disabled={profileActionsDisabled}
            complete={profileReady && !!user?.google_linked}
            styles={styles}
            colors={colors}
            last
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel} accessibilityRole="header">Preferences & app</Text>
          <ThemeRow
            mode={themeMode}
            onSelect={(next) => {
              void setThemeMode(next);
            }}
            stacked={stackDetails}
            disabled={accountBusy}
            styles={styles}
            colors={colors}
          />
          <ReminderRow
            reminders={reminders}
            stacked={stackDetails}
            disabled={accountBusy}
            testing={testingReminder}
            onToggle={async (next) => {
              const status = await setInstallmentRemindersEnabled(next);
              if (next && status === 'denied') {
                Alert.alert(
                  'Izin notifikasi ditolak',
                  'Aktifkan izin notifikasi untuk APundi / Expo Go di pengaturan perangkat.'
                );
              }
            }}
            onSelectHour={(hour) => {
              void setInstallmentReminderTime(hour, 0);
            }}
            onTest={async () => {
              if (testingReminder) return;
              setTestingReminder(true);
              try {
                await sendTestInstallmentNotification();
                if (mounted.current && focused.current) {
                  Alert.alert(
                    'Notifikasi dijadwalkan',
                    'Pengingat cicilan akan muncul di panel notifikasi perangkat dalam 2 detik.'
                  );
                }
              } catch (err) {
                if (mounted.current && focused.current) {
                  Alert.alert(
                    'Gagal mengirim notifikasi',
                    err instanceof Error ? err.message : 'Coba lagi sebentar lagi.'
                  );
                }
              } finally {
                if (mounted.current) setTestingReminder(false);
              }
            }}
            styles={styles}
            colors={colors}
          />
          <DetailRow label="Mata uang" value={user?.currency || (profileLoading ? 'Loading...' : 'Not available')} stacked={stackDetails} styles={styles} />
          <DetailRow label="Zona waktu" value={user?.timezone || (profileLoading ? 'Loading...' : 'Not available')} stacked={stackDetails} styles={styles} />
          <DetailRow label="Versi" value="1.2.0" stacked={stackDetails} styles={styles} last />
        </View>

        <View style={styles.dangerArea}>
          <Text style={styles.sectionLabel} accessibilityRole="header">Permanent deletion</Text>
          <SettingsRow
            icon="trash-outline"
            title="Delete account"
            hint="Permanently delete your account and all financial records."
            onPress={() => {
              if (canUseProfile()) router.push('/delete-account');
            }}
            disabled={profileActionsDisabled}
            danger
            styles={styles}
            colors={colors}
            last
          />
        </View>
      </FadeIn>

      <LinkGoogleSheet
        visible={linkSheetVisible}
        onClose={closeGoogleLinkSheet}
        onLinked={handleGoogleLinked}
      />
    </Screen>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginBottom: Space.lg,
  },
  back: {
    width: 44,
    height: 44,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginLeft: -Space.sm,
  },
  title: {
    ...type.h2,
    flex: 1,
  },
  section: {
    marginBottom: Space.xl,
  },
  sectionLabel: {
    ...type.caption,
    fontFamily: Fonts.semibold,
    color: colors.ink,
    marginBottom: Space.xs,
  },
  navRow: {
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
  rowAccessory: {
    width: 20,
    alignItems: 'center',
    flexShrink: 0,
  },
  navBody: {
    flex: 1,
    minWidth: 0,
  },
  navTitle: {
    ...type.bodyStrong,
  },
  dangerTitle: {
    color: colors.danger,
  },
  disabledTitle: {
    color: colors.inkMuted,
  },
  navHint: {
    ...type.caption,
    marginTop: Space.xs,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
    minHeight: 64,
    paddingVertical: Space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  themeMeta: {
    flex: 1,
    minWidth: 0,
  },
  themeLabel: {
    ...type.bodyStrong,
  },
  themeOptions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    flexShrink: 0,
  },
  themeOptionsStacked: {
    marginTop: Space.xs,
  },
  themeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: Space.md,
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
  },
  themeOptionStacked: {
    flex: 1,
  },
  themeOptionActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  themeOptionPressed: {
    opacity: 0.8,
  },
  themeOptionText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkSoft,
  },
  themeOptionTextActive: {
    color: colors.onInk,
    fontFamily: Fonts.semibold,
  },
  reminderBlock: {
    paddingVertical: Space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    gap: Space.md,
  },
  reminderTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  reminderControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    flexWrap: 'wrap',
  },
  reminderControlsStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  hourOptions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
  },
  hourPill: {
    minHeight: 40,
    paddingHorizontal: Space.md,
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testNotifyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: Space.md,
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surfaceAlt,
  },
  testNotifyText: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    minHeight: 48,
    paddingVertical: Space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  stackedDetail: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: Space.xs,
  },
  rowLabel: {
    ...type.body,
    color: colors.inkSoft,
    flex: 1,
    minWidth: 0,
  },
  rowValue: {
    ...type.bodyStrong,
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  stackedValue: {
    flex: 0,
    textAlign: 'left',
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  pressed: {
    backgroundColor: colors.inkTint,
  },
  errorPanel: {
    paddingHorizontal: Space.lg,
    paddingTop: Space.md,
    borderRadius: Radius.block,
    backgroundColor: colors.dangerTint,
    marginBottom: Space.xl,
  },
  errorText: {
    ...type.body,
    color: colors.danger,
  },
  dangerArea: {
    marginTop: Space.md,
    padding: Space.lg,
    borderRadius: Radius.block,
    backgroundColor: colors.dangerTint,
  },
}));
