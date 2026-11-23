import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Space } from '../../utils/theme';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Screen } from '../../components/ui/Screen';
import { authApi, describeApiError } from '../../services/auth';
import { GoogleAuthAction } from '../../components/auth/GoogleAuthAction';

export default function RegisterScreen() {
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  const handleRegister = async () => {
    if (loading || googleBusy) return;
    if (!email || !password) {
      setError('Harap isi email dan password.');
      return;
    }
    if (password.length < 6) {
      setError('Password minimal 6 karakter.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await authApi.register({
        email,
        password,
        first_name: firstName || undefined,
      });
      router.replace('/(tabs)');
    } catch (err) {
      setError(describeApiError(err, 'Gagal mendaftar. Silakan coba lagi.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen contentStyle={styles.scroll}>
      <View style={styles.brand}>
        <Text style={styles.wordmark}>APundi</Text>
        <View style={styles.brandRule} />
        <Text style={styles.tagline}>Buku kas pribadi</Text>
      </View>

      <View>
        <Text style={styles.title}>Buat akun</Text>

        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <Input
          label="Nama"
          placeholder="Nama panggilan"
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
          textContentType="givenName"
          returnKeyType="next"
        />

        <Input
          label="Email"
          placeholder="nama@email.com"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          keyboardType="email-address"
          returnKeyType="next"
        />

        <Input
          label="Password"
          placeholder="Minimal 6 karakter"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoComplete="new-password"
          textContentType="newPassword"
          hint="Minimal 6 karakter"
          returnKeyType="done"
          onSubmitEditing={handleRegister}
          trailing={
            <Pressable
              onPress={() => setShowPassword((prev) => !prev)}
              disabled={false}
              hitSlop={8}
              style={styles.eyeTap}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              accessibilityState={{ selected: showPassword }}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={19}
                color={colors.inkSoft}
              />
            </Pressable>
          }
        />

        <Button
          title="Daftar"
          loading={loading}
          onPress={handleRegister}
          size="lg"
          disabled={googleBusy}
        />

        <GoogleAuthAction
          disabled={loading}
          onBusyChange={setGoogleBusy}
          onError={(message) => setError(message)}
        />

        <View style={styles.footer}>
          <Text style={styles.footerText}>Sudah punya akun?</Text>
          <Pressable
            onPress={() => router.push('/(auth)/login')}
            hitSlop={10}
            style={styles.linkTap}
            accessibilityRole="link"
            accessibilityLabel="Masuk ke akun"
          >
            <Text style={styles.link}>Masuk</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingTop: Space.xxl,
    paddingBottom: Space.xxl,
  },
  brand: {
    alignItems: 'center',
    marginBottom: Space.xxl,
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
  title: {
    ...type.h2,
    marginBottom: Space.lg,
  },
  error: {
    ...type.caption,
    color: colors.danger,
    marginBottom: Space.md,
  },
  eyeTap: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Space.sm,
    marginTop: Space.xl,
  },
  footerText: {
    ...type.caption,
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
}));
