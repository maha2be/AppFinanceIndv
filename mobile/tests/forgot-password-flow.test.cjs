/**
 * Regression tests for the 3-step Indonesian forgot-password OTP flow.
 */
const assert = require('node:assert/strict');
const test = require('node:test');
const { createHarness } = require('./support/screen-harness.cjs');

function makeAxiosError(status, detail, errorCode) {
  return {
    response: {
      status,
      data: {
        detail,
        ...(errorCode ? { error_code: errorCode } : {}),
      },
    },
  };
}

function buildForgotPasswordHarness(apiOverrides = {}) {
  const routes = [];
  const alerts = [];
  const node = (type, props = {}) => {
    const children = props.children === undefined ? [] : [props.children].flat(Infinity);
    return { type, props, children };
  };
  const stub = (type) => (props = {}) => node(type, props);

  const authApi = {
    forgotPassword: async () => ({
      message: 'Kode OTP 6 digit telah dikirim ke email Anda.',
      request_id: 'req-123',
      expires_in: 600,
    }),
    verifyResetCode: async () => ({
      message: 'Kode OTP terverifikasi. Silakan buat kata sandi baru.',
    }),
    resetPassword: async () => ({
      message: 'Kata sandi berhasil diperbarui.',
    }),
    ...apiOverrides,
  };

  const harness = createHarness({
    componentPath: 'app/(auth)/forgot-password.tsx',
    modules: {
      'expo-router': {
        router: {
          replace: (target) => routes.push(['replace', target]),
          push: (target) => routes.push(['push', target]),
        },
        useFocusEffect: () => {},
      },
      '../../components/ui/Screen': { Screen: stub('Screen') },
      '../../components/ui/Input': {
        Input: (props) =>
          node('Input', {
            ...props,
            accessibilityLabel: props.accessibilityLabel ?? props.label,
            children: [props.trailing].filter(Boolean),
          }),
      },
      '../../components/ui/Button': {
        Button: (props) =>
          node('Button', {
            ...props,
            disabled: Boolean(props.disabled || props.loading),
            accessibilityLabel: props.title,
          }),
      },
      '../../services/auth': {
        authApi,
        describeApiError: (error, fallback) => error?.response?.data?.detail || fallback,
      },
      '@expo/vector-icons': { Ionicons: stub('Ionicons') },
      'react-native': {
        Alert: {
          alert: (title, message) => alerts.push({ title, message }),
        },
      },
    },
  });

  return { harness, routes, alerts };
}

test('unregistered and Google-only emails display exact Indonesian errors on step 1', async () => {
  const { harness } = buildForgotPasswordHarness({
    forgotPassword: async ({ email }) => {
      if (email === 'ghost@example.com') {
        throw makeAxiosError(404, 'Email tidak terdaftar.', 'email_not_found');
      }
      throw makeAxiosError(
        409,
        'Akun ini masuk menggunakan Google. Silakan masuk dengan Google.',
        'google_managed_account'
      );
    },
  });

  await harness.mount();
  assert.ok(harness.texts().includes('Lupa kata sandi'));

  harness.change('Email akun', 'ghost@example.com');
  await harness.press('Kirim kode OTP');
  assert.ok(harness.texts().includes('Email tidak terdaftar.'));
  assert.ok(harness.texts().includes('Lupa kata sandi'));

  harness.change('Email akun', 'google@example.com');
  await harness.press('Kirim kode OTP');
  assert.ok(
    harness.texts().includes('Akun ini masuk menggunakan Google. Silakan masuk dengan Google.')
  );
  assert.ok(harness.texts().includes('Lupa kata sandi'));
  harness.unmount();
});

test('OTP step rejects wrong 6-digit codes, auto-advances on valid OTP, and completes reset', async () => {
  const verifyCalls = [];
  const resetCalls = [];
  const { harness, routes, alerts } = buildForgotPasswordHarness({
    verifyResetCode: async (payload) => {
      verifyCalls.push(payload);
      if (payload.code !== '654321') {
        throw makeAxiosError(
          400,
          'Kode OTP salah. Periksa kembali kode di email Anda.',
          'invalid_reset_code'
        );
      }
      return { message: 'Kode OTP terverifikasi.' };
    },
    resetPassword: async (payload) => {
      resetCalls.push(payload);
      return { message: 'Kata sandi berhasil diperbarui.' };
    },
  });

  await harness.mount();
  harness.change('Email akun', 'user@example.com');
  await harness.press('Kirim kode OTP');

  // Step 2: dedicated OTP verification UI is visible.
  assert.ok(harness.texts().includes('Verifikasi kode OTP'));
  assert.ok(harness.byLabel('Digit OTP 1'));
  assert.ok(harness.byLabel('Digit OTP 6'));

  // Entering 6 wrong digits auto-verifies, shows Indonesian error, and stays on OTP step.
  harness.change('Digit OTP 1', '111111');
  await harness.settle();
  assert.equal(verifyCalls.length, 1);
  assert.equal(verifyCalls[0].code, '111111');
  assert.ok(harness.texts().includes('Verifikasi kode OTP'));
  assert.ok(harness.texts().includes('Kode OTP salah. Periksa kembali kode di email Anda.'));

  // Entering 6 valid digits auto-verifies and automatically transitions to Step 3.
  harness.change('Digit OTP 1', '654321');
  await harness.settle();
  assert.equal(verifyCalls.length, 2);
  assert.equal(verifyCalls[1].code, '654321');
  assert.ok(harness.texts().includes('Buat kata sandi baru'));
  assert.ok(harness.texts().includes('user@example.com'));

  // Step 3: toggle password visibility & mismatch check before saving.
  assert.equal(harness.byLabel('Kata sandi baru').props.secureTextEntry, true);
  await harness.press('Tampilkan kata sandi baru');
  assert.equal(harness.byLabel('Kata sandi baru').props.secureTextEntry, false);

  harness.change('Kata sandi baru', 'rahasia123');
  harness.change('Konfirmasi kata sandi baru', 'beda12345');
  assert.equal(
    harness.byLabel('Konfirmasi kata sandi baru').props.error,
    'Konfirmasi kata sandi tidak cocok.'
  );

  harness.change('Konfirmasi kata sandi baru', 'rahasia123');
  await harness.press('Simpan kata sandi baru');

  assert.equal(resetCalls.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(resetCalls[0])), {
    request_id: 'req-123',
    code: '654321',
    new_password: 'rahasia123',
  });
  assert.equal(alerts.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(routes)), [['replace', '/(auth)/login']]);
  harness.unmount();
});
