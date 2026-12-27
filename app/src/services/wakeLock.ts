export interface WakeLockSentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
  removeEventListener?(type: 'release', listener: () => void): void;
}

type WakeLockLike = {
  request(type: 'screen'): Promise<WakeLockSentinelLike>;
};

function getWakeLockApi(): WakeLockLike | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const candidate = (navigator as unknown as { wakeLock?: WakeLockLike }).wakeLock;
  if (candidate && typeof candidate.request === 'function') {
    return candidate;
  }
  return undefined;
}

export function isWakeLockSupported(): boolean {
  return getWakeLockApi() !== undefined;
}

export async function requestScreenWakeLock(): Promise<WakeLockSentinelLike | null> {
  const api = getWakeLockApi();
  if (!api) return null;
  try {
    return await api.request('screen');
  } catch {
    return null;
  }
}
