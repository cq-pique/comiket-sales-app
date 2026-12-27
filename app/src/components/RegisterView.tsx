import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  Package,
  RotateCcw,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import type {
  Bundle,
  Product,
  SaleRecord,
  SalesDashboardSummary,
} from '../types/models';
import { COLOR_THEMES } from '../utils/colors';
import { formatTimeHMS, formatYen, formatYenSuffix } from '../utils/format';

interface RegisterViewProps {
  summary: SalesDashboardSummary;
  latestSale: SaleRecord | null;
  recentSales: SaleRecord[];
  productsById: Record<string, Product>;
  onSellProduct: (product: Product) => Promise<{ ok: boolean; error?: string }>;
  onSellBundle: (bundle: Bundle) => Promise<{ ok: boolean; error?: string }>;
  onUndoLatest: () => Promise<SaleRecord | null>;
  onGoToCatalog: () => void;
  onNotifyToast: (message: string, variant?: 'success' | 'info' | 'error') => void;
}

export function RegisterView({
  summary,
  latestSale,
  recentSales,
  productsById,
  onSellProduct,
  onSellBundle,
  onUndoLatest,
  onGoToCatalog,
  onNotifyToast,
}: RegisterViewProps) {
  const [tappedId, setTappedId] = useState<string | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);

  const triggerPulse = (id: string) => {
    setTappedId(null);
    window.requestAnimationFrame(() => {
      setTappedId(id);
      window.setTimeout(() => {
        setTappedId((curr) => (curr === id ? null : curr));
      }, 360);
    });
  };

  const handleProductTap = async (product: Product) => {
    const res = await onSellProduct(product);
    if (res.ok) {
      triggerPulse(`p-${product.id}`);
      onNotifyToast(`${product.name} を記録 (+${formatYen(product.priceYen)})`, 'success');
    } else if (res.error) {
      onNotifyToast(res.error, 'error');
    }
  };

  const handleBundleTap = async (bundle: Bundle) => {
    const res = await onSellBundle(bundle);
    if (res.ok) {
      triggerPulse(`b-${bundle.id}`);
      onNotifyToast(`セット「${bundle.name}」を記録 (+${formatYen(bundle.priceYen)})`, 'success');
    } else if (res.error) {
      onNotifyToast(res.error, 'error');
    }
  };

  const handleUndo = async () => {
    if (!latestSale || undoBusy) return;
    setUndoBusy(true);
    try {
      const removed = await onUndoLatest();
      if (removed) {
        onNotifyToast(
          `取り消しました: ${removed.labelSnapshot} (${formatYen(removed.priceYen)})`,
          'info',
        );
      }
    } finally {
      setUndoBusy(false);
    }
  };

  const hasAnyItems = summary.productStats.length > 0 || summary.bundleStats.length > 0;
  const recoveryPct = summary.recoveryRatePercent;
  const clampedBar = Math.min(100, Math.max(0, recoveryPct));
  const isBreakEvenReached = summary.breakEvenYen > 0 && summary.totalRevenueYen >= summary.breakEvenYen;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      {/* Mobile / Portrait Quick Undo Bar */}
      <div className="lg:hidden">
        <UndoCard
          latestSale={latestSale}
          undoBusy={undoBusy}
          onUndo={handleUndo}
          compact
        />
      </div>

      {/* Main 1-Tap Register Buttons Area */}
      <div className="space-y-5 lg:col-span-8">
        {!hasAnyItems ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white p-10 text-center">
            <ShoppingBag className="mb-3 h-12 w-12 text-slate-400" />
            <h2 className="text-lg font-bold text-slate-800">商品がまだ登録されていません</h2>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              「商品・セット管理」画面から単品商品やセット割を登録すると、ここに1タップ会計ボタンが表示されます。
            </p>
            <button
              type="button"
              onClick={onGoToCatalog}
              className="tap-button mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Package className="h-4 w-4" />
              商品を登録する
            </button>
          </div>
        ) : (
          <>
            {/* Single Products Grid */}
            <section>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-slate-700">
                  <Package className="h-4 w-4 text-indigo-600" />
                  単品商品（1タップで即時記録）
                </h2>
                <span className="text-xs text-slate-500">
                  {summary.productStats.length} 品目
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-3">
                {summary.productStats.map((stat) => {
                  const theme = COLOR_THEMES[stat.product.color] ?? COLOR_THEMES.indigo;
                  const lowStock = !stat.isSoldOut && stat.remainingStock <= 5;
                  const pulseClass = tappedId === `p-${stat.product.id}` ? 'just-tapped' : '';

                  return (
                    <button
                      key={stat.product.id}
                      type="button"
                      disabled={stat.isSoldOut}
                      onClick={() => void handleProductTap(stat.product)}
                      className={`tap-button relative flex min-h-[132px] flex-col justify-between rounded-2xl border border-l-[6px] p-4 text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 ${pulseClass} ${
                        stat.isSoldOut
                          ? 'cursor-not-allowed border-slate-200 border-l-slate-400 bg-slate-200/80 text-slate-500 opacity-80'
                          : `${theme.cardBg} ${theme.cardBorder} ${theme.ring}`
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="line-clamp-2 text-base font-bold leading-snug text-slate-900 sm:text-lg">
                          {stat.product.name}
                        </span>
                        {stat.isSoldOut ? (
                          <span className="shrink-0 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-extrabold text-white">
                            完売
                          </span>
                        ) : lowStock ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            残少
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-3 flex items-end justify-between gap-2">
                        <div>
                          <div
                            className={`text-2xl font-extrabold tabular-nums tracking-tight ${
                              stat.isSoldOut ? 'text-slate-500' : theme.accentText
                            }`}
                          >
                            {formatYen(stat.product.priceYen)}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-[11px] font-medium text-slate-500">残在庫</div>
                          <div
                            className={`text-xl font-black tabular-nums leading-none ${
                              stat.isSoldOut
                                ? 'text-rose-600'
                                : lowStock
                                  ? 'text-amber-600'
                                  : 'text-slate-800'
                            }`}
                          >
                            {stat.isSoldOut ? '完売' : stat.remainingStock}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Bundles Grid */}
            {summary.bundleStats.length > 0 && (
              <section>
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-bold tracking-wide text-amber-800">
                    <Sparkles className="h-4 w-4 text-amber-600" />
                    セット割（1タップで構成品在庫を一括減算）
                  </h2>
                  <span className="text-xs text-slate-500">
                    {summary.bundleStats.length} セット
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {summary.bundleStats.map((stat) => {
                    const pulseClass = tappedId === `b-${stat.bundle.id}` ? 'just-tapped' : '';
                    const compositionText = stat.bundle.items
                      .map((item) => {
                        const p = productsById[item.productId];
                        return `${p ? p.name : '不明商品'}×${item.quantity}`;
                      })
                      .join(' ＋ ');

                    return (
                      <button
                        key={stat.bundle.id}
                        type="button"
                        disabled={stat.isSoldOut}
                        onClick={() => void handleBundleTap(stat.bundle)}
                        className={`tap-button relative flex min-h-[124px] flex-col justify-between rounded-2xl border-2 p-4 text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${pulseClass} ${
                          stat.isSoldOut
                            ? 'cursor-not-allowed border-dashed border-slate-300 bg-slate-200/80 text-slate-500 opacity-80'
                            : 'border-amber-400 bg-gradient-to-br from-amber-50 via-white to-orange-50 hover:from-amber-100/70 active:from-amber-100'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="mb-1 inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                              <Layers className="h-3 w-3" />
                              セット割
                            </div>
                            <div className="line-clamp-1 text-lg font-extrabold text-slate-900">
                              {stat.bundle.name}
                            </div>
                            <div className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                              {compositionText || '構成商品なし'}
                            </div>
                          </div>

                          {stat.isSoldOut && (
                            <span className="shrink-0 rounded-full bg-rose-600 px-2.5 py-1 text-xs font-extrabold text-white">
                              完売
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex items-end justify-between gap-2">
                          <div
                            className={`text-2xl font-extrabold tabular-nums ${
                              stat.isSoldOut ? 'text-slate-500' : 'text-amber-700'
                            }`}
                          >
                            {formatYen(stat.bundle.priceYen)}
                          </div>
                          <div className="text-right">
                            <div className="text-[11px] font-medium text-slate-500">販売可能数</div>
                            <div
                              className={`text-lg font-black tabular-nums leading-none ${
                                stat.isSoldOut ? 'text-rose-600' : 'text-slate-800'
                              }`}
                            >
                              {stat.isSoldOut ? '完売' : `残 ${stat.maxAvailable}`}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {/* Right Side Panel (iPad Landscape Sticky Register Control Panel) */}
      <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
        {/* Desktop / Landscape Undo Card */}
        <div className="hidden lg:block">
          <UndoCard
            latestSale={latestSale}
            undoBusy={undoBusy}
            onUndo={handleUndo}
          />
        </div>

        {/* Live Sales & Break-even Mini Summary */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
              現在の総売上
            </span>
            <span className="text-xs font-semibold text-slate-500">
              会計 {summary.totalTransactions.toLocaleString('ja-JP')} 件
            </span>
          </div>
          <div className="mt-1 text-3xl font-black tabular-nums tracking-tight text-slate-900">
            {formatYenSuffix(summary.totalRevenueYen)}
          </div>

          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">
                損益分岐点 ({formatYen(summary.breakEvenYen)})
              </span>
              <span
                className={`font-extrabold tabular-nums ${
                  isBreakEvenReached ? 'text-emerald-600' : 'text-indigo-600'
                }`}
              >
                {recoveryPct.toFixed(1)}%
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isBreakEvenReached ? 'bg-emerald-500' : 'bg-indigo-600'
                }`}
                style={{ width: `${clampedBar}%` }}
              />
            </div>
            {isBreakEvenReached ? (
              <div className="mt-1.5 flex items-center gap-1 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                目標達成（+{formatYenSuffix(summary.totalRevenueYen - summary.breakEvenYen)}）
              </div>
            ) : (
              <div className="mt-1 text-xs text-slate-500">
                達成まであと {formatYenSuffix(Math.max(0, summary.breakEvenYen - summary.totalRevenueYen))}
              </div>
            )}
          </div>
        </div>

        {/* Recent Sales Feed */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-xs font-bold tracking-wide text-slate-600">直近の販売記録</h3>
            <span className="text-[11px] text-slate-400">最新5件</span>
          </div>
          {recentSales.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">まだ販売記録はありません</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentSales.slice(0, 5).map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          sale.kind === 'bundle'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-indigo-100 text-indigo-800'
                        }`}
                      >
                        {sale.kind === 'bundle' ? 'セット' : '単品'}
                      </span>
                      <span className="truncate font-semibold text-slate-800">
                        {sale.labelSnapshot}
                      </span>
                    </div>
                    <div className="text-[11px] tabular-nums text-slate-400">
                      {formatTimeHMS(sale.soldAt)}
                    </div>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-slate-800">
                    {formatYen(sale.priceYen)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}

function UndoCard({
  latestSale,
  undoBusy,
  onUndo,
  compact = false,
}: {
  latestSale: SaleRecord | null;
  undoBusy: boolean;
  onUndo: () => Promise<void>;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={!latestSale || undoBusy}
      onClick={() => void onUndo()}
      className={`tap-button flex w-full items-center justify-between gap-3 rounded-2xl border-2 text-left shadow-sm transition-colors ${
        compact ? 'px-4 py-3' : 'p-4'
      } ${
        latestSale
          ? 'border-rose-300 bg-rose-50 text-rose-950 hover:bg-rose-100 active:bg-rose-200'
          : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
            latestSale ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-400'
          }`}
        >
          <RotateCcw className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-extrabold">直前1件を取り消す（Undo）</div>
          {latestSale ? (
            <div className="truncate text-xs font-medium text-rose-800">
              対象: {latestSale.labelSnapshot}（{formatYen(latestSale.priceYen)} /{' '}
              {formatTimeHMS(latestSale.soldAt)}）
            </div>
          ) : (
            <div className="text-xs text-slate-400">取り消せる販売記録がありません</div>
          )}
        </div>
      </div>
    </button>
  );
}
