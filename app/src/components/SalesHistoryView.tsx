import { useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import type { Product, SaleRecord } from '../types/models';
import { formatTimeHMS, formatYen, formatYenSuffix } from '../utils/format';

interface SalesHistoryViewProps {
  sales: SaleRecord[];
  productsById: Record<string, Product>;
  onDeleteSale: (saleId: string) => Promise<void>;
  onNotifyToast: (message: string, variant?: 'success' | 'info' | 'error') => void;
}

export function SalesHistoryView({
  sales,
  productsById,
  onDeleteSale,
  onNotifyToast,
}: SalesHistoryViewProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const handleConfirmDelete = async (sale: SaleRecord) => {
    await onDeleteSale(sale.id);
    setConfirmId(null);
    onNotifyToast(
      `履歴を削除し在庫を復元しました: ${sale.labelSnapshot} (${formatYen(sale.priceYen)})`,
      'info',
    );
  };

  const totalYen = sales.reduce((sum, s) => sum + s.priceYen, 0);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <History className="h-5 w-5 text-indigo-600" />
            販売履歴一覧（新しい順）
          </h2>
          <p className="text-xs text-slate-500">
            誤タップした記録を個別に削除できます。削除すると即座に在庫と売上が復元されます。
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-500">全 {sales.length.toLocaleString('ja-JP')} 件</div>
          <div className="text-base font-extrabold tabular-nums text-slate-900">
            合計 {formatYenSuffix(totalYen)}
          </div>
        </div>
      </div>

      {sales.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400">
          まだ販売履歴がありません。
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {sales.map((sale) => {
            const isConfirming = confirmId === sale.id;
            const compSummary =
              sale.kind === 'bundle'
                ? sale.components
                    .map((c) => {
                      const p = productsById[c.productId];
                      return `${p ? p.name : '削除済商品'}×${c.quantity}`;
                    })
                    .join(' / ')
                : null;

            return (
              <li
                key={sale.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-500">
                      {formatTimeHMS(sale.soldAt)}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                        sale.kind === 'bundle'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {sale.kind === 'bundle' ? 'セット' : '単品'}
                    </span>
                    <span className="truncate font-bold text-slate-900">
                      {sale.labelSnapshot}
                    </span>
                  </div>
                  {compSummary && (
                    <div className="mt-0.5 pl-16 text-xs text-slate-500">構成: {compSummary}</div>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-base font-extrabold tabular-nums text-slate-900">
                    {formatYen(sale.priceYen)}
                  </span>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleConfirmDelete(sale)}
                        className="tap-button rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                      >
                        削除確定
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="tap-button rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        中止
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(sale.id)}
                      className="tap-button inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      削除
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
