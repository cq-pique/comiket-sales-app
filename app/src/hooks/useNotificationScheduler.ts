import { useEffect, useState } from 'react';
import { checkAndSendScheduledNotification } from '../services/discordNotifier';

export function useNotificationScheduler(notifyEnabled: boolean): { isOnline: boolean } {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (notifyEnabled) {
        void checkAndSendScheduledNotification({ isOnlineTrigger: true });
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && notifyEnabled) {
        void checkAndSendScheduledNotification({ isOnlineTrigger: false });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    // Run an immediate time-based check when mounted / enabled
    if (notifyEnabled) {
      void checkAndSendScheduledNotification({ isOnlineTrigger: false });
    }

    // Periodic time-based check while active in foreground (never relies on interval counting)
    const intervalId = window.setInterval(() => {
      if (notifyEnabled && document.visibilityState === 'visible') {
        void checkAndSendScheduledNotification({ isOnlineTrigger: false });
      }
    }, 15_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [notifyEnabled]);

  return { isOnline };
}
