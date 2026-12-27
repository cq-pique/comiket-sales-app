import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  PackageCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  EventSettings,
  SaleRecord,
  SalesDashboardSummary,
} from '../types/models';
import { COLOR_THEMES } from '../utils/colors';
import { formatDateTimeJP, formatTimeHM, formatYen, formatYenSuffix } from '../utils/format';
import { SalesPaceChart } from './SalesPaceChart';

interface DashboardViewProps {
  settings: EventSettings;
  sales: SaleRecord[];
  summary: SalesDashboardSummary;
}

export function DashboardView({ settings, sales, summary }: DashboardViewProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const recoveryPct = summary.recoveryRatePercent;
  const clampedPct = Math.min(100, Math.max(0, recoveryPct));
  const isAchieved = summary.breakEvenYen > 0 && summary.totalRevenueYen >= summary.breakEvenYen;

  return (
    <div className="space-y-5">
      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Total Revenue */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wide text-slate-500">現在の総売上</span>
            <Wallet className="h-5 w-5 text-indigo-600" />
          </div>
          <div className="mt-2 text-3xl font-black tabular-nums tracking-tight text-slate-900">
            {formatYenSuffix(summary.totalRevenueYen)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            累計会計件数: <strong className="text-slate-700">{summary.totalTransactions.toLocaleString('ja-JP')}</strong> 件
          </div>
        </div>

        {/* Break-even Recovery */}
        <div
          className={`rounded-2xl border p-5 shadow-sm ${
            isAchieved
              ? 'border-emerald-300 bg-emerald-50/60'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wide text-slate-600">
              損益分岐点 回収率
            </span>
            {isAchieved ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
                <CheckCircle2 className="h-3.5 w-3.5" />
                目標達成
              </span>
            ) : (
              <TrendingUp className="h-5 w-5 text-emerald-600" />
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-3xl font-black tabular-nums ${
                isAchieved ? 'text-emerald-700' : 'text-slate-900'
              }`}
            >
              {recoveryPct.toFixed(1)}%
            </span>
            <span className="text-xs font-medium text-slate-500">
              / 目標 {formatYen(summary.breakEvenYen)}
            </span>
          </div>
          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isAchieved ? 'bg-emerald-500' : 'bg-indigo-600'
              }`}
              style={{ width: `${clampedPct}%` }}
            />
          </div>
          <div className="mt-1.5 text-xs font-medium text-slate-600">
            {isAchieved
              ? `超過額: +${formatYenSuffix(summary.totalRevenueYen - summary.breakEvenYen)}`
              : `残り: ${formatYenSuffix(Math.max(0, summary.breakEvenYen - summary.totalRevenueYen))}`}
          </div>
        </div>

        {/* Event Window & Forecast Target */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wide text-slate-500">イベント時間・予測</span>
            <Clock className="h-5 w-5 text-sky-600" />
          </div>
          <div className="mt-2 text-lg font-extrabold text-slate-900">
            {formatTimeHM(settings.startAt)} 〜 {formatTimeHM(settings.endAt)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            終了時予測売上 (M):{' '}
            <strong className="tabular-nums text-slate-800">
              {formatYenSuffix(settings.forecastMaxYen)}
            </strong>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            グラフ集計時刻: <span className="tabular-nums">{formatDateTimeJP(nowMs)}</span>
          </div>
        </div>
      </div>

      {/* Sales Pace Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">販売ペース比較グラフ（金額ベース）</h2>
            <p className="text-xs text-slate-500">
              実績累計売上・予測販売ペース（端点正規化ロジスティック曲線）・損益分岐点ライン
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNowMs(Date.now())}
            className="tap-button rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            現在時刻を更新
          </button>
        </div>

        <SalesPaceChart settings={settings} sales={sales} nowMs={nowMs} />
      </div>

      {/* Product Inventory & Cumulative Sales Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <PackageCheck className="h-5 w-5 text-indigo-600" />
              単品商品別 在庫・累計販売数一覧
            </h2>
            <p className="text-xs text-slate-500">
              セット割で販売された構成点数も各単品の累計販売数・残在庫に自動合算されています。
            </p>
          </div>
        </div>

        {summary.productStats.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">単品商品が登録されていません。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold text-slate-500">
                  <th className="py-2.5 pr-3">商品名</th>
                  <th className="px-3 py-2.5 text-right">単価</th>
                  <th className="px-3 py-2.5 text-right">残在庫 / 初期在庫</th>
                  <th className="px-3 py-2.5">消化率</th>
                  <th className="py-2.5 pl-3 text-right">累計販売数（内訳）</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.productStats.map((stat) => {
                  const theme = COLOR_THEMES[stat.product.color] ?? COLOR_THEMES.indigo;
                  const soldRatio =
                    stat.product.initialStock > 0
                      ? Math.min(100, (stat.totalSold / stat.product.initialStock) * 100)
                      : 0;

                  return (
                    <tr key={stat.product.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span className={`h-3 w-3 shrink-0 rounded-full ${theme.swatch}`} />
                          <span>{stat.product.name}</span>
                          {stat.isSoldOut && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                              完売
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600">
                        {formatYen(stat.product.priceYen)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <span
                          className={`text-base font-extrabold ${
                            stat.isSoldOut
                              ? 'text-rose-600'
                              : stat.remainingStock <= 5
                                ? 'text-amber-600'
                                : 'text-slate-900'
                          }`}
                        >
                          {stat.remainingStock}
                        </span>
                        <span className="text-xs text-slate-400">
                          {' '}
                          / {stat.product.initialStock}
                        </span>
                      </td>
                      <td className="w-36 px-3 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full ${
                                stat.isSoldOut ? 'bg-rose-500' : 'bg-indigo-500'
                              }`}
                              style={{ width: `${soldRatio}%` }}
                            />
                          </div>
                          <span className="w-10 text-right text-xs tabular-nums text-slate-500">
                            {soldRatio.toFixed(0)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pl-3 text-right tabular-nums">
                        <span className="text-base font-extrabold text-slate-900">
                          {stat.totalSold}
                        </span>
                        <span className="text-xs text-slate-500"> 部</span>
                        {stat.bundleSold > 0 && (
                          <div className="text-[11px] text-slate-400">
                            単品 {stat.directSold} ＋ セット {stat.bundleSold}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
