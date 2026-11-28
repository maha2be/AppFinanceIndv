/**
 * Background OTA update checker and notification state.
 *
 * Runs silently after the app renders (never blocks boot). Only opens the top
 * notification popup when a minor update is actually available, downloads it in
 * the background, and lets the user choose "Terapkan" or "Nanti".
 */
import { Platform } from 'react-native';

export type AppUpdatePhase =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'restarting'
  | 'dismissed'
  | 'done';

export interface AppUpdateState {
  phase: AppUpdatePhase;
  visible: boolean;
}

export interface BackgroundUpdateResult {
  outcome: 'ready' | 'up-to-date' | 'skipped' | 'timeout' | 'error' | 'busy';
}

export interface UpdatesLike {
  isEnabled?: boolean;
  checkForUpdateAsync: () => Promise<{ isAvailable: boolean }>;
  fetchUpdateAsync: () => Promise<{ isNew: boolean }>;
  reloadAsync: () => Promise<void>;
}

const DEFAULT_CHECK_TIMEOUT_MS = 5000;
const DEFAULT_FETCH_TIMEOUT_MS = 30000;
const RESTART_PAINT_DELAY_MS = 80;
const TIMEOUT_SENTINEL = Symbol('timeout');

let currentState: AppUpdateState = { phase: 'idle', visible: false };
let activeUpdatesModule: UpdatesLike | null = null;
let inFlightCheck: Promise<BackgroundUpdateResult> | null = null;
const listeners = new Set<() => void>();

function setPhase(phase: AppUpdatePhase): void {
  const visible =
    phase === 'downloading' || phase === 'ready' || phase === 'restarting';
  if (currentState.phase === phase && currentState.visible === visible) {
    return;
  }
  currentState = { phase, visible };
  for (const listener of listeners) {
    listener();
  }
}

export function getAppUpdateState(): AppUpdateState {
  return currentState;
}

export function subscribeAppUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetAppUpdateStateForTests(): void {
  activeUpdatesModule = null;
  inFlightCheck = null;
  currentState = { phase: 'idle', visible: false };
  for (const listener of listeners) {
    listener();
  }
}

function getDefaultUpdatesModule(): UpdatesLike | null {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-updates') as UpdatesLike;
  } catch {
    return null;
  }
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number
): Promise<T | typeof TIMEOUT_SENTINEL> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<typeof TIMEOUT_SENTINEL>((resolve) => {
        timer = setTimeout(() => resolve(TIMEOUT_SENTINEL), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function checkAndDownloadBackgroundUpdate(options?: {
  updatesModule?: UpdatesLike | null;
  checkTimeoutMs?: number;
  fetchTimeoutMs?: number;
}): Promise<BackgroundUpdateResult> {
  if (inFlightCheck) {
    return inFlightCheck;
  }
  if (
    currentState.phase === 'ready' ||
    currentState.phase === 'restarting' ||
    currentState.phase === 'dismissed'
  ) {
    return Promise.resolve({ outcome: 'busy' });
  }

  const run = (async (): Promise<BackgroundUpdateResult> => {
    const updates =
      options && 'updatesModule' in options
        ? options.updatesModule ?? null
        : getDefaultUpdatesModule();

    if (!updates || updates.isEnabled !== true) {
      setPhase('done');
      return { outcome: 'skipped' };
    }

    activeUpdatesModule = updates;
    const checkTimeoutMs = options?.checkTimeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
    const fetchTimeoutMs = options?.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;

    try {
      setPhase('checking');
      const check = await withTimeout(updates.checkForUpdateAsync(), checkTimeoutMs);
      if (check === TIMEOUT_SENTINEL) {
        setPhase('done');
        return { outcome: 'timeout' };
      }
      if (!check?.isAvailable) {
        setPhase('done');
        return { outcome: 'up-to-date' };
      }

      setPhase('downloading');
      const fetched = await withTimeout(updates.fetchUpdateAsync(), fetchTimeoutMs);
      if (fetched === TIMEOUT_SENTINEL) {
        setPhase('done');
        return { outcome: 'timeout' };
      }
      if (!fetched?.isNew) {
        setPhase('done');
        return { outcome: 'up-to-date' };
      }

      setPhase('ready');
      return { outcome: 'ready' };
    } catch {
      setPhase('done');
      return { outcome: 'error' };
    } finally {
      inFlightCheck = null;
    }
  })();

  inFlightCheck = run;
  return run;
}

export async function applyDownloadedUpdate(options?: {
  updatesModule?: UpdatesLike | null;
  restartDelayMs?: number;
}): Promise<boolean> {
  const updates =
    options && 'updatesModule' in options
      ? options.updatesModule ?? null
      : activeUpdatesModule ?? getDefaultUpdatesModule();

  if (!updates || updates.isEnabled !== true) {
    setPhase('done');
    return false;
  }

  const restartDelayMs = options?.restartDelayMs ?? RESTART_PAINT_DELAY_MS;
  setPhase('restarting');
  try {
    if (restartDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, restartDelayMs));
    }
    await updates.reloadAsync();
    return true;
  } catch {
    setPhase('ready');
    return false;
  }
}

export function dismissUpdateNotification(): void {
  if (currentState.phase === 'restarting') return;
  setPhase('dismissed');
}

export function updateNotificationCopy(phase: AppUpdatePhase): {
  title: string;
  subtitle: string;
} | null {
  if (phase === 'downloading') {
    return {
      title: 'Pembaruan minor tersedia',
      subtitle: 'Sedang mengunduh pembaruan di latar belakang...',
    };
  }
  if (phase === 'ready') {
    return {
      title: 'Pembaruan siap dipasang',
      subtitle: 'Unduhan selesai. Terapkan sekarang atau nanti.',
    };
  }
  if (phase === 'restarting') {
    return {
      title: 'Memasang pembaruan...',
      subtitle: 'Aplikasi akan dimuat ulang ke versi terbaru.',
    };
  }
  return null;
}
