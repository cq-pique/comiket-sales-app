import type { EventSettings, NotificationState } from '../types/models';

export interface NotificationDecision {
  shouldNotify: boolean;
  /** The latest passed slot index to mark as notified on success (null if none / manual-only retry). */
  targetSlotIndex: number | null;
  /** How many unsent slots are aggregated into this single notification. */
  missedSlotsCount: number;
  reason: 'none' | 'slot_due' | 'retry_due';
}

export const BACKOFF_BASE_MS = 15_000; // 15s
export const BACKOFF_MAX_MS = 10 * 60_000; // 10 min

/**
 * Computes exponential backoff delay for retry attempt (1-indexed).
 */
export function computeBackoffDelayMs(retryCount: number): number {
  const safeCount = Math.max(1, Math.floor(retryCount));
  const delay = BACKOFF_BASE_MS * Math.pow(2, safeCount - 1);
  return Math.min(BACKOFF_MAX_MS, delay);
}

/**
 * Evaluates whether a scheduled notification (or retry) should be sent at `nowMs`.
 *
 * Aggregation rule:
 * - Slots are defined as `startAt + N * interval` for integer N >= 1, up to event endAt.
 * - If multiple slots have passed without being sent (e.g., 3 hours offline),
 *   returns a SINGLE notification targeting the latest passed slot (`targetSlotIndex`),
 *   so past slots are never replayed repeatedly.
 */
export function evaluateNotificationSchedule(params: {
  settings: EventSettings;
  state: NotificationState;
  nowMs: number;
  isOnlineTrigger?: boolean;
}): NotificationDecision {
  const { settings, state, nowMs, isOnlineTrigger = false } = params;

  if (!settings.notifyEnabled) {
    return {
      shouldNotify: false,
      targetSlotIndex: null,
      missedSlotsCount: 0,
      reason: 'none',
    };
  }

  const startMs = new Date(settings.startAt).getTime();
  const endMs = new Date(settings.endAt).getTime();
  const intervalMinutes = Math.max(1, Math.floor(settings.notifyIntervalMinutes));
  const intervalMs = intervalMinutes * 60_000;

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return {
      shouldNotify: false,
      targetSlotIndex: null,
      missedSlotsCount: 0,
      reason: 'none',
    };
  }

  // Cap slot calculation at event end time so notifications don't keep firing forever after the event
  const effectiveNowMs = Math.min(nowMs, endMs);
  const elapsedMs = effectiveNowMs - startMs;
  const latestPassedSlot = elapsedMs >= intervalMs ? Math.floor(elapsedMs / intervalMs) : 0;

  const lastSentSlot = state.lastNotifiedSlotIndex ?? 0;
  const hasUnsentSlots = latestPassedSlot > lastSentSlot;
  const missedSlotsCount = hasUnsentSlots ? latestPassedSlot - lastSentSlot : 0;

  // If currently in retry backoff, respect nextRetryAt unless triggered by `online` recovery event
  if (state.pendingRetry) {
    const nextRetryMs = state.nextRetryAt ? new Date(state.nextRetryAt).getTime() : 0;
    const backoffElapsed = !Number.isFinite(nextRetryMs) || nowMs >= nextRetryMs;

    if (!isOnlineTrigger && !backoffElapsed) {
      return {
        shouldNotify: false,
        targetSlotIndex: hasUnsentSlots ? latestPassedSlot : null,
        missedSlotsCount,
        reason: 'none',
      };
    }

    return {
      shouldNotify: true,
      targetSlotIndex: hasUnsentSlots ? latestPassedSlot : state.lastNotifiedSlotIndex,
      missedSlotsCount,
      reason: 'retry_due',
    };
  }

  if (hasUnsentSlots) {
    return {
      shouldNotify: true,
      targetSlotIndex: latestPassedSlot,
      missedSlotsCount,
      reason: 'slot_due',
    };
  }

  return {
    shouldNotify: false,
    targetSlotIndex: null,
    missedSlotsCount: 0,
    reason: 'none',
  };
}

/**
 * Produces the updated NotificationState after a successful send.
 */
export function markNotificationSucceeded(
  prev: NotificationState,
  targetSlotIndex: number | null,
  nowIso: string,
): NotificationState {
  const nextSlot =
    targetSlotIndex !== null
      ? Math.max(prev.lastNotifiedSlotIndex ?? 0, targetSlotIndex)
      : prev.lastNotifiedSlotIndex;

  return {
    id: 'state',
    lastNotifiedSlotIndex: nextSlot,
    lastNotifiedAt: nowIso,
    pendingRetry: false,
    retryCount: 0,
    nextRetryAt: null,
    lastError: null,
  };
}

/**
 * Produces the updated NotificationState after a failed send.
 */
export function markNotificationFailed(
  prev: NotificationState,
  errorMessage: string,
  nowMs: number,
): NotificationState {
  const nextRetryCount = prev.retryCount + 1;
  const delayMs = computeBackoffDelayMs(nextRetryCount);

  return {
    ...prev,
    id: 'state',
    pendingRetry: true,
    retryCount: nextRetryCount,
    nextRetryAt: new Date(nowMs + delayMs).toISOString(),
    lastError: errorMessage,
  };
}
