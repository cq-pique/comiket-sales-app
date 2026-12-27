import type {
  Bundle,
  ColorKey,
  EventSettings,
  Product,
  SaleRecord,
} from '../types/models';

export const BACKUP_SCHEMA_VERSION = 1;

export interface ExportableSettings {
  eventName: string;
  startAt: string;
  endAt: string;
  breakEvenYen: number;
  forecastMaxYen: number;
  chartYMaxYen: number;
  peakPosition: number;
  curveSteepness: number;
  notifyEnabled: boolean;
  notifyIntervalMinutes: number;
}

export interface BackupPayloadV1 {
  schemaVersion: 1;
  exportedAt: string;
  settings: ExportableSettings;
  products: Product[];
  bundles: Bundle[];
  sales: SaleRecord[];
}

export type BackupParseResult =
  | {
      ok: true;
      data: {
        settings: EventSettings;
        products: Product[];
        bundles: Bundle[];
        sales: SaleRecord[];
      };
    }
  | {
      ok: false;
      error: string;
    };

const VALID_COLORS: ReadonlySet<ColorKey> = new Set<ColorKey>([
  'indigo',
  'sky',
  'emerald',
  'amber',
  'rose',
  'violet',
  'teal',
  'orange',
  'slate',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value));
}

function normalizeColor(value: unknown): ColorKey {
  if (typeof value === 'string' && VALID_COLORS.has(value as ColorKey)) {
    return value as ColorKey;
  }
  return 'indigo';
}

/**
 * Strictly whitelists exportable fields so proxyUrl, proxyAuthToken,
 * webhook URLs, or any secret fields can NEVER be included in JSON exports.
 */
export function buildBackupPayload(input: {
  settings: EventSettings;
  products: Product[];
  bundles: Bundle[];
  sales: SaleRecord[];
  exportedAt?: string;
}): BackupPayloadV1 {
  const { settings, products, bundles, sales } = input;

  const cleanSettings: ExportableSettings = {
    eventName: String(settings.eventName),
    startAt: String(settings.startAt),
    endAt: String(settings.endAt),
    breakEvenYen: Math.max(0, Math.round(settings.breakEvenYen)),
    forecastMaxYen: Math.max(0, Math.round(settings.forecastMaxYen)),
    chartYMaxYen: Math.max(1000, Math.round(settings.chartYMaxYen)),
    peakPosition: Number(settings.peakPosition),
    curveSteepness: Number(settings.curveSteepness),
    notifyEnabled: Boolean(settings.notifyEnabled),
    notifyIntervalMinutes: Math.max(1, Math.round(settings.notifyIntervalMinutes)),
  };

  const cleanProducts: Product[] = products.map((p) => ({
    id: String(p.id),
    name: String(p.name),
    priceYen: Math.max(0, Math.round(p.priceYen)),
    initialStock: Math.max(0, Math.round(p.initialStock)),
    color: normalizeColor(p.color),
    sortOrder: Math.round(p.sortOrder),
    createdAt: String(p.createdAt),
    updatedAt: String(p.updatedAt),
  }));

  const cleanBundles: Bundle[] = bundles.map((b) => ({
    id: String(b.id),
    name: String(b.name),
    priceYen: Math.max(0, Math.round(b.priceYen)),
    color: normalizeColor(b.color),
    sortOrder: Math.round(b.sortOrder),
    items: b.items.map((item) => ({
      productId: String(item.productId),
      quantity: Math.max(1, Math.round(item.quantity)),
    })),
    createdAt: String(b.createdAt),
    updatedAt: String(b.updatedAt),
  }));

  const cleanSales: SaleRecord[] = sales.map((s) => ({
    id: String(s.id),
    soldAt: String(s.soldAt),
    kind: s.kind === 'bundle' ? 'bundle' : 'product',
    refId: String(s.refId),
    labelSnapshot: String(s.labelSnapshot),
    priceYen: Math.max(0, Math.round(s.priceYen)),
    components: s.components.map((c) => ({
      productId: String(c.productId),
      quantity: Math.max(1, Math.round(c.quantity)),
    })),
  }));

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    settings: cleanSettings,
    products: cleanProducts,
    bundles: cleanBundles,
    sales: cleanSales,
  };
}

