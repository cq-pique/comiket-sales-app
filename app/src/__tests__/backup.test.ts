import { describe, expect, it } from 'vitest';
import {
  BACKUP_SCHEMA_VERSION,
  parseAndValidateBackupJson,
  serializeBackupJson,
} from '../domain/backup';
import type { Bundle, EventSettings, Product, SaleRecord } from '../types/models';

const sampleSettings: EventSettings = {
  id: 'singleton',
  eventName: 'コミックマーケット109',
  startAt: '2026-12-30T01:30:00.000Z',
  endAt: '2026-12-30T07:00:00.000Z',
  breakEvenYen: 100_000,
  forecastMaxYen: 150_000,
  chartYMaxYen: 200_000,
  peakPosition: 0.5,
  curveSteepness: 6.0,
  notifyEnabled: true,
  notifyIntervalMinutes: 60,
};

const sampleProducts: Product[] = [
  {
    id: 'prod-1',
    name: '新刊A',
    priceYen: 500,
    initialStock: 100,
    color: 'indigo',
    sortOrder: 0,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  },
];

const sampleBundles: Bundle[] = [
  {
    id: 'bundle-1',
    name: '全部セット',
    priceYen: 900,
    color: 'amber',
    sortOrder: 0,
    items: [{ productId: 'prod-1', quantity: 2 }],
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  },
];

const sampleSales: SaleRecord[] = [
  {
    id: 'sale-1',
    soldAt: '2026-12-30T02:00:00.000Z',
    kind: 'bundle',
    refId: 'bundle-1',
    labelSnapshot: '全部セット',
    priceYen: 900,
    components: [{ productId: 'prod-1', quantity: 2 }],
  },
];

describe('backup JSON export / import security & validation', () => {
  it('excludes proxyUrl, proxyAuthToken, and webhook URLs from exported JSON even if attached to input objects', () => {
    // Simulate accidental secret properties attached on settings object
    const taintedSettings = {
      ...sampleSettings,
      proxyUrl: 'https://secret-proxy.workers.dev',
      proxyAuthToken: 'SUPER_SECRET_TOKEN_12345',
      webhookUrl: 'https://discord.com/api/webhooks/999/secret',
    } as EventSettings;

    const json = serializeBackupJson({
      settings: taintedSettings,
      products: sampleProducts,
      bundles: sampleBundles,
      sales: sampleSales,
      exportedAt: '2026-12-30T08:00:00.000Z',
    });

    expect(json).not.toContain('proxyUrl');
    expect(json).not.toContain('proxyAuthToken');
    expect(json).not.toContain('webhookUrl');
    expect(json).not.toContain('secret-proxy.workers.dev');
    expect(json).not.toContain('SUPER_SECRET_TOKEN_12345');
    expect(json).not.toContain('discord.com/api/webhooks');

    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(parsed.secrets).toBeUndefined();
  });

  it('round-trips valid exported JSON cleanly through parseAndValidateBackupJson', () => {
    const json = serializeBackupJson({
      settings: sampleSettings,
      products: sampleProducts,
      bundles: sampleBundles,
      sales: sampleSales,
      exportedAt: '2026-12-30T08:00:00.000Z',
    });

    const result = parseAndValidateBackupJson(json);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.settings).toEqual(sampleSettings);
    expect(result.data.products).toEqual(sampleProducts);
    expect(result.data.bundles).toEqual(sampleBundles);
    expect(result.data.sales).toEqual(sampleSales);
  });

  it('rejects malformed JSON and invalid schemas safely', () => {
    expect(parseAndValidateBackupJson('{ invalid json').ok).toBe(false);
    expect(parseAndValidateBackupJson('[]').ok).toBe(false);
    expect(parseAndValidateBackupJson(JSON.stringify({ schemaVersion: 999 })).ok).toBe(false);

    // Invalid peakPosition out of [0.2, 0.8]
    const badCurve = serializeBackupJson({
      settings: { ...sampleSettings, peakPosition: 0.95 },
      products: sampleProducts,
      bundles: sampleBundles,
      sales: sampleSales,
    });
    expect(parseAndValidateBackupJson(badCurve).ok).toBe(false);

    // Invalid endAt <= startAt
    const badRange = serializeBackupJson({
      settings: { ...sampleSettings, endAt: sampleSettings.startAt },
      products: sampleProducts,
      bundles: sampleBundles,
      sales: sampleSales,
    });
    expect(parseAndValidateBackupJson(badRange).ok).toBe(false);
  });
});
