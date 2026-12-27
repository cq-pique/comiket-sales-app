import { describe, expect, it } from 'vitest';
import { computeSalesDashboardSummary } from '../domain/inventory';
import type { Bundle, EventSettings, Product, SaleRecord } from '../types/models';

const baseSettings: EventSettings = {
  id: 'singleton',
  eventName: 'C109',
  startAt: '2026-12-30T01:30:00.000Z',
  endAt: '2026-12-30T07:00:00.000Z',
  breakEvenYen: 10_000,
  forecastMaxYen: 20_000,
  chartYMaxYen: 25_000,
  peakPosition: 0.5,
  curveSteepness: 6.0,
  notifyEnabled: false,
  notifyIntervalMinutes: 60,
};

const products: Product[] = [
  {
    id: 'p-new',
    name: '新刊',
    priceYen: 1000,
    initialStock: 5,
    color: 'indigo',
    sortOrder: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'p-old',
    name: '既刊',
    priceYen: 500,
    initialStock: 3,
    color: 'sky',
    sortOrder: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const bundles: Bundle[] = [
  {
    id: 'b-set',
    name: '新刊＋既刊セット',
    priceYen: 1300,
    color: 'amber',
    sortOrder: 0,
    items: [
      { productId: 'p-new', quantity: 1 },
      { productId: 'p-old', quantity: 1 },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'b-double-old',
    name: '既刊2冊パック',
    priceYen: 900,
    color: 'emerald',
    sortOrder: 1,
    items: [{ productId: 'p-old', quantity: 2 }],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

describe('inventory & cumulative sales consistency', () => {
  it('aggregates direct product sales and bundle component sales accurately', () => {
    const sales: SaleRecord[] = [
      {
        id: 's1',
        soldAt: '2026-12-30T02:00:00.000Z',
        kind: 'product',
        refId: 'p-new',
        labelSnapshot: '新刊',
        priceYen: 1000,
        components: [{ productId: 'p-new', quantity: 1 }],
      },
      {
        id: 's2',
        soldAt: '2026-12-30T02:05:00.000Z',
        kind: 'bundle',
        refId: 'b-set',
        labelSnapshot: '新刊＋既刊セット',
        priceYen: 1300,
        components: [
          { productId: 'p-new', quantity: 1 },
          { productId: 'p-old', quantity: 1 },
        ],
      },
      {
        id: 's3',
        soldAt: '2026-12-30T02:10:00.000Z',
        kind: 'bundle',
        refId: 'b-set',
        labelSnapshot: '新刊＋既刊セット',
        priceYen: 1300,
        components: [
          { productId: 'p-new', quantity: 1 },
          { productId: 'p-old', quantity: 1 },
        ],
      },
    ];

    const summary = computeSalesDashboardSummary(baseSettings, products, bundles, sales);

    // Revenue & recovery rate
    expect(summary.totalRevenueYen).toBe(3600);
    expect(summary.totalTransactions).toBe(3);
    expect(summary.recoveryRatePercent).toBeCloseTo(36.0, 5);

    // 新刊: initial 5, direct 1 + bundle 2 = 3 sold, remaining 2
    const newStat = summary.productStatsById['p-new'];
    expect(newStat.directSold).toBe(1);
    expect(newStat.bundleSold).toBe(2);
    expect(newStat.totalSold).toBe(3);
    expect(newStat.remainingStock).toBe(2);
    expect(newStat.isSoldOut).toBe(false);

    // 既刊: initial 3, direct 0 + bundle 2 = 2 sold, remaining 1
    const oldStat = summary.productStatsById['p-old'];
    expect(oldStat.directSold).toBe(0);
    expect(oldStat.bundleSold).toBe(2);
    expect(oldStat.totalSold).toBe(2);
    expect(oldStat.remainingStock).toBe(1);
    expect(oldStat.isSoldOut).toBe(false);

    // Bundle availability:
    // b-set needs 1 新刊 (rem 2) + 1 既刊 (rem 1) => maxAvailable = 1
    expect(summary.bundleStatsById['b-set'].maxAvailable).toBe(1);
    expect(summary.bundleStatsById['b-set'].isSoldOut).toBe(false);

    // b-double-old needs 2 既刊 (rem 1) => sold out!
    expect(summary.bundleStatsById['b-double-old'].maxAvailable).toBe(0);
    expect(summary.bundleStatsById['b-double-old'].isSoldOut).toBe(true);
  });

  it('marks bundle sold out when any component reaches 0, and restores consistently on Undo / individual deletion', () => {
    const initialSales: SaleRecord[] = [
      {
        id: 's1',
        soldAt: '2026-12-30T02:00:00.000Z',
        kind: 'bundle',
        refId: 'b-set',
        labelSnapshot: '新刊＋既刊セット',
        priceYen: 1300,
        components: [
          { productId: 'p-new', quantity: 1 },
          { productId: 'p-old', quantity: 1 },
        ],
      },
      {
        id: 's2',
        soldAt: '2026-12-30T02:01:00.000Z',
        kind: 'product',
        refId: 'p-old',
        labelSnapshot: '既刊',
        priceYen: 500,
        components: [{ productId: 'p-old', quantity: 1 }],
      },
      {
        id: 's3',
        soldAt: '2026-12-30T02:02:00.000Z',
        kind: 'product',
        refId: 'p-old',
        labelSnapshot: '既刊',
        priceYen: 500,
        components: [{ productId: 'p-old', quantity: 1 }],
      },
    ];

    // All 3 copies of 既刊 are sold -> 既刊 and both bundles are sold out
    const soldOutSummary = computeSalesDashboardSummary(
      baseSettings,
      products,
      bundles,
      initialSales,
    );
    expect(soldOutSummary.productStatsById['p-old'].remainingStock).toBe(0);
    expect(soldOutSummary.productStatsById['p-old'].isSoldOut).toBe(true);
    expect(soldOutSummary.bundleStatsById['b-set'].isSoldOut).toBe(true);
    expect(soldOutSummary.bundleStatsById['b-double-old'].isSoldOut).toBe(true);

    // Undo latest sale (s3)
    const afterUndo = initialSales.filter((s) => s.id !== 's3');
    const undoSummary = computeSalesDashboardSummary(baseSettings, products, bundles, afterUndo);
    expect(undoSummary.totalRevenueYen).toBe(1800);
    expect(undoSummary.productStatsById['p-old'].remainingStock).toBe(1);
    expect(undoSummary.productStatsById['p-old'].totalSold).toBe(2);
    expect(undoSummary.bundleStatsById['b-set'].isSoldOut).toBe(false);
    expect(undoSummary.bundleStatsById['b-set'].maxAvailable).toBe(1);
    expect(undoSummary.bundleStatsById['b-double-old'].isSoldOut).toBe(true);

    // Individual history deletion of bundle sale (s1)
    const afterDeleteBundle = afterUndo.filter((s) => s.id !== 's1');
    const deleteSummary = computeSalesDashboardSummary(
      baseSettings,
      products,
      bundles,
      afterDeleteBundle,
    );
    expect(deleteSummary.totalRevenueYen).toBe(500);
    expect(deleteSummary.productStatsById['p-new'].remainingStock).toBe(5);
    expect(deleteSummary.productStatsById['p-new'].totalSold).toBe(0);
    expect(deleteSummary.productStatsById['p-old'].remainingStock).toBe(2);
    expect(deleteSummary.productStatsById['p-old'].totalSold).toBe(1);
    expect(deleteSummary.bundleStatsById['b-double-old'].isSoldOut).toBe(false);
    expect(deleteSummary.bundleStatsById['b-double-old'].maxAvailable).toBe(1);
  });
});
