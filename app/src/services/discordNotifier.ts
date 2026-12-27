import { db, ensureInitializedDb } from '../db/database';
import { computeSalesDashboardSummary } from '../domain/inventory';
import {
  evaluateNotificationSchedule,
  markNotificationFailed,
  markNotificationSucceeded,
} from '../domain/notification';
import type {
  Bundle,
  EventSettings,
  Product,
  ProxySecrets,
  SaleRecord,
} from '../types/models';
import { formatDateTimeJP, formatYenSuffix } from '../utils/format';
import { renderSalesChartPngBlob } from './chartExport';

export interface NotificationSendResult {
  ok: boolean;
  skipped?: boolean;
  message: string;
  httpStatus?: number;
}

let inFlightPromise: Promise<NotificationSendResult> | null = null;

/**
 * Builds the Discord Webhook payload_json containing:
 * 1) Per-product stock & cumulative sold counts (including bundle sales)
 * 2) Total revenue, break-even target, and recovery rate (%)
 * 3) Reference to the attached PNG sales pace chart
 */
export function buildDiscordPayloadJson(params: {
  settings: EventSettings;
  products: Product[];
  bundles: Bundle[];
  sales: SaleRecord[];
  nowMs: number;
  isManual: boolean;
  missedSlotsCount?: number;
}): Record<string, unknown> {
  const { settings, products, bundles, sales, nowMs, isManual, missedSlotsCount = 0 } = params;
  const summary = computeSalesDashboardSummary(settings, products, bundles, sales);

  const inventoryLines =
    summary.productStats.length > 0
      ? summary.productStats.map((stat) => {
          const soldBreakdown =
            stat.bundleSold > 0
              ? `（単品 ${stat.directSold} + セット ${stat.bundleSold}）`
              : '';
          const statusIcon = stat.isSoldOut ? '🔴完売' : `残 ${stat.remainingStock}/${stat.product.initialStock}`;
          return `• **${stat.product.name}**: ${statusIcon} ／ 累計販売 **${stat.totalSold}部**${soldBreakdown}`;
        })
      : ['（登録されている単品商品がありません）'];

  const recoveryBarPct = summary.recoveryRatePercent.toFixed(1);
  const recoveryStatus =
    summary.breakEvenYen > 0 && summary.totalRevenueYen >= summary.breakEvenYen
      ? `🎉 達成（+${formatYenSuffix(summary.totalRevenueYen - summary.breakEvenYen)}）`
      : `あと ${formatYenSuffix(Math.max(0, summary.breakEvenYen - summary.totalRevenueYen))}`;

  const headerNote = isManual
    ? '手動通知レポート'
    : missedSlotsCount > 1
      ? `定期通知レポート（未送信${missedSlotsCount}枠分を最新状態で集約）`
      : '定期通知レポート';

  return {
    username: '即売会レジ通知',
    embeds: [
      {
        title: `📊 ${settings.eventName} — ${headerNote}`,
        color: summary.recoveryRatePercent >= 100 ? 0x10b981 : 0x2563eb,
        timestamp: new Date(nowMs).toISOString(),
        fields: [
          {
            name: '💰 売上・回収率',
            value: [
              `総売上: **${formatYenSuffix(summary.totalRevenueYen)}**（会計 ${summary.totalTransactions}件）`,
              `損益分岐点: ${formatYenSuffix(summary.breakEvenYen)}`,
              `回収率: **${recoveryBarPct}%** — ${recoveryStatus}`,
            ].join('\n'),
            inline: false,
          },
          {
            name: '📦 各商品の残在庫・累計販売数（セット合算）',
            value: inventoryLines.join('\n').slice(0, 1020),
            inline: false,
          },
        ],
        image: {
          url: 'attachment://sales-pace.png',
        },
        footer: {
          text: `集計時刻: ${formatDateTimeJP(nowMs)}`,
        },
      },
    ],
  };
}

