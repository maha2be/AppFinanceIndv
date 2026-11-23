/**
 * Regression tests for APundi v1.2.0 branding, login/register password visibility
 * toggle, and startup auto-update + auto-restart flow.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createHarness, loadTsModule, mobileRoot, tokenProxy } = require('./support/screen-harness.cjs');

function node(type, props = {}) {
  const children = props.children === undefined ? [] : [props.children].flat(Infinity);
  return { type, props, children };
}

const stub = (type) => (props = {}) => node(type, props);

function loadUpdatesService() {
  return loadTsModule(
    path.join(mobileRoot, 'services/appUpdates.ts'),
    (name) => {
      if (name === 'react-native') return { Platform: { OS: 'android' } };
      throw new Error(`Unexpected import in appUpdates.ts: ${name}`);
    }
  );
}

test('APundi v1.2.0 branding and version are consistent across config and screens', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8')).expo;
  const pkgJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'package.json'), 'utf8'));
  assert.equal(appJson.name, 'APundi');
  assert.equal(appJson.version, '1.2.0');
  assert.equal(pkgJson.version, '1.2.0');

  for (const rel of [
    'app/_layout.tsx',
    'app/(auth)/login.tsx',
    'app/(auth)/register.tsx',
    'app/(auth)/forgot-password.tsx',
    'components/security/AppLockView.tsx',
  ]) {
    const src = fs.readFileSync(path.join(mobileRoot, rel), 'utf8');
    assert.ok(src.includes('APundi'), `${rel} must display APundi wordmark`);
    assert.equal(src.includes('Bot04'), false, `${rel} must not retain Bot04`);
  }
});

test('LoginScreen and RegisterScreen toggle password visibility with the eye icon', async () => {
  for (const componentPath of ['app/(auth)/login.tsx', 'app/(auth)/register.tsx']) {
    const harness = createHarness({
      componentPath,
      modules: {
        'expo-router': {
          router: { push: () => {}, replace: () => {}, back: () => {} },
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
        '../../components/ui/Button': { Button: stub('Button') },
        '../../components/auth/GoogleAuthAction': { GoogleAuthAction: stub('GoogleAuthAction') },
        '../../services/auth': {
          authApi: { login: async () => ({}), register: async () => ({}) },
          describeApiError: (_e, f) => f,
        },
      },
    });

    await harness.mount();
    assert.ok(harness.texts().includes('APundi'));

    const pwdField = () => harness.byLabel('Password');
    assert.equal(pwdField().props.secureTextEntry, true);
    assert.ok(harness.byLabel('Tampilkan password'));

    await harness.press('Tampilkan password');
    assert.equal(pwdField().props.secureTextEntry, false);
    assert.ok(harness.byLabel('Sembunyikan password'));

    await harness.press('Sembunyikan password');
    assert.equal(pwdField().props.secureTextEntry, true);
    assert.ok(harness.byLabel('Tampilkan password'));
  }
});

test('checkAndApplyStartupUpdate downloads new updates, restarts automatically, and fails open on errors/timeouts', async () => {
  const updates = loadUpdatesService();

  // Disabled (Expo Go / dev) skips immediately.
  const skippedPhases = [];
  const skipped = await updates.checkAndApplyStartupUpdate((p) => skippedPhases.push(p), {
    updatesModule: {
      isEnabled: false,
      checkForUpdateAsync: async () => ({ isAvailable: true }),
      fetchUpdateAsync: async () => ({ isNew: true }),
      reloadAsync: async () => {},
    },
  });
  assert.equal(skipped.outcome, 'skipped');
  assert.deepEqual(skippedPhases, ['done']);

  // Up-to-date finishes cleanly.
  const upToDate = await updates.checkAndApplyStartupUpdate(undefined, {
    updatesModule: {
      isEnabled: true,
      checkForUpdateAsync: async () => ({ isAvailable: false }),
      fetchUpdateAsync: async () => ({ isNew: false }),
      reloadAsync: async () => {},
    },
  });
  assert.equal(upToDate.outcome, 'up-to-date');

  // Available minor update downloads and triggers reloadAsync automatically.
  const phases = [];
  let reloaded = 0;
  const applied = await updates.checkAndApplyStartupUpdate((p) => phases.push(p), {
    updatesModule: {
      isEnabled: true,
      checkForUpdateAsync: async () => ({ isAvailable: true }),
      fetchUpdateAsync: async () => ({ isNew: true }),
      reloadAsync: async () => {
        reloaded += 1;
      },
    },
    restartDelayMs: 0,
  });
  assert.equal(applied.outcome, 'reloaded');
  assert.equal(reloaded, 1);
  assert.deepEqual(phases, ['checking', 'downloading', 'restarting']);
  assert.equal(updates.startupUpdateMessage('downloading'), 'Mengunduh pembaruan minor...');

  // Slow/offline check times out cleanly without hanging app boot.
  const timedOut = await updates.checkAndApplyStartupUpdate(undefined, {
    updatesModule: {
      isEnabled: true,
      checkForUpdateAsync: () => new Promise(() => {}),
      fetchUpdateAsync: async () => ({ isNew: false }),
      reloadAsync: async () => {},
    },
    checkTimeoutMs: 25,
  });
  assert.equal(timedOut.outcome, 'timeout');

  // Network error fails open cleanly.
  const errored = await updates.checkAndApplyStartupUpdate(undefined, {
    updatesModule: {
      isEnabled: true,
      checkForUpdateAsync: async () => {
        throw new Error('offline');
      },
      fetchUpdateAsync: async () => ({ isNew: false }),
      reloadAsync: async () => {},
    },
  });
  assert.equal(errored.outcome, 'error');
});
