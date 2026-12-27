import {
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  type ChartConfiguration,
  type Plugin,
} from 'chart.js';
import type { EventSettings, SaleRecord } from '../types/models';
import { buildActualSalesSeries, generateForecastSeries } from '../domain/forecast';
import { formatDateTimeJP, formatTimeHM, formatYen } from '../utils/format';

let isRegistered = false;

export function ensureChartJsRegistered(): void {
  if (isRegistered) return;
  Chart.register(
    LineController,
    LineElement,
    PointElement,
    LinearScale,
    Filler,
    Legend,
    Tooltip,
    Title,
  );
  isRegistered = true;
}

const whiteBackgroundPlugin: Plugin<'line'> = {
  id: 'customWhiteCanvasBackground',
  beforeDraw: (chart) => {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  },
};

export function createSalesPaceChartConfig(params: {
  settings: EventSettings;
  sales: SaleRecord[];
  nowMs: number;
  forExportImage?: boolean;
}): ChartConfiguration<'line', { x: number; y: number }[]> {
  const { settings, sales, nowMs, forExportImage = false } = params;

  const startMs = new Date(settings.startAt).getTime();
  const endMs = new Date(settings.endAt).getTime();
  const validRange = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;

  const forecastPoints = validRange
    ? generateForecastSeries(
        startMs,
        endMs,
        settings.forecastMaxYen,
        settings.peakPosition,
        settings.curveSteepness,
        80,
      )
    : [];

  const actualPoints = validRange
    ? buildActualSalesSeries(sales, startMs, endMs, nowMs)
    : [];

  const breakEvenPoints = validRange
    ? [
        { x: startMs, y: settings.breakEvenYen },
        { x: endMs, y: settings.breakEvenYen },
      ]
    : [];

  const totalRevenue = sales.reduce((acc, s) => acc + s.priceYen, 0);
  const recoveryPct =
    settings.breakEvenYen > 0 ? (totalRevenue / settings.breakEvenYen) * 100 : 0;

  const durationMs = validRange ? endMs - startMs : 3600_000;
  // Choose sensible tick step on X axis (30m, 60m, or 120m)
  const stepSize =
    durationMs <= 3 * 3600_000
      ? 30 * 60_000
      : durationMs <= 8 * 3600_000
        ? 60 * 60_000
        : 120 * 60_000;

  return {
    type: 'line',
    data: {
      datasets: [
        {
          label: '実績累計売上',
          data: actualPoints,
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37, 99, 235, 0.14)',
          borderWidth: forExportImage ? 4 : 3,
          pointRadius: actualPoints.length <= 2 ? 4 : 0,
          pointHoverRadius: 5,
          fill: true,
          tension: 0,
        },
        {
          label: '予測販売ペース',
          data: forecastPoints,
          borderColor: '#059669',
          backgroundColor: 'transparent',
          borderWidth: forExportImage ? 3.5 : 2.5,
          borderDash: [8, 5],
          pointRadius: 0,
          pointHoverRadius: 4,
          fill: false,
          tension: 0.2,
        },
        {
          label: `損益分岐点 (${formatYen(settings.breakEvenYen)})`,
          data: breakEvenPoints,
          borderColor: '#dc2626',
          backgroundColor: 'transparent',
          borderWidth: forExportImage ? 3 : 2,
          borderDash: [4, 4],
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: false,
          tension: 0,
        },
      ],
    },
    options: {
      responsive: !forExportImage,
      maintainAspectRatio: false,
      animation: forExportImage ? false : { duration: 250 },
      interaction: {
        mode: 'nearest',
        axis: 'x',
        intersect: false,
      },
      layout: {
        padding: forExportImage
          ? { top: 20, right: 32, bottom: 20, left: 16 }
          : { top: 8, right: 16, bottom: 4, left: 4 },
      },
      plugins: {
        title: {
          display: forExportImage,
          text: `${settings.eventName} 販売ペース (${formatDateTimeJP(nowMs)}) — 売上 ${formatYen(totalRevenue)} / 回収率 ${recoveryPct.toFixed(1)}%`,
          color: '#0f172a',
          font: {
            size: 20,
            weight: 'bold',
            family: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", sans-serif',
          },
          padding: { bottom: 16 },
        },
        legend: {
          display: true,
          position: 'top',
          labels: {
            color: '#1e293b',
            usePointStyle: true,
            boxWidth: 12,
            padding: forExportImage ? 20 : 14,
            font: {
              size: forExportImage ? 15 : 12,
              weight: 600,
              family: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", sans-serif',
            },
          },
        },
        tooltip: {
          enabled: !forExportImage,
          callbacks: {
            title: (items) => {
              const x = items[0]?.parsed?.x;
              return typeof x === 'number' ? formatTimeHM(x) : '';
            },
            label: (ctx) => {
              const y = ctx.parsed.y ?? 0;
              return `${ctx.dataset.label}: ${formatYen(y)}`;
            },
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          min: validRange ? startMs : 0,
          max: validRange ? endMs : 1,
          grid: {
            color: '#e2e8f0',
          },
          ticks: {
            stepSize,
            color: '#334155',
            font: {
              size: forExportImage ? 14 : 11,
              family: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", sans-serif',
            },
            callback: (val) => (typeof val === 'number' ? formatTimeHM(val) : ''),
          },
        },
        y: {
          type: 'linear',
          min: 0,
          max: Math.max(1000, settings.chartYMaxYen),
          grid: {
            color: '#e2e8f0',
          },
          ticks: {
            color: '#334155',
            font: {
              size: forExportImage ? 14 : 11,
              family: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", sans-serif',
            },
            callback: (val) => (typeof val === 'number' ? formatYen(val) : ''),
          },
        },
      },
    },
    plugins: forExportImage ? [whiteBackgroundPlugin] : [],
  };
}

/**
 * Renders the sales pace chart onto an offscreen canvas with a fixed high-contrast
 * light theme (white background) and exports it directly as a PNG Blob via toBlob().
 */
export async function renderSalesChartPngBlob(params: {
  settings: EventSettings;
  sales: SaleRecord[];
  nowMs?: number;
  width?: number;
  height?: number;
}): Promise<Blob> {
  ensureChartJsRegistered();

  const width = params.width ?? 1200;
  const height = params.height ?? 675;
  const nowMs = params.nowMs ?? Date.now();

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('オフスクリーンCanvasの2Dコンテキストを取得できませんでした。');
  }

  const config = createSalesPaceChartConfig({
    settings: params.settings,
    sales: params.sales,
    nowMs,
    forExportImage: true,
  });

  const chart = new Chart(ctx, config);
  chart.update('none');

  try {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error('グラフ画像のPNG変換に失敗しました。'));
          }
        },
        'image/png',
        1.0,
      );
    });
    return blob;
  } finally {
    chart.destroy();
  }
}
