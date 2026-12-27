export type ColorKey =
  | 'indigo'
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'teal'
  | 'orange'
  | 'slate';

export interface EventSettings {
  id: 'singleton';
  eventName: string;
  startAt: string; // ISO 8601
  endAt: string; // ISO 8601
  breakEvenYen: number;
  forecastMaxYen: number; // M
  chartYMaxYen: number;
  peakPosition: number; // t0 (0.2 - 0.8, default 0.5)
  curveSteepness: number; // k (2.0 - 12.0, default 6.0)
  notifyEnabled: boolean;
  notifyIntervalMinutes: number; // default 60
}

/**
 * Stored in a physically separate IndexedDB table so secrets are never mixed
 * with exportable event settings.
 */
export interface ProxySecrets {
  id: 'proxy';
  proxyUrl: string;
  proxyAuthToken: string;
}

export interface Product {
  id: string;
  name: string;
  priceYen: number;
  initialStock: number;
  color: ColorKey;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface BundleItem {
  productId: string;
  quantity: number;
}

export interface Bundle {
  id: string;
  name: string;
  priceYen: number;
  color: ColorKey;
  sortOrder: number;
  items: BundleItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SaleComponent {
  productId: string;
  quantity: number;
}

export interface SaleRecord {
  id: string;
  soldAt: string; // ISO 8601
  kind: 'product' | 'bundle';
  refId: string;
  labelSnapshot: string;
  priceYen: number;
  components: SaleComponent[];
}

export interface NotificationState {
  id: 'state';
  lastNotifiedSlotIndex: number | null;
  lastNotifiedAt: string | null;
  pendingRetry: boolean;
  retryCount: number;
  nextRetryAt: string | null;
  lastError: string | null;
}

export interface ProductInventoryStat {
  product: Product;
  directSold: number;
  bundleSold: number;
  totalSold: number;
  rawRemainingStock: number;
  remainingStock: number;
  isSoldOut: boolean;
}

export interface BundleAvailabilityStat {
  bundle: Bundle;
  maxAvailable: number;
  isSoldOut: boolean;
  soldCount: number;
}

export interface SalesDashboardSummary {
  totalRevenueYen: number;
  totalTransactions: number;
  breakEvenYen: number;
  recoveryRatePercent: number;
  productStats: ProductInventoryStat[];
  productStatsById: Record<string, ProductInventoryStat>;
  bundleStats: BundleAvailabilityStat[];
  bundleStatsById: Record<string, BundleAvailabilityStat>;
}
