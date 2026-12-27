import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isWakeLockSupported,
  requestScreenWakeLock,
  type WakeLockSentinelLike,
} from '../services/wakeLock';

export interface WakeLockController {
  supported: boolean;
  enabled: boolean;
  active: boolean;
  toggle: () => Promise<void>;
}

export function useWakeLock(): WakeLockController {
  const [supported] = useState<boolean>(() => isWakeLockSupported());
  const [enabled, setEnabled] = useState<boolean>(false);
  const [active, setActive] = useState<boolean>(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const enabledRef = useRef<boolean>(false);

  const releaseLock = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    setActive(false);
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release errors on backgrounded tabs
      }
    }
  }, []);

  const acquireLock = useCallback(async () => {
    if (!supported) return;
    if (sentinelRef.current && !sentinelRef.current.released) {
      setActive(true);
      return;
    }

    const sentinel = await requestScreenWakeLock();
    if (sentinel) {
      sentinelRef.current = sentinel;
      setActive(true);
      const handleRelease = () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
        }
        setActive(false);
      };
      sentinel.addEventListener?.('release', handleRelease);
    } else {
      setActive(false);
    }
  }, [supported]);

  const toggle = useCallback(async () => {
    if (!supported) return;
    const nextEnabled = !enabledRef.current;
    enabledRef.current = nextEnabled;
    setEnabled(nextEnabled);

    if (nextEnabled) {
      // Called directly inside click handler to satisfy iPadOS Safari user-gesture requirement
      await acquireLock();
    } else {
      await releaseLock();
    }
  }, [supported, acquireLock, releaseLock]);

  useEffect(() => {
    if (!supported) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && enabledRef.current) {
        void acquireLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void releaseLock();
    };
  }, [supported, acquireLock, releaseLock]);

  return {
    supported,
    enabled,
    active,
    toggle,
  };
}
