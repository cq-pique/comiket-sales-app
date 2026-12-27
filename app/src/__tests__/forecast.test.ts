import { describe, expect, it } from 'vitest';
import {
  buildActualSalesSeries,
  forecastCumulativeYen,
  generateForecastSeries,
} from '../domain/forecast';
import type { SaleRecord } from '../types/models';

describe('endpoint-normalized logistic forecast curve', () => {
  it('returns strictly 0 at t=0 and strictly M at t=1 across parameter ranges', () => {
    const cases = [
      { M: 100_000, t0: 0.5, k: 6.0 },
      { M: 250_000, t0: 0.2, k: 2.0 },
      { M: 50_000, t0: 0.8, k: 12.0 },
      { M: 180_000, t0: 0.35, k: 8.5 },
    ];

    for (const { M, t0, k } of cases) {
      expect(forecastCumulativeYen(0, M, t0, k)).toBe(0);
      expect(forecastCumulativeYen(1, M, t0, k)).toBe(M);
      // Out-of-bounds clamping
      expect(forecastCumulativeYen(-0.2, M, t0, k)).toBe(0);
      expect(forecastCumulativeYen(1.5, M, t0, k)).toBe(M);
    }
  });

  it('is strictly monotonically increasing on [0, 1] for M > 0 and k > 0', () => {
    const M = 150_000;
    const paramSets = [
      { t0: 0.5, k: 6.0 },
      { t0: 0.2, k: 4.0 },
      { t0: 0.8, k: 10.0 },
      { t0: 0.5, k: 2.0 },
      { t0: 0.5, k: 12.0 },
    ];

    for (const { t0, k } of paramSets) {
      let prev = -1;
      for (let i = 0; i <= 100; i++) {
        const t = i / 100;
        const y = forecastCumulativeYen(t, M, t0, k);
        expect(y).toBeGreaterThan(prev);
        prev = y;
      }
    }
  });

  it('produces symmetric S-curve midpoint M/2 when t0=0.5', () => {
    const M = 200_000;
    const mid = forecastCumulativeYen(0.5, M, 0.5, 6.0);
    expect(mid).toBeCloseTo(M / 2, 6);
  });

  it('shifts cumulative progress earlier when t0 < 0.5 and later when t0 > 0.5', () => {
    const M = 100_000;
    const earlyAtHalf = forecastCumulativeYen(0.5, M, 0.3, 6.0);
    const stdAtHalf = forecastCumulativeYen(0.5, M, 0.5, 6.0);
    const lateAtHalf = forecastCumulativeYen(0.5, M, 0.7, 6.0);

    expect(earlyAtHalf).toBeGreaterThan(stdAtHalf);
    expect(stdAtHalf).toBeGreaterThan(lateAtHalf);
  });

  it('generates forecast series spanning exact start and end timestamps', () => {
    const startMs = Date.parse('2026-12-30T10:30:00+09:00');
    const endMs = Date.parse('2026-12-30T16:00:00+09:00');
    const points = generateForecastSeries(startMs, endMs, 120_000, 0.5, 6.0, 20);

    expect(points).toHaveLength(21);
    expect(points[0]).toEqual({ x: startMs, y: 0 });
    expect(points[points.length - 1]).toEqual({ x: endMs, y: 120_000 });
  });

  it('builds actual cumulative sales series starting at 0 and ending at now (capped at endMs)', () => {
    const startMs = Date.parse('2026-12-30T10:00:00+09:00');
    const endMs = Date.parse('2026-12-30T16:00:00+09:00');
    const nowMs = Date.parse('2026-12-30T12:00:00+09:00');

    const sales: SaleRecord[] = [
      {
        id: 's2',
        soldAt: '2026-12-30T11:30:00+09:00',
        kind: 'bundle',
        refId: 'b1',
        labelSnapshot: 'セット',
        priceYen: 1500,
        components: [{ productId: 'p1', quantity: 1 }],
      },
      {
        id: 's1',
        soldAt: '2026-12-30T10:30:00+09:00',
        kind: 'product',
        refId: 'p1',
        labelSnapshot: '新刊',
        priceYen: 500,
        components: [{ productId: 'p1', quantity: 1 }],
      },
    ];

    const series = buildActualSalesSeries(sales, startMs, endMs, nowMs);
    expect(series[0]).toEqual({ x: startMs, y: 0 });
    expect(series[1]).toEqual({ x: Date.parse('2026-12-30T10:30:00+09:00'), y: 500 });
    expect(series[2]).toEqual({ x: Date.parse('2026-12-30T11:30:00+09:00'), y: 2000 });
    expect(series[3]).toEqual({ x: nowMs, y: 2000 });
  });
});