export function serializeBackupJson(input: {
  settings: EventSettings;
  products: Product[];
  bundles: Bundle[];
  sales: SaleRecord[];
  exportedAt?: string;
}): string {
  return JSON.stringify(buildBackupPayload(input), null, 2);
}

/**
 * Validates and parses an imported backup JSON string.
 * Rejects malformed JSON or invalid schema without mutating anything.
 */
export function parseAndValidateBackupJson(rawText: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'JSONの構文が正しくありません。ファイルを確認してください。' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'バックアップデータの形式が不正です（ルートがオブジェクトではありません）。' };
  }

  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `未対応のバックアップバージョンです（schemaVersion: ${String(parsed.schemaVersion)}）。`,
    };
  }

  if (!isRecord(parsed.settings)) {
    return { ok: false, error: 'イベント設定（settings）が欠落または不正です。' };
  }

  const s = parsed.settings;
  if (typeof s.eventName !== 'string') {
    return { ok: false, error: 'イベント名が不正です。' };
  }
  if (!isValidIsoDate(s.startAt) || !isValidIsoDate(s.endAt)) {
    return { ok: false, error: 'イベント開始日時または終了日時が不正です。' };
  }
  if (Date.parse(s.endAt) <= Date.parse(s.startAt)) {
    return { ok: false, error: '終了日時は開始日時より後である必要があります。' };
  }
  if (
    !isNonNegativeInteger(s.breakEvenYen) ||
    !isNonNegativeInteger(s.forecastMaxYen) ||
    !isPositiveInteger(s.chartYMaxYen)
  ) {
    return { ok: false, error: '金額設定（損益分岐点・予測最大値・グラフY軸上限）が不正です。' };
  }
  if (
    !isFiniteNumber(s.peakPosition) ||
    s.peakPosition < 0.2 ||
    s.peakPosition > 0.8 ||
    !isFiniteNumber(s.curveSteepness) ||
    s.curveSteepness < 2.0 ||
    s.curveSteepness > 12.0
  ) {
    return { ok: false, error: '予測カーブパラメータ（t0 または k）が範囲外です。' };
  }
  if (typeof s.notifyEnabled !== 'boolean' || !isPositiveInteger(s.notifyIntervalMinutes)) {
    return { ok: false, error: '通知一般設定が不正です。' };
  }

  if (!Array.isArray(parsed.products)) {
    return { ok: false, error: '単品商品リスト（products）が不正です。' };
  }
  if (!Array.isArray(parsed.bundles)) {
    return { ok: false, error: 'セット割リスト（bundles）が不正です。' };
  }
  if (!Array.isArray(parsed.sales)) {
    return { ok: false, error: '販売履歴（sales）が不正です。' };
  }

  const products: Product[] = [];
  const productIds = new Set<string>();
  for (let i = 0; i < parsed.products.length; i++) {
    const item = parsed.products[i];
    if (!isRecord(item)) {
      return { ok: false, error: `単品商品[${i}]の形式が不正です。` };
    }
    if (
      typeof item.id !== 'string' ||
      item.id.length === 0 ||
      typeof item.name !== 'string' ||
      item.name.trim().length === 0 ||
      !isNonNegativeInteger(item.priceYen) ||
      !isNonNegativeInteger(item.initialStock) ||
      typeof item.sortOrder !== 'number' ||
      !Number.isFinite(item.sortOrder)
    ) {
      return { ok: false, error: `単品商品[${i}]の必須項目が不正です。` };
    }
    if (productIds.has(item.id)) {
      return { ok: false, error: `単品商品IDが重複しています: ${item.id}` };
    }
    productIds.add(item.id);

    const fallbackIso = new Date().toISOString();
    products.push({
      id: item.id,
      name: item.name,
      priceYen: item.priceYen,
      initialStock: item.initialStock,
      color: normalizeColor(item.color),
      sortOrder: Math.round(item.sortOrder),
      createdAt: isValidIsoDate(item.createdAt) ? item.createdAt : fallbackIso,
      updatedAt: isValidIsoDate(item.updatedAt) ? item.updatedAt : fallbackIso,
    });
  }

  const bundles: Bundle[] = [];
  const bundleIds = new Set<string>();
  for (let i = 0; i < parsed.bundles.length; i++) {
    const item = parsed.bundles[i];
    if (!isRecord(item)) {
      return { ok: false, error: `セット割[${i}]の形式が不正です。` };
    }
    if (
      typeof item.id !== 'string' ||
      item.id.length === 0 ||
      typeof item.name !== 'string' ||
      item.name.trim().length === 0 ||
      !isNonNegativeInteger(item.priceYen) ||
      typeof item.sortOrder !== 'number' ||
      !Number.isFinite(item.sortOrder) ||
      !Array.isArray(item.items)
    ) {
      return { ok: false, error: `セット割[${i}]の必須項目が不正です。` };
    }
    if (bundleIds.has(item.id)) {
      return { ok: false, error: `セット割IDが重複しています: ${item.id}` };
    }
    bundleIds.add(item.id);

    const bundleItems: { productId: string; quantity: number }[] = [];
    for (const bi of item.items) {
      if (
        !isRecord(bi) ||
        typeof bi.productId !== 'string' ||
        bi.productId.length === 0 ||
        !isPositiveInteger(bi.quantity)
      ) {
        return { ok: false, error: `セット割[${i}]の構成商品が不正です。` };
      }
      bundleItems.push({ productId: bi.productId, quantity: bi.quantity });
    }

    const fallbackIso = new Date().toISOString();
    bundles.push({
      id: item.id,
      name: item.name,
      priceYen: item.priceYen,
      color: normalizeColor(item.color),
      sortOrder: Math.round(item.sortOrder),
      items: bundleItems,
      createdAt: isValidIsoDate(item.createdAt) ? item.createdAt : fallbackIso,
      updatedAt: isValidIsoDate(item.updatedAt) ? item.updatedAt : fallbackIso,
    });
  }

  const sales: SaleRecord[] = [];
  const saleIds = new Set<string>();
  for (let i = 0; i < parsed.sales.length; i++) {
    const item = parsed.sales[i];
    if (!isRecord(item)) {
      return { ok: false, error: `販売履歴[${i}]の形式が不正です。` };
    }
    if (
      typeof item.id !== 'string' ||
      item.id.length === 0 ||
      !isValidIsoDate(item.soldAt) ||
      (item.kind !== 'product' && item.kind !== 'bundle') ||
      typeof item.refId !== 'string' ||
      typeof item.labelSnapshot !== 'string' ||
      !isNonNegativeInteger(item.priceYen) ||
      !Array.isArray(item.components)
    ) {
      return { ok: false, error: `販売履歴[${i}]の必須項目が不正です。` };
    }
    if (saleIds.has(item.id)) {
      return { ok: false, error: `販売履歴IDが重複しています: ${item.id}` };
    }
    saleIds.add(item.id);

    const components: { productId: string; quantity: number }[] = [];
    for (const c of item.components) {
      if (
        !isRecord(c) ||
        typeof c.productId !== 'string' ||
        c.productId.length === 0 ||
        !isPositiveInteger(c.quantity)
      ) {
        return { ok: false, error: `販売履歴[${i}]の消費コンポーネントが不正です。` };
      }
      components.push({ productId: c.productId, quantity: c.quantity });
    }

    sales.push({
      id: item.id,
      soldAt: item.soldAt,
      kind: item.kind,
      refId: item.refId,
      labelSnapshot: item.labelSnapshot,
      priceYen: item.priceYen,
      components,
    });
  }

  const settings: EventSettings = {
    id: 'singleton',
    eventName: s.eventName,
    startAt: s.startAt,
    endAt: s.endAt,
    breakEvenYen: s.breakEvenYen,
    forecastMaxYen: s.forecastMaxYen,
    chartYMaxYen: s.chartYMaxYen,
    peakPosition: s.peakPosition,
    curveSteepness: s.curveSteepness,
    notifyEnabled: s.notifyEnabled,
    notifyIntervalMinutes: s.notifyIntervalMinutes,
  };

  return {
    ok: true,
    data: {
      settings,
      products,
      bundles,
      sales,
    },
  };
}
