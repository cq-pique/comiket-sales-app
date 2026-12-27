import { describe, expect, it } from 'vitest';
import {
  BACKOFF_BASE_MS,
  computeBackoffDelayMs,
  evaluateNotificationSchedule,
  markNotificationFailed,
  markNotificationSucceeded,
} from '../domain/notification';
import type { EventSettings, NotificationState } from '../types/models';

const settings: EventSettings = {
  id: 'singleton',
  eventName: 'テスト即売会',
  startAt: '2026-12-30T10:00:00+09:00',
  endAt: '2026-12-30T16:00:00+09:00',
  breakEvenYen: 100_000,
  forecastMaxYen: 150_000,
  chartYMaxYen: 200_000,
  peakPosition: 0.5,
  curveSteepness: 6.0,
  notifyEnabled: true,
  notifyIntervalMinutes: 60,
};

const initialState: NotificationState = {
  id: 'state',
  lastNotifiedSlotIndex: null,
  lastNotifiedAt: null,
  pendingRetry: false,
  retryCount: 0,
  nextRetryAt: null,
  lastError: null,
};

describe('time-based notification slot scheduling & aggregation', () => {
  it('does not notify before the first interval slot passes', () => {
    const decision = evaluateNotificationSchedule({
      settings,
      state: initialState,
      nowMs: Date.parse('2026-12-30T10:59:59+09:00'),
    });

    expect(decision.shouldNotify).toBe(false);
    expect(decision.targetSlotIndex).toBeNull();
  });

  it('aggregates multiple missed slots (e.g. 3 hours offline) into a SINGLE notification for the latest slot', () => {
    // 13:15 -> slots 1 (11:00), 2 (12:00), 3 (13:00) have all passed without being sent
    const nowMs = Date.parse('2026-12-30T13:15:00+09:00');
    const decision = evaluateNotificationSchedule({
      settings,
      state: initialState,
      nowMs,
    });

    expect(decision.shouldNotify).toBe(true);
    expect(decision.targetSlotIndex).toBe(3);
    expect(decision.missedSlotsCount).toBe(3);
    expect(decision.reason).toBe('slot_due');

    // Once that single notification succeeds, all slots up to 3 are marked notified
    const updated = markNotificationSucceeded(
      initialState,
      decision.targetSlotIndex,
      new Date(nowMs).toISOString(),
    );
    expect(updated.lastNotifiedSlotIndex).toBe(3);
    expect(updated.pendingRetry).toBe(false);

    // Re-evaluating right away must NOT send past slots again
    const secondCheck = evaluateNotificationSchedule({
      settings,
      state: updated,
      nowMs: Date.parse('2026-12-30T13:20:00+09:00'),
    });
    expect(secondCheck.shouldNotify).toBe(false);

    // Next notification triggers only after slot 4 (14:00) passes
    const slot4Check = evaluateNotificationSchedule({
      settings,
      state: updated,
      nowMs: Date.parse('2026-12-30T14:00:01+09:00'),
    });
    expect(slot4Check.shouldNotify).toBe(true);
    expect(slot4Check.targetSlotIndex).toBe(4);
    expect(slot4Check.missedSlotsCount).toBe(1);
  });

  it('applies exponential backoff on failure and retries immediately when online event fires', () => {
    const failAt = Date.parse('2026-12-30T11:01:00+09:00');
    const failed1 = markNotificationFailed(initialState, 'Network error', failAt);

    expect(failed1.pendingRetry).toBe(true);
    expect(failed1.retryCount).toBe(1);
    expect(computeBackoffDelayMs(1)).toBe(BACKOFF_BASE_MS);
    expect(computeBackoffDelayMs(2)).toBe(BACKOFF_BASE_MS * 2);

    // Before backoff window expires, normal tick waits
    const waitingCheck = evaluateNotificationSchedule({
      settings,
      state: failed1,
      nowMs: failAt + 5_000,
      isOnlineTrigger: false,
    });
    expect(waitingCheck.shouldNotify).toBe(false);

    // Online recovery event bypasses backoff immediately
    const onlineCheck = evaluateNotificationSchedule({
      settings,
      state: failed1,
      nowMs: failAt + 5_000,
      isOnlineTrigger: true,
    });
    expect(onlineCheck.shouldNotify).toBe(true);
    expect(onlineCheck.reason).toBe('retry_due');
    expect(onlineCheck.targetSlotIndex).toBe(1);

    // After backoff expires, normal check triggers retry too (aggregating if hours passed!)
    const laterOnline = evaluateNotificationSchedule({
      settings,
      state: failed1,
      nowMs: Date.parse('2026-12-30T14:05:00+09:00'),
      isOnlineTrigger: false,
    });
    expect(laterOnline.shouldNotify).toBe(true);
    expect(laterOnline.targetSlotIndex).toBe(4);
    expect(laterOnline.missedSlotsCount).toBe(4);
  });

  it('caps scheduled slots at event end time so post-event notifications stop after the final slot', () => {
    const afterEventMs = Date.parse('2026-12-31T10:00:00+09:00');
    const decision = evaluateNotificationSchedule({
      settings,
      state: initialState,
      nowMs: afterEventMs,
    });
    // 10:00 to 16:00 with 60m interval -> max slot index is 6
    expect(decision.shouldNotify).toBe(true);
    expect(decision.targetSlotIndex).toBe(6);

    const doneState = markNotificationSucceeded(
      initialState,
      decision.targetSlotIndex,
      new Date(afterEventMs).toISOString(),
    );
    const nextDayCheck = evaluateNotificationSchedule({
      settings,
      state: doneState,
      nowMs: Date.parse('2027-01-01T10:00:00+09:00'),
    });
    expect(nextDayCheck.shouldNotify).toBe(false);
  });
});
