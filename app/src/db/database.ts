import Dexie, { type EntityTable } from 'dexie';
import type {
  Bundle,
  EventSettings,
  NotificationState,
  Product,
  ProxySecrets,
  SaleRecord,
} from '../types/models';

export function createDefaultEventSettings(referenceDate: Date = new Date()): EventSettings {
  const start = new Date(referenceDate);
  start.setHours(10, 30, 0, 0);
  const end = new Date(referenceDate);
  end.setHours(16, 0, 0, 0);

  return {
    id: 'singleton',
    eventName: '同人誌即売会',
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    breakEvenYen: 100000,
    forecastMaxYen: 150000,
    chartYMaxYen: 200000,
    peakPosition: 0.5,
    curveSteepness: 6.0,
    notifyEnabled: false,
    notifyIntervalMinutes: 60,
  };
}

export function createDefaultProxySecrets(): ProxySecrets {
  return {
    id: 'proxy',
    proxyUrl: '',
    proxyAuthToken: '',
  };
}

export function createDefaultNotificationState(): NotificationState {
  return {
    id: 'state',
    lastNotifiedSlotIndex: null,
    lastNotifiedAt: null,
    pendingRetry: false,
    retryCount: 0,
    nextRetryAt: null,
    lastError: null,
  };
}

export class ComiketSalesDB extends Dexie {
  settings!: EntityTable<EventSettings, 'id'>;
  secrets!: EntityTable<ProxySecrets, 'id'>;
  products!: EntityTable<Product, 'id'>;
  bundles!: EntityTable<Bundle, 'id'>;
  sales!: EntityTable<SaleRecord, 'id'>;
  notificationState!: EntityTable<NotificationState, 'id'>;

  constructor(name: string = 'ComiketSalesPWA_DB') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      secrets: 'id',
      products: 'id, sortOrder',
      bundles: 'id, sortOrder',
      sales: 'id, soldAt, kind, refId',
      notificationState: 'id',
    });
  }
}

export const db = new ComiketSalesDB();

export async function ensureInitializedDb(): Promise<void> {
  await db.transaction(
    'rw',
    [db.settings, db.secrets, db.notificationState],
    async () => {
      const existingSettings = await db.settings.get('singleton');
      if (!existingSettings) {
        await db.settings.put(createDefaultEventSettings());
      }

      const existingSecrets = await db.secrets.get('proxy');
      if (!existingSecrets) {
        await db.secrets.put(createDefaultProxySecrets());
      }

      const existingNotify = await db.notificationState.get('state');
      if (!existingNotify) {
        await db.notificationState.put(createDefaultNotificationState());
      }
    },
  );
}

/**
 * Imports validated backup data into IndexedDB while preserving existing ProxySecrets.
 */
export async function restoreBackupToDb(data: {
  settings: EventSettings;
  products: Product[];
  bundles: Bundle[];
  sales: SaleRecord[];
}): Promise<void> {
  await db.transaction(
    'rw',
    [db.settings, db.products, db.bundles, db.sales, db.notificationState],
    async () => {
      await db.settings.put(data.settings);
      await db.products.clear();
      await db.bundles.clear();
      await db.sales.clear();

      if (data.products.length > 0) {
        await db.products.bulkPut(data.products);
      }
      if (data.bundles.length > 0) {
        await db.bundles.bulkPut(data.bundles);
      }
      if (data.sales.length > 0) {
        await db.sales.bulkPut(data.sales);
      }

      // Reset notification delivery cursor when importing a dataset so slots are clean
      await db.notificationState.put(createDefaultNotificationState());
    },
  );
}

/**
 * Resets event data (settings, products, bundles, sales, notificationState).
 * Only deletes proxy secrets when `includeSecrets` is explicitly true.
 */
export async function resetEventDataInDb(includeSecrets: boolean): Promise<void> {
  await db.transaction(
    'rw',
    [db.settings, db.secrets, db.products, db.bundles, db.sales, db.notificationState],
    async () => {
      await db.products.clear();
      await db.bundles.clear();
      await db.sales.clear();
      await db.settings.put(createDefaultEventSettings());
      await db.notificationState.put(createDefaultNotificationState());

      if (includeSecrets) {
        await db.secrets.put(createDefaultProxySecrets());
      }
    },
  );
}
