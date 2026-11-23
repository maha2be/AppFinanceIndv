/**
 * Startup OTA update check and automatic restart on the boot screen.
 *
 * Runs only in standalone/preview builds where `expo-updates` is enabled.
 * Always fails open with bounded timeouts so offline launches never hang.
 */
import { Platform } from 'react-native';

export type StartupUpdatePhase =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'restarting'
  | 'done';

export interface StartupUpdateResult {
  outcome: 'reloaded' | 'up-to-date' | 'skipped' | 'timeout' | 'error';
}

export interface UpdatesLike {
  isEnabled?: boolean;
  checkForUpdateAsync: () => Promise<{ isAvailable: boolean }>;
  fetchUpdateAsync: () => Promise<{ isNew: boolean }>;
  reloadAsync: () => Promise<void>;
}

const DEFAULT_CHECK_TIMEOUT_MS = 3500;
const DEFAULT_FETCH_TIMEOUT_MS = 15000;
const RESTART_PAINT_DELAY_MS = 80;

const TIMEOUT_SENTINEL = Symbol('timeout');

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

export async function checkAndApplyStartupUpdate(
  onPhase?: (phase: StartupUpdatePhase) => void,
  options?: {
    updatesModule?: UpdatesLike | null;
    checkTimeoutMs?: number;
    fetchTimeoutMs?: number;
    restartDelayMs?: number;
  }
): Promise<StartupUpdateResult> {
  const updates =
    options && 'updatesModule' in options
      ? options.updatesModule
      : getDefaultUpdatesModule();

  if (!updates || updates.isEnabled !== true) {
    onPhase?.('done');
    return { outcome: 'skipped' };
  }

  const checkTimeoutMs = options?.checkTimeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
  const fetchTimeoutMs = options?.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const restartDelayMs = options?.restartDelayMs ?? RESTART_PAINT_DELAY_MS;

  try {
    onPhase?.('checking');
    const check = await withTimeout(updates.checkForUpdateAsync(), checkTimeoutMs);
    if (check === TIMEOUT_SENTINEL) {
      onPhase?.('done');
      return { outcome: 'timeout' };
    }
    if (!check?.isAvailable) {
      onPhase?.('done');
      return { outcome: 'up-to-date' };
    }

    onPhase?.('downloading');
    const fetched = await withTimeout(updates.fetchUpdateAsync(), fetchTimeoutMs);
    if (fetched === TIMEOUT_SENTINEL) {
      onPhase?.('done');
      return { outcome: 'timeout' };
    }
    if (!fetched?.isNew) {
      onPhase?.('done');
      return { outcome: 'up-to-date' };
    }

    onPhase?.('restarting');
    if (restartDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, restartDelayMs));
    }
    await updates.reloadAsync();
    return { outcome: 'reloaded' };
  } catch {
    onPhase?.('done');
    return { outcome: 'error' };
  }
}

export function startupUpdateMessage(phase: StartupUpdatePhase): string | null {
  if (phase === 'checking') return 'Memeriksa pembaruan...';
  if (phase === 'downloading') return 'Mengunduh pembaruan minor...';
  if (phase === 'restarting') return 'Memasang pembaruan & memulai ulang...';
  return null;
}