async function postToDiscordProxy(params: {
  secrets: ProxySecrets;
  payloadJson: Record<string, unknown>;
  chartPng: Blob;
}): Promise<{ ok: boolean; status: number; detail: string }> {
  const { secrets, payloadJson, chartPng } = params;
  const url = secrets.proxyUrl.trim();
  const token = secrets.proxyAuthToken.trim();

  if (!url) {
    return { ok: false, status: 0, detail: '中継プロキシURLが未設定です。' };
  }
  if (!token) {
    return { ok: false, status: 0, detail: '認証トークンが未設定です。' };
  }

  const formData = new FormData();
  formData.append('payload_json', JSON.stringify(payloadJson));
  formData.append('files[0]', chartPng, 'sales-pace.png');

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20_000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'X-Proxy-Auth': token,
      },
      body: formData,
      signal: controller.signal,
    });

    if (response.ok) {
      return { ok: true, status: response.status, detail: '送信完了' };
    }

    let bodySnippet = '';
    try {
      bodySnippet = (await response.text()).slice(0, 140);
    } catch {
      bodySnippet = '';
    }
    return {
      ok: false,
      status: response.status,
      detail: `HTTP ${response.status}${bodySnippet ? `: ${bodySnippet}` : ''}`,
    };
  } catch (err) {
    const message =
      err instanceof DOMException && err.name === 'AbortError'
        ? '送信タイムアウト（20秒）'
        : err instanceof Error
          ? err.message
          : 'ネットワークエラー';
    return { ok: false, status: 0, detail: message };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function executeNotification(options: {
  isManual: boolean;
  targetSlotIndex: number | null;
  missedSlotsCount: number;
}): Promise<NotificationSendResult> {
  await ensureInitializedDb();

  const [settings, secrets, products, bundles, sales, notifyState] = await Promise.all([
    db.settings.get('singleton'),
    db.secrets.get('proxy'),
    db.products.toArray(),
    db.bundles.toArray(),
    db.sales.toArray(),
    db.notificationState.get('state'),
  ]);

  if (!settings || !secrets || !notifyState) {
    return { ok: false, message: 'データベースの読み込みに失敗しました。' };
  }

  if (!secrets.proxyUrl.trim() || !secrets.proxyAuthToken.trim()) {
    const errMsg = 'プロキシURLまたは認証トークンが未設定です。';
    if (!options.isManual) {
      await db.notificationState.put(markNotificationFailed(notifyState, errMsg, Date.now()));
    }
    return { ok: false, message: errMsg };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const errMsg = 'オフラインのため送信保留中（通信復帰時に自動再送します）';
    await db.notificationState.put(markNotificationFailed(notifyState, errMsg, Date.now()));
    return { ok: false, message: errMsg };
  }

  const nowMs = Date.now();

  let chartPng: Blob;
  try {
    chartPng = await renderSalesChartPngBlob({
      settings,
      sales,
      nowMs,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'グラフ画像の生成に失敗しました。';
    await db.notificationState.put(markNotificationFailed(notifyState, errMsg, nowMs));
    return { ok: false, message: errMsg };
  }

  const payloadJson = buildDiscordPayloadJson({
    settings,
    products,
    bundles,
    sales,
    nowMs,
    isManual: options.isManual,
    missedSlotsCount: options.missedSlotsCount,
  });

  const result = await postToDiscordProxy({
    secrets,
    payloadJson,
    chartPng,
  });

  // Re-read latest notificationState before updating to avoid clobbering concurrent state
  const latestState = (await db.notificationState.get('state')) ?? notifyState;

  if (result.ok) {
    await db.notificationState.put(
      markNotificationSucceeded(latestState, options.targetSlotIndex, new Date(nowMs).toISOString()),
    );
    return {
      ok: true,
      httpStatus: result.status,
      message: 'Discordへ通知を送信しました。',
    };
  } else {
    await db.notificationState.put(markNotificationFailed(latestState, result.detail, nowMs));
    return {
      ok: false,
      httpStatus: result.status,
      message: `通知の送信に失敗しました（${result.detail}）`,
    };
  }
}

/**
 * Triggers an immediate manual Discord notification without blocking UI interactions.
 */
export function sendManualDiscordNotification(): Promise<NotificationSendResult> {
  if (inFlightPromise) {
    return Promise.resolve({
      ok: false,
      skipped: true,
      message: '現在ほかの通知を送信中です。数秒後にお試しください。',
    });
  }

  const task = executeNotification({
    isManual: true,
    targetSlotIndex: null,
    missedSlotsCount: 0,
  }).finally(() => {
    inFlightPromise = null;
  });

  inFlightPromise = task;
  return task;
}

/**
 * Checks whether any time-based notification slot (or pending retry) is due,
 * and if so, sends a single aggregated notification with the latest data.
 */
export async function checkAndSendScheduledNotification(options?: {
  isOnlineTrigger?: boolean;
}): Promise<NotificationSendResult> {
  if (inFlightPromise) {
    return { ok: true, skipped: true, message: '送信処理が進行中です。' };
  }

  await ensureInitializedDb();
  const [settings, state] = await Promise.all([
    db.settings.get('singleton'),
    db.notificationState.get('state'),
  ]);

  if (!settings || !state) {
    return { ok: false, skipped: true, message: '設定が初期化されていません。' };
  }

  const decision = evaluateNotificationSchedule({
    settings,
    state,
    nowMs: Date.now(),
    isOnlineTrigger: options?.isOnlineTrigger ?? false,
  });

  if (!decision.shouldNotify) {
    return { ok: true, skipped: true, message: '送信対象スロットなし' };
  }

  const task = executeNotification({
    isManual: false,
    targetSlotIndex: decision.targetSlotIndex,
    missedSlotsCount: decision.missedSlotsCount,
  }).finally(() => {
    inFlightPromise = null;
  });

  inFlightPromise = task;
  return task;
}
