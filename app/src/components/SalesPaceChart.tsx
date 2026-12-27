import { useEffect, useRef } from 'react';
import { Chart } from 'chart.js';
import type { EventSettings, SaleRecord } from '../types/models';
import { createSalesPaceChartConfig, ensureChartJsRegistered } from '../services/chartExport';

interface SalesPaceChartProps {
  settings: EventSettings;
  sales: SaleRecord[];
  nowMs: number;
  heightClass?: string;
}

export function SalesPaceChart({
  settings,
  sales,
  nowMs,
  heightClass = 'h-72 sm:h-80 lg:h-96',
}: SalesPaceChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'line', { x: number; y: number }[]> | null>(null);

  useEffect(() => {
    ensureChartJsRegistered();
    const canvas = canvasRef.current;
    if (!canvas) return;

    const config = createSalesPaceChartConfig({
      settings,
      sales,
      nowMs,
      forExportImage: false,
    });

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    chartRef.current = new Chart(canvas, config);

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [settings, sales, nowMs]);

  return (
    <div className={`relative w-full ${heightClass}`}>
      <canvas ref={canvasRef} />
    </div>
  );
}
