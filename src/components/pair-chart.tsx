'use client';

import { useEffect, useRef } from 'react';
import { createChart, type IChartApi, type UTCTimestamp } from 'lightweight-charts';
import type { PairSeries } from '@/lib/pair';

const GOLD = '#e2b656';
const GOLD_DOWN = '#c4844a';
const SILVER = '#9ec1ff';

export function PairChart({
  series,
  intraday,
}: {
  series: PairSeries;
  intraday: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const chart: IChartApi = createChart(element, {
      autoSize: true,
      layout: {
        background: { color: 'transparent' },
        textColor: '#93a0b0',
        fontFamily: 'IBM Plex Sans, Segoe UI, sans-serif',
      },
      grid: {
        vertLines: { color: '#222833' },
        horzLines: { color: '#222833' },
      },
      leftPriceScale: { visible: series.dualScale, borderColor: '#2c3440' },
      rightPriceScale: { borderColor: '#2c3440' },
      timeScale: { borderColor: '#2c3440', timeVisible: intraday, secondsVisible: false },
      crosshair: { vertLine: { color: '#4b5666' }, horzLine: { color: '#4b5666' } },
    });

    const compareScale = series.dualScale ? 'left' : 'right';
    if (series.baseCandles) {
      const candles = chart.addCandlestickSeries({
        priceScaleId: 'right',
        upColor: GOLD,
        downColor: GOLD_DOWN,
        borderUpColor: GOLD,
        borderDownColor: GOLD_DOWN,
        wickUpColor: GOLD,
        wickDownColor: GOLD_DOWN,
        priceLineVisible: false,
      });
      candles.setData(series.baseCandles.map((bar) => ({ ...bar, time: bar.time as UTCTimestamp })));
    }
    if (series.baseLine) {
      const line = chart.addLineSeries({
        priceScaleId: 'right',
        color: GOLD,
        lineWidth: 2,
        priceLineVisible: false,
      });
      line.setData(series.baseLine.map((point) => ({ time: point.time as UTCTimestamp, value: point.value })));
    }
    const compare = chart.addLineSeries({
      priceScaleId: compareScale,
      color: SILVER,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
    });
    compare.setData(series.compareLine.map((point) => ({ time: point.time as UTCTimestamp, value: point.value })));
    chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.08 } });
    if (series.dualScale) chart.priceScale('left').applyOptions({ scaleMargins: { top: 0.08, bottom: 0.08 } });
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [series, intraday]);

  return <div ref={ref} className="chart-box pair-chart" />;
}
