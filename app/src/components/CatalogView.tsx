import { useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Layers,
  Package,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Bundle,
  BundleItem,
  ColorKey,
  Product,
  SalesDashboardSummary,
} from '../types/models';
import { COLOR_LIST, COLOR_THEMES } from '../utils/colors';
import { formatYen } from '../utils/format';

interface CatalogViewProps {
  products: Product[];
  bundles: Bundle[];
  summary: SalesDashboardSummary;
  onSaveProduct: (input: {
    id?: string;
    name: string;
    priceYen: number;
    initialStock: number;
    color: ColorKey;
  }) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onMoveProduct: (productId: string, direction: 'up' | 'down') => Promise<void>;
  onSaveBundle: (input: {
    id?: string;
    name: string;
    priceYen: number;
    color: ColorKey;
    items: BundleItem[];
  }) => Promise<void>;
  onDeleteBundle: (bundleId: string) => Promise<void>;
  onMoveBundle: (bundleId: string, direction: 'up' | 'down') => Promise<void>;
  onNotifyToast: (message: string, variant?: 'success' | 'info' | 'error') => void;
}

export function CatalogView({
  products,
  bundles,
  summary,
  onSaveProduct,
  onDeleteProduct,
  onMoveProduct,
  onSaveBundle,
  onDeleteBundle,
  onMoveBundle,
  onNotifyToast,
}: CatalogViewProps) {
  // Product Form State
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [pName, setPName] = useState('');
  const [pPrice, setPPrice] = useState('500');
  const [pStock, setPStock] = useState('50');
  const [pColor, setPColor] = useState<ColorKey>('indigo');
  const [deleteProductConfirm, setDeleteProductConfirm] = useState<string | null>(null);

  // Bundle Form State
  const [editingBundleId, setEditingBundleId] = useState<string | null>(null);
  const [bName, setBName] = useState('');
  const [bPrice, setBPrice] = useState('1000');
  const [bColor, setBColor] = useState<ColorKey>('amber');
  const [bItems, setBItems] = useState<BundleItem[]>([]);
  const [deleteBundleConfirm, setDeleteBundleConfirm] = useState<string | null>(null);

  const productsById = Object.fromEntries(products.map((p) => [p.id, p]));

  const resetProductForm = () => {
    setEditingProductId(null);
    setPName('');
    setPPrice('500');
    setPStock('50');
    setPColor('indigo');
  };

  const startEditProduct = (product: Product) => {
    setEditingProductId(product.id);
    setPName(product.name);
    setPPrice(String(product.priceYen));
    setPStock(String(product.initialStock));
    setPColor(product.color);
  };

  const handleSubmitProduct = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = pName.trim();
    const priceNum = Number.parseInt(pPrice, 10);
    const stockNum = Number.parseInt(pStock, 10);

    if (!trimmed) {
      onNotifyToast('商品名を入力してください。', 'error');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      onNotifyToast('価格は0以上の整数で入力してください。', 'error');
      return;
    }
    if (!Number.isFinite(stockNum) || stockNum < 0) {
      onNotifyToast('初期在庫数は0以上の整数で入力してください。', 'error');
      return;
    }

    await onSaveProduct({
      id: editingProductId ?? undefined,
      name: trimmed,
      priceYen: priceNum,
      initialStock: stockNum,
      color: pColor,
    });

    onNotifyToast(
      editingProductId ? `「${trimmed}」を更新しました。` : `「${trimmed}」を追加しました。`,
      'success',
    );
    resetProductForm();
  };

  const resetBundleForm = () => {
    setEditingBundleId(null);
    setBName('');
    setBPrice('1000');
    setBColor('amber');
    setBItems([]);
  };

  const startEditBundle = (bundle: Bundle) => {
    setEditingBundleId(bundle.id);
    setBName(bundle.name);
    setBPrice(String(bundle.priceYen));
    setBColor(bundle.color);
    setBItems(bundle.items.map((item) => ({ ...item })));
  };

  const handleAddBundleItemRow = () => {
    if (products.length === 0) return;
    const usedIds = new Set(bItems.map((i) => i.productId));
    const nextProduct = products.find((p) => !usedIds.has(p.id)) ?? products[0];
    setBItems((prev) => [...prev, { productId: nextProduct.id, quantity: 1 }]);
  };

  const handleUpdateBundleItem = (index: number, patch: Partial<BundleItem>) => {
    setBItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  };

  const handleRemoveBundleItem = (index: number) => {
    setBItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmitBundle = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = bName.trim();
    const priceNum = Number.parseInt(bPrice, 10);

    if (!trimmed) {
      onNotifyToast('セット名を入力してください。', 'error');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      onNotifyToast('セット価格は0以上の整数で入力してください。', 'error');
      return;
    }
    if (bItems.length === 0) {
      onNotifyToast('構成商品を1つ以上追加してください。', 'error');
      return;
    }

    // Merge duplicate product rows cleanly
    const mergedMap = new Map<string, number>();
    for (const item of bItems) {
      if (!item.productId) continue;
      const qty = Math.max(1, Math.round(item.quantity));
      mergedMap.set(item.productId, (mergedMap.get(item.productId) ?? 0) + qty);
    }
    const mergedItems: BundleItem[] = Array.from(mergedMap.entries()).map(
      ([productId, quantity]) => ({ productId, quantity }),
    );

    await onSaveBundle({
      id: editingBundleId ?? undefined,
      name: trimmed,
      priceYen: priceNum,
      color: bColor,
      items: mergedItems,
    });

    onNotifyToast(
      editingBundleId ? `セット「${trimmed}」を更新しました。` : `セット「${trimmed}」を追加しました。`,
      'success',
    );
    resetBundleForm();
  };

  const bundleNormalTotal = bItems.reduce((sum, item) => {
    const p = productsById[item.productId];
    return sum + (p ? p.priceYen * item.quantity : 0);
  }, 0);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      {/* Single Products Management */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Package className="h-5 w-5 text-indigo-600" />
            単品商品の管理
          </h2>
          <span className="text-xs text-slate-500">{products.length} 件</span>
        </div>

        <form onSubmit={(e) => void handleSubmitProduct(e)} className="space-y-3 rounded-xl bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">
              {editingProductId ? '単品商品を編集' : '新しい単品商品を登録'}
            </span>
            {editingProductId && (
              <button
                type="button"
                onClick={resetProductForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
                キャンセル
              </button>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">商品名</label>
            <input
              type="text"
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="例：新刊イラスト集"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">価格（円）</label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={pPrice}
                onChange={(e) => setPPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">初期在庫数</label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={pStock}
                onChange={(e) => setPStock(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              ボタン識別カラー
            </label>
            <div className="flex flex-wrap gap-2">
              {COLOR_LIST.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setPColor(c.key)}
                  title={c.label}
                  className={`h-8 w-8 rounded-full ${c.swatch} transition-transform ${
                    pColor === c.key ? 'scale-110 ring-2 ring-slate-900 ring-offset-2' : 'opacity-75 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="tap-button inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            {editingProductId ? '変更を保存する' : '単品商品を追加する'}
          </button>
        </form>

        {/* Product List */}
        {products.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">単品商品はまだ登録されていません。</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {products.map((product, index) => {
              const stat = summary.productStatsById[product.id];
              const theme = COLOR_THEMES[product.color] ?? COLOR_THEMES.indigo;
              const isConfirmingDelete = deleteProductConfirm === product.id;

              return (
                <li key={product.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`h-4 w-4 shrink-0 rounded-full ${theme.swatch}`} />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-900">{product.name}</div>
                      <div className="text-xs tabular-nums text-slate-500">
                        {formatYen(product.priceYen)} ／ 初期在庫 {product.initialStock}（残{' '}
                        <strong className="text-slate-700">{stat?.remainingStock ?? product.initialStock}</strong>
                        ・販売済 {stat?.totalSold ?? 0}）
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => void onMoveProduct(product.id, 'up')}
                      title="上へ移動"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={index === products.length - 1}
                      onClick={() => void onMoveProduct(product.id, 'down')}
                      title="下へ移動"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditProduct(product)}
                      title="編集"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>

                    {isConfirmingDelete ? (
                      <div className="ml-1 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteProduct(product.id);
                            setDeleteProductConfirm(null);
                            if (editingProductId === product.id) resetProductForm();
                            onNotifyToast(`「${product.name}」を削除しました。`, 'info');
                          }}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white"
                        >
                          削除
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteProductConfirm(null)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600"
                        >
                          中止
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteProductConfirm(product.id)}
                        title="削除"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Bundle Management */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Layers className="h-5 w-5 text-amber-600" />
            セット割商品の管理
          </h2>
          <span className="text-xs text-slate-500">{bundles.length} 件</span>
        </div>

        <form onSubmit={(e) => void handleSubmitBundle(e)} className="space-y-3 rounded-xl bg-amber-50/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900">
              {editingBundleId ? 'セット割を編集' : '新しいセット割を登録'}
            </span>
            {editingBundleId && (
              <button
                type="button"
                onClick={resetBundleForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
                キャンセル
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">セット名</label>
              <input
                type="text"
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                placeholder="例：新刊＋既刊セット"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">セット価格（円）</label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={bPrice}
                onChange={(e) => setBPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Composition List */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-600">構成商品（単品と必要個数）</label>
              <button
                type="button"
                disabled={products.length === 0}
                onClick={handleAddBundleItemRow}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-amber-800 shadow-xs ring-1 ring-amber-300 hover:bg-amber-50 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                構成品を追加
              </button>
            </div>

            {products.length === 0 ? (
              <p className="rounded-lg border border-dashed border-amber-300 bg-white/80 p-3 text-xs text-slate-500">
                先に左側の「単品商品の管理」で単品を登録してください。
              </p>
            ) : bItems.length === 0 ? (
              <p className="rounded-lg border border-dashed border-amber-300 bg-white/80 p-3 text-xs text-slate-500">
                「構成品を追加」からセットに含める単品商品を選択してください。
              </p>
            ) : (
              <div className="space-y-2">
                {bItems.map((item, idx) => (
                  <div key={`${item.productId}-${idx}`} className="flex items-center gap-2">
                    <select
                      value={item.productId}
                      onChange={(e) => handleUpdateBundleItem(idx, { productId: e.target.value })}
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatYen(p.priceYen)})
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-slate-500">×</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={1}
                        value={item.quantity}
                        onChange={(e) =>
                          handleUpdateBundleItem(idx, {
                            quantity: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                          })
                        }
                        className="w-16 rounded-xl border border-slate-300 bg-white px-2 py-2 text-center text-sm tabular-nums focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveBundleItem(idx)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}

                {bundleNormalTotal > 0 && (
                  <div className="text-right text-xs text-slate-600">
                    単品合計 {formatYen(bundleNormalTotal)} → セット{' '}
                    <strong>{formatYen(Number.parseInt(bPrice, 10) || 0)}</strong>
                    {bundleNormalTotal > (Number.parseInt(bPrice, 10) || 0) && (
                      <span className="ml-1 font-bold text-emerald-700">
                        （{formatYen(bundleNormalTotal - (Number.parseInt(bPrice, 10) || 0))} お得）
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={products.length === 0}
            className="tap-button inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-45"
          >
            <Plus className="h-4 w-4" />
            {editingBundleId ? 'セット変更を保存する' : 'セット割を追加する'}
          </button>
        </form>

        {/* Bundle List */}
        {bundles.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">セット割はまだ登録されていません。</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {bundles.map((bundle, index) => {
              const stat = summary.bundleStatsById[bundle.id];
              const isConfirmingDelete = deleteBundleConfirm === bundle.id;
              const compLabel = bundle.items
                .map((i) => `${productsById[i.productId]?.name ?? '不明'}×${i.quantity}`)
                .join(' ＋ ');

              return (
                <li key={bundle.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        セット
                      </span>
                      <span className="truncate font-bold text-slate-900">{bundle.name}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {formatYen(bundle.priceYen)} ／ 販売可能数{' '}
                      <strong className={stat?.isSoldOut ? 'text-rose-600' : 'text-slate-800'}>
                        {stat?.isSoldOut ? '完売' : `${stat?.maxAvailable ?? 0}`}
                      </strong>
                    </div>
                    <div className="truncate text-[11px] text-slate-400">{compLabel}</div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => void onMoveBundle(bundle.id, 'up')}
                      title="上へ移動"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={index === bundles.length - 1}
                      onClick={() => void onMoveBundle(bundle.id, 'down')}
                      title="下へ移動"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditBundle(bundle)}
                      title="編集"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>

                    {isConfirmingDelete ? (
                      <div className="ml-1 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteBundle(bundle.id);
                            setDeleteBundleConfirm(null);
                            if (editingBundleId === bundle.id) resetBundleForm();
                            onNotifyToast(`セット「${bundle.name}」を削除しました。`, 'info');
                          }}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white"
                        >
                          削除
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteBundleConfirm(null)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600"
                        >
                          中止
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteBundleConfirm(bundle.id)}
                        title="削除"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
