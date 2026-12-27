import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertOctagon,
  Bell,
  CalendarClock,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Save,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { resetEventDataInDb, restoreBackupToDb } from '../db/database';
import {
  parseAndValidateBackupJson,
  serializeBackupJson,
} from '../domain/backup';
import { describePeakPosition } from '../domain/forecast';
import { sendManualDiscordNotification } from '../services/discordNotifier';
import type {
  Bundle,
  EventSettings,
  NotificationState,
  Product,
  ProxySecrets,
  SaleRecord,
} from '../types/models';
import {
  datetimeLocalValueToIso,
  formatDateTimeJP,
  isoToDatetimeLocalValue,
} from '../utils/format';
import { SalesPaceChart } from './SalesPaceChart';

interface SettingsViewProps {
  settings: EventSettings;
  secrets: ProxySecrets;
  products: Product[];
  bundles: Bundle[];
  sales: SaleRecord[];
  notificationState: NotificationState;
  onUpdateSettings: (patch: Partial<Omit<EventSettings, 'id'>>) => Promise<void>;
  onUpdateSecrets: (patch: Partial<Omit<ProxySecrets, 'id'>>) => Promise<void>;
  onNotifyToast: (message: string, variant?: 'success' | 'info' | 'error') => void;
}

export function SettingsView({
  settings,
  secrets,
  products,
  bundles,
  sales,
  notificationState,
  onUpdateSettings,
  onUpdateSecrets,
  onNotifyToast,
}: SettingsViewProps) {
  // Event settings local form
  const [eventName, setEventName] = useState(settings.eventName);
  const [startLocal, setStartLocal] = useState(() => isoToDatetimeLocalValue(settings.startAt));
  const [endLocal, setEndLocal] = useState(() => isoToDatetimeLocalValue(settings.endAt));
  const [breakEven, setBreakEven] = useState(String(settings.breakEvenYen));
  const [forecastMax, setForecastMax] = useState(String(settings.forecastMaxYen));
  const [chartYMax, setChartYMax] = useState(String(settings.chartYMaxYen));
  const [peakPosition, setPeakPosition] = useState(settings.peakPosition);
  const [curveSteepness, setCurveSteepness] = useState(settings.curveSteepness);

  // Notification & Proxy form
  const [notifyEnabled, setNotifyEnabled] = useState(settings.notifyEnabled);
  const [notifyInterval, setNotifyInterval] = useState(String(settings.notifyIntervalMinutes));
  const [proxyUrl, setProxyUrl] = useState(secrets.proxyUrl);
  const [proxyToken, setProxyToken] = useState(secrets.proxyAuthToken);
  const [showToken, setShowToken] = useState(false);
  const [manualSending, setManualSending] = useState(false);

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    data: {
      settings: EventSettings;
      products: Product[];
      bundles: Bundle[];
      sales: SaleRecord[];
    };
  } | null>(null);

  // 2-Stage Reset Modal state
  const [resetStage, setResetStage] = useState<0 | 1 | 2>(0);
  const [resetIncludeSecrets, setResetIncludeSecrets] = useState(false);
  const [resetKeyword, setResetKeyword] = useState('');

  useEffect(() => {
    setEventName(settings.eventName);
    setStartLocal(isoToDatetimeLocalValue(settings.startAt));
    setEndLocal(isoToDatetimeLocalValue(settings.endAt));
    setBreakEven(String(settings.breakEvenYen));
    setForecastMax(String(settings.forecastMaxYen));
    setChartYMax(String(settings.chartYMaxYen));
    setPeakPosition(settings.peakPosition);
    setCurveSteepness(settings.curveSteepness);
    setNotifyEnabled(settings.notifyEnabled);
    setNotifyInterval(String(settings.notifyIntervalMinutes));
  }, [settings]);

  useEffect(() => {
    setProxyUrl(secrets.proxyUrl);
    setProxyToken(secrets.proxyAuthToken);
  }, [secrets]);

  const previewSettings: EventSettings = {
    ...settings,
    eventName: eventName || settings.eventName,
    startAt: datetimeLocalValueToIso(startLocal) ?? settings.startAt,
    endAt: datetimeLocalValueToIso(endLocal) ?? settings.endAt,
    breakEvenYen: Math.max(0, Number.parseInt(breakEven, 10) || 0),
    forecastMaxYen: Math.max(0, Number.parseInt(forecastMax, 10) || 0),
    chartYMaxYen: Math.max(1000, Number.parseInt(chartYMax, 10) || 1000),
    peakPosition,
    curveSteepness,
  };

  const handleSaveEventSettings = async () => {
    const startIso = datetimeLocalValueToIso(startLocal);
    const endIso = datetimeLocalValueToIso(endLocal);
    if (!startIso || !endIso) {
      onNotifyToast('開始日時と終了日時を正しく入力してください。', 'error');
      return;
    }
    if (Date.parse(endIso) <= Date.parse(startIso)) {
      onNotifyToast('終了日時は開始日時より後に設定してください。', 'error');
      return;
    }

    const breakEvenNum = Number.parseInt(breakEven, 10);
    const forecastMaxNum = Number.parseInt(forecastMax, 10);
    const chartYMaxNum = Number.parseInt(chartYMax, 10);

    if (!Number.isFinite(breakEvenNum) || breakEvenNum < 0) {
      onNotifyToast('損益分岐点は0以上の整数で入力してください。', 'error');
      return;
    }
    if (!Number.isFinite(forecastMaxNum) || forecastMaxNum < 0) {
      onNotifyToast('予測販売ペース最大値 M は0以上の整数で入力してください。', 'error');
      return;
    }
    if (!Number.isFinite(chartYMaxNum) || chartYMaxNum < 1000) {
      onNotifyToast('グラフY軸最大値は1,000円以上で入力してください。', 'error');
      return;
    }

    await onUpdateSettings({
      eventName: eventName.trim() || '同人誌即売会',
      startAt: startIso,
      endAt: endIso,
      breakEvenYen: breakEvenNum,
      forecastMaxYen: forecastMaxNum,
      chartYMaxYen: chartYMaxNum,
      peakPosition,
      curveSteepness,
    });
    onNotifyToast('イベント設定を保存しました。', 'success');
  };

  const handleSaveNotifySettings = async () => {
    const intervalNum = Number.parseInt(notifyInterval, 10);
    if (!Number.isFinite(intervalNum) || intervalNum < 1) {
      onNotifyToast('通知間隔は1分以上で入力してください。', 'error');
      return;
    }
    await Promise.all([
      onUpdateSettings({
        notifyEnabled,
        notifyIntervalMinutes: intervalNum,
      }),
      onUpdateSecrets({
        proxyUrl: proxyUrl.trim(),
        proxyAuthToken: proxyToken.trim(),
      }),
    ]);
    onNotifyToast('Discord通知・プロキシ設定を端末内に保存しました。', 'success');
  };

  const handleManualSend = async () => {
    if (manualSending) return;
    // Persist latest edits before sending
    await handleSaveNotifySettings();
    setManualSending(true);
    try {
      const res = await sendManualDiscordNotification();
      onNotifyToast(res.message, res.ok ? 'success' : 'error');
    } finally {
      setManualSending(false);
    }
  };

  const handleExportJson = () => {
    const jsonText = serializeBackupJson({
      settings,
      products,
      bundles,
      sales,
    });
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const safeName = (settings.eventName || 'event').replace(/[^\w\u3040-\u30ff\u4e00-\u9faf-]+/g, '_');
    const a = document.createElement('a');
    a.href = url;
    a.download = `comiket-sales_${safeName}_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotifyToast('JSONバックアップをダウンロードしました（機密設定は除外済）。', 'success');
  };

  const handleImportFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setPendingImport(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndValidateBackupJson(text);
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setPendingImport({ fileName: file.name, data: result.data });
    } catch {
      setImportError('ファイルの読み込みに失敗しました。');
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    await restoreBackupToDb(pendingImport.data);
    setPendingImport(null);
    setImportError(null);
    onNotifyToast('JSONバックアップを復元しました（プロキシ設定は保持されました）。', 'success');
  };

  const handleExecuteReset = async () => {
    if (resetKeyword !== 'RESET') return;
    await resetEventDataInDb(resetIncludeSecrets);
    setResetStage(0);
    setResetKeyword('');
    setResetIncludeSecrets(false);
    onNotifyToast(
      resetIncludeSecrets
        ? '全データとプロキシ設定を初期化しました。'
        : 'イベントデータを初期化しました（プロキシ設定は保持しました）。',
      'info',
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Event Settings & Forecast Curve */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <CalendarClock className="h-5 w-5 text-indigo-600" />
            イベント設定・予測カーブ調整
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">イベント名</label>
              <input
                type="text"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">開始日時</label>
                <input
                  type="datetime-local"
                  value={startLocal}
                  onChange={(e) => setStartLocal(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">終了日時</label>
                <input
                  type="datetime-local"
                  value={endLocal}
                  onChange={(e) => setEndLocal(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  損益分岐点（円）
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  value={breakEven}
                  onChange={(e) => setBreakEven(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  終了時予測売上 M（円）
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  value={forecastMax}
                  onChange={(e) => setForecastMax(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  グラフY軸最大値（円）
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1000}
                  step={5000}
                  value={chartYMax}
                  onChange={(e) => setChartYMax(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {/* t0 slider */}
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">販売ピーク位置 (t0)</span>
                <span className="font-semibold text-indigo-700">
                  {peakPosition.toFixed(2)} — {describePeakPosition(peakPosition)}
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={0.8}
                step={0.05}
                value={peakPosition}
                onChange={(e) => setPeakPosition(Number.parseFloat(e.target.value))}
                className="mt-2 w-full accent-indigo-600"
              />
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>0.2 前半寄り</span>
                <span>0.5 標準</span>
                <span>0.8 後半寄り</span>
              </div>
            </div>

            {/* k slider */}
            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">カーブのメリハリ係数 (k)</span>
                <span className="font-semibold text-indigo-700">{curveSteepness.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={2.0}
                max={12.0}
                step={0.5}
                value={curveSteepness}
                onChange={(e) => setCurveSteepness(Number.parseFloat(e.target.value))}
                className="mt-2 w-full accent-indigo-600"
              />
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>2.0 なだらか</span>
                <span>6.0 標準S字</span>
                <span>12.0 急峻</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSaveEventSettings()}
              className="tap-button inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700"
            >
              <Save className="h-4 w-4" />
              イベント設定を保存
            </button>
          </div>

          {/* Live Curve Preview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 lg:col-span-6">
            <div className="mb-2 text-xs font-bold text-slate-600">
              予測販売ペース・プレビュー（リアルタイム反映）
            </div>
            <SalesPaceChart
              settings={previewSettings}
              sales={sales}
              nowMs={Date.now()}
              heightClass="h-64"
            />
          </div>
        </div>
      </section>

      {/* 2. Discord Webhook Notification Settings */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Bell className="h-5 w-5 text-indigo-600" />
            Discord 定期通知設定（Cloudflare Workers プロキシ経由）
          </h2>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-800">
            <input
              type="checkbox"
              checked={notifyEnabled}
              onChange={(e) => setNotifyEnabled(e.target.checked)}
              className="h-5 w-5 rounded border-slate-300 accent-indigo-600"
            />
            定期通知を有効にする
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              中継プロキシURL（端末内のみ保存・JSONエクスポート除外）
            </label>
            <input
              type="url"
              value={proxyUrl}
              onChange={(e) => setProxyUrl(e.target.value)}
              placeholder="https://comiket-sales-discord-proxy.your-subdomain.workers.dev"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              認証トークン（PROXY_AUTH_TOKEN）
            </label>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={proxyToken}
                onChange={(e) => setProxyToken(e.target.value)}
                placeholder="プロキシの PROXY_AUTH_TOKEN を入力"
                autoComplete="off"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-10 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                title={showToken ? '隠す' : '表示する'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              通知間隔（分・初期値 60分）
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={notifyInterval}
                onChange={(e) => setNotifyInterval(e.target.value)}
                className="w-28 rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
              {[15, 30, 60, 120].map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => setNotifyInterval(String(min))}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                    Number.parseInt(notifyInterval, 10) === min
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {min === 60 ? '1時間' : min === 120 ? '2時間' : `${min}分`}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <div className="font-bold text-slate-700">送信ステータス</div>
            <div className="mt-1 space-y-0.5">
              <div>
                最終送信:{' '}
                <strong>
                  {notificationState.lastNotifiedAt
                    ? formatDateTimeJP(notificationState.lastNotifiedAt)
                    : '未送信'}
                </strong>
              </div>
              {notificationState.pendingRetry && (
                <div className="font-semibold text-amber-700">
                  送信保留中（リトライ {notificationState.retryCount}回目 / 次回:{' '}
                  {notificationState.nextRetryAt
                    ? formatDateTimeJP(notificationState.nextRetryAt)
                    : '通信復帰時'}
                  ）
                </div>
              )}
              {notificationState.lastError && (
                <div className="text-rose-600">直近エラー: {notificationState.lastError}</div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleSaveNotifySettings()}
            className="tap-button inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700"
          >
            <Save className="h-4 w-4" />
            通知設定を保存
          </button>

          <button
            type="button"
            disabled={manualSending}
            onClick={() => void handleManualSend()}
            className="tap-button inline-flex items-center gap-2 rounded-xl border border-indigo-300 bg-indigo-50 px-5 py-2.5 text-sm font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
          >
            {manualSending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            今すぐ手動で通知する
          </button>
        </div>
      </section>

      {/* 3. Data Management (Export / Import / 2-Stage Reset) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">データ管理（バックアップ・復元・初期化）</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            すべてのデータは端末内 IndexedDB にのみ保存されます。イベント前後のバックアップにJSONエクスポートをご利用ください。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Export */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">JSONエクスポート</h3>
              <p className="mt-1 text-xs text-slate-500">
                イベント設定・商品・セット割・販売履歴・通知間隔を保存します。
                <strong className="text-slate-700">
                  プロキシURL・認証トークンは安全のため自動的に除外されます。
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportJson}
              className="tap-button mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              JSONをダウンロード
            </button>
          </div>

          {/* Import */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">JSONインポート</h3>
              <p className="mt-1 text-xs text-slate-500">
                エクスポートしたJSONファイルからデータを復元します。端末に保存済みのプロキシURL・認証トークンは保持されます。
              </p>
              {importError && (
                <div className="mt-2 rounded-lg bg-rose-50 p-2.5 text-xs font-semibold text-rose-700">
                  {importError}
                </div>
              )}
              {pendingImport && (
                <div className="mt-2 space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-2.5 text-xs">
                  <div className="font-bold text-indigo-900">復元プレビュー: {pendingImport.fileName}</div>
                  <div className="text-indigo-800">
                    イベント: {pendingImport.data.settings.eventName} ／ 単品{' '}
                    {pendingImport.data.products.length}件 ／ セット{' '}
                    {pendingImport.data.bundles.length}件 ／ 履歴 {pendingImport.data.sales.length}件
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleConfirmImport()}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white"
                    >
                      上書き復元する
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingImport(null)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700"
                    >
                      キャンセル
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportFileSelected(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="tap-button mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
              >
                <Upload className="h-4 w-4" />
                JSONファイルを選択
              </button>
            </div>
          </div>

          {/* Reset */}
          <div className="flex flex-col justify-between rounded-xl border border-rose-200 bg-rose-50/40 p-4">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-rose-900">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                データ初期化（リセット）
              </h3>
              <p className="mt-1 text-xs text-rose-800/80">
                イベント終了後にデータを初期化します。誤操作防止のため2段階ロック（RESET入力）が必要です。
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setResetIncludeSecrets(false);
                setResetKeyword('');
                setResetStage(1);
              }}
              className="tap-button mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
            >
              <Trash2 className="h-4 w-4" />
              データを初期化する
            </button>
          </div>
        </div>
      </section>

      {/* 2-Stage Reset Confirmation Modal */}
      {resetStage > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            {resetStage === 1 ? (
              <>
                <div className="flex items-center gap-2 text-rose-600">
                  <AlertOctagon className="h-6 w-6" />
                  <h3 className="text-lg font-extrabold text-slate-900">
                    データ初期化の確認（第1段階）
                  </h3>
                </div>
                <p className="mt-3 text-sm text-slate-600">
                  以下のデータを端末内から完全に削除し、初期状態に戻します。
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">
                  <li>イベント設定（イベント名・日時・損益分岐点・予測パラメータ）</li>
                  <li>単品商品・セット割の登録データ</li>
                  <li>すべての販売履歴および通知送信履歴</li>
                </ul>

                <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                  初期化の前に「JSONエクスポート」でバックアップを保存しておくことを強く推奨します。
                </div>

                <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={resetIncludeSecrets}
                    onChange={(e) => setResetIncludeSecrets(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-rose-600"
                  />
                  <span>
                    <strong>プロキシ接続設定（URL・認証トークン）も一緒に削除する</strong>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      チェックしない場合（デフォルト）はプロキシ設定を残したままイベントデータのみ初期化します。
                    </span>
                  </span>
                </label>

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResetStage(0)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetStage(2)}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
                  >
                    次へ（最終確認）
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-rose-600">
                  <AlertOctagon className="h-6 w-6" />
                  <h3 className="text-lg font-extrabold text-slate-900">
                    最終確認（第2段階ロック）
                  </h3>
                </div>
                <p className="mt-3 text-sm text-slate-600">
                  この操作は取り消せません。実行するには半角大文字で{' '}
                  <code className="rounded bg-rose-100 px-1.5 py-0.5 font-mono font-bold text-rose-700">
                    RESET
                  </code>{' '}
                  と入力してください。
                </p>

                <input
                  type="text"
                  value={resetKeyword}
                  onChange={(e) => setResetKeyword(e.target.value)}
                  placeholder="RESET"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  className="mt-3 w-full rounded-xl border-2 border-slate-300 px-3 py-2.5 text-center font-mono text-base font-bold tracking-widest focus:border-rose-500 focus:outline-none"
                />

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResetKeyword('');
                      setResetStage(1);
                    }}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    戻る
                  </button>
                  <button
                    type="button"
                    disabled={resetKeyword !== 'RESET'}
                    onClick={() => void handleExecuteReset()}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    初期化を実行する
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
