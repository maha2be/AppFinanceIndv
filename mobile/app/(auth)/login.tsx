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

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  const handleLogin = async () => {
    if (loading || googleBusy) return;
    if (!email || !password) {
      setError('Harap isi email dan password.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await authApi.login({ email, password });
      router.replace('/(tabs)');
    } catch (err) {
      setError(describeApiError(err, 'Gagal masuk. Periksa email dan password.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen contentStyle={styles.scroll} keyboardBehavior="padding">
      <View style={styles.brand}>
        <Text style={styles.wordmark}>APundi</Text>
        <View style={styles.brandRule} />
        <Text style={styles.tagline}>Buku kas pribadi</Text>
      </View>

      <View style={styles.form}>
        <Text style={styles.title}>Masuk</Text>

        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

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
          placeholder="Password kamu"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoComplete="password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={handleLogin}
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

        <View style={styles.forgotRow}>
          <Pressable
            onPress={() => router.push('/(auth)/forgot-password')}
            hitSlop={10}
            style={styles.linkTap}
            accessibilityRole="link"
            accessibilityLabel="Forgot password"
          >
            <Text style={styles.link}>Forgot password?</Text>
          </Pressable>
        </View>

        <Button
          title="Masuk"
          loading={loading}
          onPress={handleLogin}
          size="lg"
          disabled={googleBusy}
        />

        <GoogleAuthAction
          disabled={loading}
          onBusyChange={setGoogleBusy}
          onError={(message) => setError(message)}
        />

        <View style={styles.footer}>
          <Text style={styles.footerText}>Belum punya akun?</Text>
          <Pressable
            onPress={() => router.push('/(auth)/register')}
            hitSlop={10}
            style={styles.linkTap}
            accessibilityRole="link"
            accessibilityLabel="Daftar akun baru"
          >
            <Text style={styles.link}>Daftar</Text>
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
  form: {
    gap: 0,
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
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: -Space.sm,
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
