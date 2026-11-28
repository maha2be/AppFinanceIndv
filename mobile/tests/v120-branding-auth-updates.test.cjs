/**
 * Regression tests for APundi v1.2.0 branding, login/register password visibility
 * toggle, and background OTA update + top notification popup ("Terapkan" / "Nanti").
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createHarness, loadTsModule, mobileRoot } = require('./support/screen-harness.cjs');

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

test('background OTA updater checks silently, shows top popup when available, and supports Terapkan / Nanti', async () => {
  const updates = loadUpdatesService();

  // Disabled (Expo Go / dev) stays invisible.
  updates.resetAppUpdateStateForTests();
  const skipped = await updates.checkAndDownloadBackgroundUpdate({
    updatesModule: {
      isEnabled: false,
      checkForUpdateAsync: async () => ({ isAvailable: true }),
      fetchUpdateAsync: async () => ({ isNew: true }),
      reloadAsync: async () => {},
    },
  });
  assert.equal(skipped.outcome, 'skipped');
  assert.equal(updates.getAppUpdateState().visible, false);

  // Up-to-date stays invisible.
  updates.resetAppUpdateStateForTests();
  const upToDate = await updates.checkAndDownloadBackgroundUpdate({
    updatesModule: {
      isEnabled: true,
      checkForUpdateAsync: async () => ({ isAvailable: false }),
      fetchUpdateAsync: async () => ({ isNew: false }),
      reloadAsync: async () => {},
    },
  });
  assert.equal(upToDate.outcome, 'up-to-date');
  assert.equal(updates.getAppUpdateState().visible, false);

  // Slow/offline check times out silently.
  updates.resetAppUpdateStateForTests();
  const timedOut = await updates.checkAndDownloadBackgroundUpdate({
    updatesModule: {
      isEnabled: true,
      checkForUpdateAsync: () => new Promise(() => {}),
      fetchUpdateAsync: async () => ({ isNew: false }),
      reloadAsync: async () => {},
    },
    checkTimeoutMs: 25,
  });
  assert.equal(timedOut.outcome, 'timeout');
  assert.equal(updates.getAppUpdateState().visible, false);

  // Network error fails open silently.
  updates.resetAppUpdateStateForTests();
  const errored = await updates.checkAndDownloadBackgroundUpdate({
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
  assert.equal(updates.getAppUpdateState().visible, false);

  // Available minor update transitions checking (hidden) -> downloading (visible) -> ready (visible) -> Terapkan reloads.
  updates.resetAppUpdateStateForTests();
  const observed = [];
  const unsub = updates.subscribeAppUpdate(() => observed.push(updates.getAppUpdateState()));
  let reloaded = 0;
  const ready = await updates.checkAndDownloadBackgroundUpdate({
    updatesModule: {
      isEnabled: true,
      checkForUpdateAsync: async () => ({ isAvailable: true }),
      fetchUpdateAsync: async () => ({ isNew: true }),
      reloadAsync: async () => {
        reloaded += 1;
      },
    },
  });
  assert.equal(ready.outcome, 'ready');
  assert.deepEqual(JSON.parse(JSON.stringify(observed)), [
    { phase: 'checking', visible: false },
    { phase: 'downloading', visible: true },
    { phase: 'ready', visible: true },
  ]);
  assert.equal(reloaded, 0);

  // User presses "Nanti" -> popup hides.
  updates.dismissUpdateNotification();
  assert.deepEqual(JSON.parse(JSON.stringify(updates.getAppUpdateState())), {
    phase: 'dismissed',
    visible: false,
  });

  // User triggers "Terapkan" on a ready update -> calls reloadAsync.
  updates.resetAppUpdateStateForTests();
  await updates.checkAndDownloadBackgroundUpdate({
    updatesModule: {
      isEnabled: true,
      checkForUpdateAsync: async () => ({ isAvailable: true }),
      fetchUpdateAsync: async () => ({ isNew: true }),
      reloadAsync: async () => {
        reloaded += 1;
      },
    },
  });
  const applied = await updates.applyDownloadedUpdate({ restartDelayMs: 0 });
  assert.equal(applied, true);
  assert.equal(reloaded, 1);
  assert.equal(updates.getAppUpdateState().phase, 'restarting');
  unsub();
});

test('UpdateNotificationPopup renders downloading progress and Terapkan / Nanti actions when ready', async () => {
  const updates = loadUpdatesService();
  updates.resetAppUpdateStateForTests();

  let reloaded = 0;
  const mockUpdates = {
    isEnabled: true,
    checkForUpdateAsync: async () => ({ isAvailable: true }),
    fetchUpdateAsync: async () => ({ isNew: true }),
    reloadAsync: async () => {
      reloaded += 1;
    },
  };

  const harness = createHarness({
    componentPath: 'components/updates/UpdateNotificationPopup.tsx',
    exportName: 'UpdateNotificationPopup',
    modules: {
      'react-native-safe-area-context': {
        useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 0, left: 0 }),
      },
      '../../services/appUpdates': updates,
    },
  });

  await harness.mount();
  assert.deepEqual(harness.texts(), []);

  await updates.checkAndDownloadBackgroundUpdate({ updatesModule: mockUpdates });
  await harness.flush();
  assert.ok(harness.texts().includes('Pembaruan siap dipasang'));
  assert.ok(harness.byLabel('Terapkan'));
  assert.ok(harness.byLabel('Nanti'));

  await harness.press('Nanti');
  assert.deepEqual(harness.texts(), []);

  updates.resetAppUpdateStateForTests();
  await updates.checkAndDownloadBackgroundUpdate({ updatesModule: mockUpdates });
  await harness.flush();
  await harness.press('Terapkan');
  assert.equal(reloaded, 1);

  // Lock screen / gated state hides the popup.
  harness.update({ blocked: true });
  assert.deepEqual(harness.texts(), []);
});
