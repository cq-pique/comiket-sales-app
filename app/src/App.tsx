import { useCallback, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BellOff,
  Calculator,
  Clock,
  History,
  Package,
  Settings,
  Sun,
  SunDim,
  WifiOff,
  AlertCircle,
} from 'lucide-react';
import { CatalogView } from './components/CatalogView';
import { DashboardView } from './components/DashboardView';
import { RegisterView } from './components/RegisterView';
import { SalesHistoryView } from './components/SalesHistoryView';
import { SettingsView } from './components/SettingsView';
import { useAppData } from './hooks/useAppData';
import { useNotificationScheduler } from './hooks/useNotificationScheduler';
import { useWakeLock } from './hooks/useWakeLock';
import { formatTimeHM, formatYen } from './utils/format';

type TabKey = 'register' | 'dashboard' | 'history' | 'catalog' | 'settings';

interface ToastState {
  id: number;
  message: string;
  variant: 'success' | 'info' | 'error';
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('register');
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const {
    ready,
    settings,
    secrets,
    products,
    bundles,
    sales,
    notificationState,
    summary,
    latestSale,
    actions,
  } = useAppData();

  const wakeLock = useWakeLock();
  const { isOnline } = useNotificationScheduler(settings.notifyEnabled);

  const productsById = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p])),
    [products],
  );

  const showToast = useCallback(
    (message: string, variant: 'success' | 'info' | 'error' = 'info') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), message, variant });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 2800);
    },
    [],
  );

  const tabs: { key: TabKey; label: string; icon: typeof Calculator }[] = [
    { key: 'register', label: 'レジ', icon: Calculator },
    { key: 'dashboard', label: 'ダッシュボード', icon: BarChart3 },
    { key: 'history', label: '履歴', icon: History },
    { key: 'catalog', label: '商品・セット', icon: Package },
    { key: 'settings', label: '設定・データ', icon: Settings },
  ];

  // Discreet Notification Status Indicator
  const notifyIndicator = useMemo(() => {
    if (!settings.notifyEnabled) {
      return {
        tone: 'text-slate-400 bg-slate-800/80 border-slate-700',
        icon: BellOff,
        label: '通知OFF',
      };
    }
    if (notificationState.pendingRetry) {
      return {
        tone: 'text-amber-200 bg-amber-950/90 border-amber-700',
        icon: Clock,
        label: '送信待ち',
      };
    }
    if (notificationState.lastError) {
      return {
        tone: 'text-rose-200 bg-rose-950/90 border-rose-700',
        icon: AlertCircle,
        label: '送信エラー',
      };
    }
    if (notificationState.lastNotifiedAt) {
      return {
        tone: 'text-emerald-200 bg-emerald-950/80 border-emerald-800',
        icon: Bell,
        label: `送信 ${formatTimeHM(notificationState.lastNotifiedAt)}`,
      };
    }
    return {
      tone: 'text-sky-200 bg-slate-800 border-slate-700',
      icon: Bell,
      label: '通知待機中',
    };
  }, [settings.notifyEnabled, notificationState]);

  const NotifyIcon = notifyIndicator.icon;

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900">
      {/* Sticky Compact Register Header */}
      <header className="safe-top sticky top-0 z-40 border-b border-slate-800 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
          {/* Left: Event Name & Live Mini KPI */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
                {settings.eventName}
              </div>
              <div className="flex items-center gap-2 text-[11px] tabular-nums text-slate-300">
                <span className="font-bold text-sky-300">{formatYen(summary.totalRevenueYen)}</span>
                <span className="text-slate-500">|</span>
                <span
                  className={
                    summary.recoveryRatePercent >= 100
                      ? 'font-bold text-emerald-400'
                      : 'text-slate-300'
                  }
                >
                  回収 {summary.recoveryRatePercent.toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          {/* Center: Main Navigation Tabs (iPad Landscape Inline) */}
          <nav className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 md:order-2 md:w-auto md:pb-0">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`tap-button inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors sm:text-sm ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  {tab.key === 'history' && sales.length > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                        isActive ? 'bg-indigo-500 text-white' : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {sales.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Utilities (Offline Badge, Discreet Notify Status, Screen Wake Lock Toggle) */}
          <div className="order-2 flex items-center gap-1.5 md:order-3">
            {!isOnline && (
              <span
                title="現在オフラインで動作中（すべてのローカル操作は利用可能です）"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-700 bg-amber-950/90 px-2 py-1.5 text-[11px] font-bold text-amber-200"
              >
                <WifiOff className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">オフライン</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              title={
                notificationState.lastError
                  ? `通知エラー: ${notificationState.lastError}`
                  : 'Discord通知ステータス（タップで設定へ）'
              }
              className={`tap-button inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${notifyIndicator.tone}`}
            >
              <NotifyIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{notifyIndicator.label}</span>
            </button>

            <button
              type="button"
              disabled={!wakeLock.supported}
              onClick={() => {
                void wakeLock.toggle().then(() => {
                  showToast(
                    !wakeLock.enabled
                      ? '画面常時オンを有効にしました'
                      : '画面常時オンを解除しました',
                    'info',
                  );
                });
              }}
              title={
                !wakeLock.supported
                  ? 'このブラウザは Screen Wake Lock API に非対応です'
                  : wakeLock.enabled
                    ? '画面常時オン（有効）— タップで解除'
                    : '画面常時オン（無効）— タップで有効化'
              }
              className={`tap-button inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                !wakeLock.supported
                  ? 'cursor-not-allowed border-slate-700 bg-slate-800/50 text-slate-500'
                  : wakeLock.enabled
                    ? wakeLock.active
                      ? 'border-emerald-500 bg-emerald-600 text-white shadow-sm'
                      : 'border-amber-500 bg-amber-600 text-white'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {wakeLock.enabled ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <SunDim className="h-3.5 w-3.5" />
              )}
              <span>画面常時オン</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="safe-bottom mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-4 sm:py-5">
        {!ready ? (
          <div className="flex h-64 items-center justify-center text-sm font-semibold text-slate-500">
            データを読み込んでいます...
          </div>
        ) : (
          <>
            {activeTab === 'register' && (
              <RegisterView
                summary={summary}
                latestSale={latestSale}
                recentSales={sales}
                productsById={productsById}
                onSellProduct={actions.recordProductSale}
                onSellBundle={actions.recordBundleSale}
                onUndoLatest={actions.undoLatestSale}
                onGoToCatalog={() => setActiveTab('catalog')}
                onNotifyToast={showToast}
              />
            )}

            {activeTab === 'dashboard' && (
              <DashboardView settings={settings} sales={sales} summary={summary} />
            )}

            {activeTab === 'history' && (
              <SalesHistoryView
                sales={sales}
                productsById={productsById}
                onDeleteSale={actions.deleteSale}
                onNotifyToast={showToast}
              />
            )}

            {activeTab === 'catalog' && (
              <CatalogView
                products={products}
                bundles={bundles}
                summary={summary}
                onSaveProduct={actions.saveProduct}
                onDeleteProduct={actions.deleteProduct}
                onMoveProduct={actions.moveProduct}
                onSaveBundle={actions.saveBundle}
                onDeleteBundle={actions.deleteBundle}
                onMoveBundle={actions.moveBundle}
                onNotifyToast={showToast}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                secrets={secrets}
                products={products}
                bundles={bundles}
                sales={sales}
                notificationState={notificationState}
                onUpdateSettings={actions.updateSettings}
                onUpdateSecrets={actions.updateSecrets}
                onNotifyToast={showToast}
              />
            )}
          </>
        )}
      </main>

      {/* Non-blocking Floating Toast */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
          <div
            key={toast.id}
            className={`rounded-2xl px-4 py-2.5 text-sm font-bold shadow-xl ${
              toast.variant === 'success'
                ? 'bg-emerald-600 text-white'
                : toast.variant === 'error'
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-900 text-white'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
