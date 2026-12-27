import type { SaleRecord } from '../types/models';

export interface TimeSeriesPoint {
  x: number; // epoch ms
  y: number; // cumulative yen
}

/**
 * Basic sigmoid function:
 *   S(t) = 1 / (1 + exp(-k * (t - t0)))
 */
export function basicSigmoid(t: number, t0: number = 0.5, k: number = 6.0): number {
  return 1 / (1 + Math.exp(-k * (t - t0)));
}

/**
 * Endpoint-normalized logistic forecast curve:
 *   y(t) = M * (S(t) - S(0)) / (S(1) - S(0))
 *
 * Guarantees y(0) = 0 and y(1) = M exactly for t in [0, 1].
 */
export function forecastCumulativeYen(
  t: number,
  maxYen: number,
  t0: number = 0.5,
  k: number = 6.0,
): number {
  if (maxYen <= 0) return 0;
  if (t <= 0) return 0;
  if (t >= 1) return maxYen;

  const s0 = basicSigmoid(0, t0, k);
  const s1 = basicSigmoid(1, t0, k);
  const denom = s1 - s0;

  if (Math.abs(denom) < Number.EPSILON) {
    return maxYen * t;
  }

  const st = basicSigmoid(t, t0, k);
  return (maxYen * (st - s0)) / denom;
}

/**
 * Generates points for the forecast curve between startMs and endMs.
 */
export function generateForecastSeries(
  startMs: number,
  endMs: number,
  maxYen: number,
  t0: number = 0.5,
  k: number = 6.0,
  steps: number = 60,
): TimeSeriesPoint[] {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return [];
  }
  const safeSteps = Math.max(2, Math.floor(steps));
  const duration = endMs - startMs;
  const points: TimeSeriesPoint[] = [];

  for (let i = 0; i <= safeSteps; i++) {
    const t = i / safeSteps;
    points.push({
      x: startMs + duration * t,
      y: forecastCumulativeYen(t, maxYen, t0, k),
    });
  }

  return points;
}

/**
 * Builds the actual cumulative sales series from startMs up to min(nowMs, endMs).
 * Starts at (startMs, 0) (or pre-start sales if any occurred before startMs).
 */
export function buildActualSalesSeries(
  sales: SaleRecord[],
  startMs: number,
  endMs: number,
  nowMs: number,
): TimeSeriesPoint[] {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return [];
  }

  const effectiveEnd = Math.max(startMs, Math.min(nowMs, endMs));
  const sorted = [...sales].sort(
    (a, b) => new Date(a.soldAt).getTime() - new Date(b.soldAt).getTime(),
  );

  let cumulative = 0;
  const points: TimeSeriesPoint[] = [{ x: startMs, y: 0 }];

  for (const sale of sorted) {
    const saleMs = new Date(sale.soldAt).getTime();
    if (!Number.isFinite(saleMs)) continue;

    if (saleMs <= startMs) {
      cumulative += sale.priceYen;
      points[0] = { x: startMs, y: cumulative };
      continue;
    }

    if (saleMs > effectiveEnd) {
      // Include late sales after endMs only if event ended? Spec:
      // "開始時刻を0円とし、現在時刻（終了後は終了時刻）までの累計売上推移をプロット"
      // Clamp sales that occurred after endMs to endMs if nowMs >= endMs.
      if (nowMs >= endMs && saleMs <= nowMs) {
        cumulative += sale.priceYen;
        const last = points[points.length - 1];
        if (last.x === endMs) {
          last.y = cumulative;
        } else {
          points.push({ x: endMs, y: cumulative });
        }
      }
      continue;
    }

    cumulative += sale.priceYen;
    const last = points[points.length - 1];
    if (last.x === saleMs) {
      last.y = cumulative;
    } else {
      points.push({ x: saleMs, y: cumulative });
    }
  }

  const lastPoint = points[points.length - 1];
  if (lastPoint.x < effectiveEnd) {
    points.push({ x: effectiveEnd, y: cumulative });
  }

  return points;
}

export function describePeakPosition(t0: number): string {
  if (t0 < 0.35) return '前半寄り（開場直後ピーク）';
  if (t0 < 0.45) return 'やや前半寄り';
  if (t0 <= 0.55) return '標準（中盤ピーク）';
  if (t0 <= 0.65) return 'やや後半寄り';
  return '後半寄り（終盤ピーク）';
}
