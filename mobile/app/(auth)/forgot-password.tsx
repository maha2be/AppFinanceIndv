import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Fonts, Radius, Space } from '../../utils/theme';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Screen } from '../../components/ui/Screen';
import { OtpCodeInput } from '../../components/auth/OtpCodeInput';
import { ForgotPasswordStep, useForgotPasswordFlow } from '../../hooks/useForgotPasswordFlow';

const STEPS: Array<{ key: ForgotPasswordStep; label: string }> = [
  { key: 'email', label: '1. Email' },
  { key: 'otp', label: '2. Kode OTP' },
  { key: 'reset', label: '3. Sandi Baru' },
];

export default function ForgotPasswordScreen() {
  const flow = useForgotPasswordFlow();
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  const activeIndex = STEPS.findIndex((item) => item.key === flow.step);
  const resendTimerLabel = `00:${String(flow.resendSeconds).padStart(2, '0')}`;

  return (
    <Screen contentStyle={styles.scroll} bottomInset keyboardBehavior="padding">
      <View style={styles.brand}>
        <Text style={styles.wordmark}>APundi</Text>
        <View style={styles.brandRule} />
        <Text style={styles.tagline}>Pemulihan akun</Text>
      </View>

      <View style={styles.stepRow} accessibilityLabel="Tahap pemulihan akun">
        {STEPS.map((item, index) => {
          const isActive = index === activeIndex;
          const isCompleted = index < activeIndex;
          return (
            <View
              key={item.key}
              style={[
                styles.stepChip,
                isActive && styles.stepChipActive,
                isCompleted && styles.stepChipDone,
              ]}
            >
              <Text
                style={[
                  styles.stepChipText,
                  isActive && styles.stepChipTextActive,
                  isCompleted && styles.stepChipTextDone,
                ]}
              >
                {item.label}
              </Text>
            </View>
          );
        })}
      </View>

      {flow.step === 'email' ? (
        <View style={styles.form}>
          <Text style={styles.title}>Lupa kata sandi</Text>
          <Text style={styles.subtitle}>
            Masukkan email yang terdaftar pada akun APundi Anda untuk menerima kode OTP 6 angka.
          </Text>

          {flow.error ? (
            <View style={styles.errorBanner} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{flow.error}</Text>
            </View>
          ) : null}

          <Input
            label="Email akun"
            placeholder="nama@email.com"
            value={flow.email}
            onChangeText={flow.setEmail}
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            returnKeyType="send"
            onSubmitEditing={flow.handleRequestCode}
            accessibilityLabel="Email akun"
          />

          <Button
            title="Kirim kode OTP"
            loading={flow.loading}
            onPress={flow.handleRequestCode}
            size="lg"
          />

          <View style={styles.footer}>
            <Pressable
              onPress={flow.handleBackToLogin}
              hitSlop={10}
              style={styles.linkTap}
              accessibilityRole="link"
              accessibilityLabel="Kembali ke halaman masuk"
            >
              <Text style={styles.link}>Kembali ke halaman masuk</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {flow.step === 'otp' ? (
        <View style={styles.form}>
          <Text style={styles.title}>Verifikasi kode OTP</Text>
          <Text style={styles.subtitle}>
            Masukkan 6 angka kode OTP yang dikirim ke{' '}
            <Text style={styles.emailHighlight}>{flow.verifiedEmail}</Text>. Berlaku selama 10
            menit.
          </Text>

          {flow.error ? (
            <View style={styles.errorBanner} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{flow.error}</Text>
            </View>
          ) : null}

          <OtpCodeInput
            value={flow.code}
            onChange={flow.handleOtpChange}
            disabled={flow.verifyingOtp || flow.resending}
            hasError={Boolean(flow.error)}
          />

          {flow.verifyingOtp ? (
            <View style={styles.verifyingRow} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={colors.ink} />
              <Text style={styles.verifyingText}>Memeriksa kode OTP...</Text>
            </View>
          ) : (
            <Text style={styles.otpHint}>
              Isi 6 angka kode dari email Anda. Layar berikutnya akan terbuka otomatis jika kode
              benar.
            </Text>
          )}

          <Button
            title={
              flow.resendSeconds > 0
                ? `Kirim ulang kode (${resendTimerLabel})`
                : 'Kirim ulang kode OTP'
            }
            variant="secondary"
            loading={flow.resending}
            disabled={flow.verifyingOtp || flow.resendSeconds > 0}
            onPress={flow.handleResendCode}
            style={styles.secondaryAction}
          />

          <View style={styles.footer}>
            <Pressable
              disabled={flow.verifyingOtp || flow.resending}
              onPress={flow.handleChangeEmail}
              hitSlop={10}
              style={styles.linkTap}
              accessibilityRole="button"
              accessibilityState={{ disabled: flow.verifyingOtp || flow.resending }}
              accessibilityLabel="Gunakan email lain"
            >
              <Text style={styles.link}>Gunakan email lain</Text>
            </Pressable>
            <Text style={styles.footerDot}>·</Text>
            <Pressable
              onPress={flow.handleBackToLogin}
              hitSlop={10}
              style={styles.linkTap}
              accessibilityRole="link"
              accessibilityLabel="Kembali ke halaman masuk"
            >
              <Text style={styles.link}>Kembali ke halaman masuk</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {flow.step === 'reset' ? (
        <View style={styles.form}>
          <Text style={styles.title}>Buat kata sandi baru</Text>
          <Text style={styles.subtitle}>
            OTP berhasil diverifikasi. Buat kata sandi baru untuk akun Anda di bawah ini.
          </Text>

          <View style={styles.verifiedBanner}>
            <Ionicons name="checkmark-circle-outline" size={18} color={colors.income} />
            <View style={styles.verifiedTextWrap}>
              <Text style={styles.verifiedLabel}>Email akun terverifikasi</Text>
              <Text style={styles.verifiedAddress}>{flow.verifiedEmail}</Text>
            </View>
          </View>

          {flow.error ? (
            <View style={styles.errorBanner} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{flow.error}</Text>
            </View>
          ) : null}

          <Input
            label="Kata sandi baru"
            placeholder="Minimal 8 karakter"
            value={flow.newPassword}
            onChangeText={flow.setNewPassword}
            secureTextEntry={!flow.showNewPassword}
            autoComplete="new-password"
            textContentType="newPassword"
            hint="Minimal 8 karakter, maksimal 72 byte UTF-8"
            returnKeyType="next"
            accessibilityLabel="Kata sandi baru"
            trailing={
              <Pressable
                onPress={flow.toggleShowNewPassword}
                disabled={false}
                hitSlop={8}
                style={styles.eyeTap}
                accessibilityRole="button"
                accessibilityLabel={
                  flow.showNewPassword
                    ? 'Sembunyikan kata sandi baru'
                    : 'Tampilkan kata sandi baru'
                }
                accessibilityState={{ selected: flow.showNewPassword }}
              >
                <Ionicons
                  name={flow.showNewPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={19}
                  color={colors.inkSoft}
                />
              </Pressable>
            }
          />

          <Input
            label="Konfirmasi kata sandi baru"
            placeholder="Ulangi kata sandi baru"
            value={flow.confirmPassword}
            onChangeText={flow.setConfirmPassword}
            secureTextEntry={!flow.showConfirmPassword}
            autoComplete="new-password"
            textContentType="newPassword"
            error={
              flow.confirmMismatch ? 'Konfirmasi kata sandi tidak cocok.' : undefined
            }
            returnKeyType="done"
            onSubmitEditing={flow.handleResetPassword}
            accessibilityLabel="Konfirmasi kata sandi baru"
            trailing={
              <Pressable
                onPress={flow.toggleShowConfirmPassword}
                disabled={false}
                hitSlop={8}
                style={styles.eyeTap}
                accessibilityRole="button"
                accessibilityLabel={
                  flow.showConfirmPassword
                    ? 'Sembunyikan konfirmasi kata sandi'
                    : 'Tampilkan konfirmasi kata sandi'
                }
                accessibilityState={{ selected: flow.showConfirmPassword }}
              >
                <Ionicons
                  name={flow.showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={19}
                  color={colors.inkSoft}
                />
              </Pressable>
            }
          />

          <Button
            title="Simpan kata sandi baru"
            loading={flow.loading}
            onPress={flow.handleResetPassword}
            size="lg"
          />

          <View style={styles.footer}>
            <Pressable
              onPress={flow.handleBackToLogin}
              hitSlop={10}
              style={styles.linkTap}
              accessibilityRole="link"
              accessibilityLabel="Kembali ke halaman masuk"
            >
              <Text style={styles.link}>Kembali ke halaman masuk</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const useStyles = createThemedStyles(({ colors, type }) =>
  StyleSheet.create({
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingTop: Space.xxl,
      paddingBottom: Space.xxl,
    },
    brand: {
      alignItems: 'center',
      marginBottom: Space.xl,
      gap: Space.sm,
    },
    wordmark: {
      ...type.h1,
      fontSize: 44,
      lineHeight: 48,
    },
    brandRule: {
      width: 28,
      height: 1,
      backgroundColor: colors.lineStrong,
    },
    tagline: {
      ...type.micro,
      textTransform: 'uppercase',
    },
    stepRow: {
      flexDirection: 'row',
      gap: Space.xs,
      marginBottom: Space.xl,
    },
    stepChip: {
      flex: 1,
      paddingVertical: Space.xs,
      paddingHorizontal: Space.sm,
      borderRadius: Radius.control,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      alignItems: 'center',
    },
    stepChipActive: {
      borderColor: colors.ink,
      backgroundColor: colors.ink,
    },
    stepChipDone: {
      borderColor: colors.income,
      backgroundColor: colors.incomeTint,
    },
    stepChipText: {
      fontFamily: Fonts.medium,
      fontSize: 11,
      lineHeight: 15,
      color: colors.inkMuted,
    },
    stepChipTextActive: {
      color: colors.onInk,
    },
    stepChipTextDone: {
      color: colors.income,
    },
    form: {
      gap: 0,
    },
    title: {
      ...type.h2,
      marginBottom: Space.xs,
    },
    subtitle: {
      ...type.body,
      color: colors.inkSoft,
      marginBottom: Space.lg,
    },
    emailHighlight: {
      fontFamily: Fonts.semibold,
      color: colors.ink,
    },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.sm,
      padding: Space.md,
      borderRadius: Radius.control,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
      backgroundColor: colors.dangerTint,
      marginBottom: Space.md,
    },
    errorText: {
      ...type.caption,
      color: colors.danger,
      flex: 1,
    },
    verifiedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.sm,
      padding: Space.md,
      borderRadius: Radius.control,
      borderWidth: 1,
      borderColor: colors.lineStrong,
      backgroundColor: colors.surfaceAlt,
      marginBottom: Space.lg,
    },
    verifiedTextWrap: {
      flex: 1,
      gap: 2,
    },
    verifiedLabel: {
      ...type.micro,
      color: colors.income,
      textTransform: 'uppercase',
    },
    verifiedAddress: {
      ...type.bodyStrong,
      color: colors.ink,
    },
    verifyingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Space.sm,
      marginBottom: Space.md,
    },
    verifyingText: {
      ...type.caption,
      color: colors.ink,
    },
    otpHint: {
      ...type.caption,
      color: colors.inkSoft,
      textAlign: 'center',
      marginBottom: Space.lg,
    },
    eyeTap: {
      minWidth: 36,
      minHeight: 36,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryAction: {
      marginTop: Space.xs,
    },
    footer: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: Space.sm,
      marginTop: Space.xl,
    },
    footerDot: {
      ...type.caption,
      color: colors.inkMuted,
    },
    linkTap: {
      minHeight: 44,
      justifyContent: 'center',
    },
    link: {
      ...type.caption,
      color: colors.ink,
      textDecorationLine: 'underline',
    },
  })
);
