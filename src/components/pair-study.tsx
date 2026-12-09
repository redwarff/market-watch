'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { PairIdea } from '@/lib/ideas';
import {
  alignBars,
  NORM_MODES,
  pairReport,
  presentPair,
  STUDY_INTERVALS,
  STUDY_RANGES,
  type NormMode,
  type PairReport,
  type StudyInterval,
  type StudyRange,
} from '@/lib/pair';
import type { CandleBar } from '@/lib/types';
import { InfoTip } from './info-tip';
import { PairChart } from './pair-chart';

type Payload = {
  base: { symbol: string; bars: CandleBar[]; source: 'spot' | 'yahoo' };
  compare: { symbol: string; bars: CandleBar[]; source: 'spot' | 'yahoo' };
  interval: StudyInterval;
  range: StudyRange;
  truncated: boolean;
};

const INTERVAL_NAME: Record<StudyInterval, string> = {
  '15m': '15-minute',
  '1h': 'hourly',
  '4h': '4-hour',
  '1d': 'daily',
};

function signed(value: number, digits = 2): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatNumber(Math.abs(value), digits)}`;
}

function barsText(value: number, interval: StudyInterval): string {
  const digits = value >= 10 ? 0 : 1;
  const rounded = Number.isInteger(value) ? formatNumber(value, 0) : formatNumber(value, digits);
  return `${rounded} ${INTERVAL_NAME[interval]} ${Math.abs(value) === 1 ? 'bar' : 'bars'}`;
}

function sourceLabel(source: 'spot' | 'yahoo'): string {
  return source === 'spot' ? 'spot feed' : 'Yahoo';
}

function spanLabel(times: number[], interval: StudyInterval): string {
  const daily = interval === '1d';
  const fmt = new Intl.DateTimeFormat('en-GB', daily
    ? { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }
    : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  return `${fmt.format(times[0] * 1000)} – ${fmt.format(times[times.length - 1] * 1000)} UTC`;
}

export function PairStudy({ idea }: { idea: PairIdea }) {
  const [baseInput, setBaseInput] = useState(idea.base);
  const [compareInput, setCompareInput] = useState(idea.compare);
  const [base, setBase] = useState(idea.base);
  const [compare, setCompare] = useState(idea.compare);
  const [range, setRange] = useState<StudyRange>('1y');
  const [interval, setInterval] = useState<StudyInterval>('1d');
  const [mode, setMode] = useState<NormMode>('zscore');
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let stop = false;
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ base, compare, interval, range });
    api<Payload>(`/api/ideas/pair?${query}`)
      .then((next) => {
        if (!stop) setPayload(next);
      })
      .catch((err: unknown) => {
        if (!stop) {
          setPayload(null);
          setError(err instanceof Error ? err.message : 'Could not load that pair.');
        }
      })
      .finally(() => {
        if (!stop) setLoading(false);
      });
    return () => {
      stop = true;
    };
  }, [base, compare, interval, range]);

  const aligned = useMemo(
    () => (payload ? alignBars(payload.base.bars, payload.compare.bars) : []),
    [payload],
  );
  const report = useMemo(() => (aligned.length ? pairReport(aligned) : null), [aligned]);
  const series = useMemo(() => (aligned.length ? presentPair(aligned, mode) : null), [aligned, mode]);
  const modeText = NORM_MODES.find((item) => item.id === mode)?.text ?? '';
  const baseSymbol = payload?.base.symbol ?? base;
  const compareSymbol = payload?.compare.symbol ?? compare;

  return (
    <>
      <div className="page-head">
        <div>
          <Link href="/ideas" className="muted">
            Ideas
          </Link>
          <h1 style={{ margin: '0.2rem 0 0' }}>{idea.title}</h1>
          <p className="muted" style={{ margin: '0.35rem 0 0', maxWidth: '46rem' }}>
            {idea.summary}
          </p>
        </div>
      </div>

      <form
        className="pair-controls"
        onSubmit={(event) => {
          event.preventDefault();
          setBase(baseInput.trim().toUpperCase());
          setCompare(compareInput.trim().toUpperCase());
        }}
      >
        <label>
          Base
          <input className="field" value={baseInput} onChange={(event) => setBaseInput(event.target.value)} aria-label="Base symbol" />
        </label>
        <label>
          Compare
          <input className="field" value={compareInput} onChange={(event) => setCompareInput(event.target.value)} aria-label="Compare symbol" />
        </label>
        <button className="btn" type="submit" disabled={loading}>
          Update
        </button>
      </form>

      <div className="pair-tools">
        <div className="range" role="group" aria-label="Date range">
          {STUDY_RANGES.map((item) => (
            <button key={item.id} className="btn" type="button" aria-pressed={range === item.id} onClick={() => setRange(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="range" role="group" aria-label="Candle size">
          {STUDY_INTERVALS.map((item) => (
            <button key={item.id} className="btn" type="button" aria-pressed={interval === item.id} onClick={() => setInterval(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="range" role="group" aria-label="Scale" style={{ marginTop: '0.7rem' }}>
        {NORM_MODES.map((item) => (
          <button key={item.id} className="btn" type="button" aria-pressed={mode === item.id} onClick={() => setMode(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <p className="muted" style={{ margin: '0.55rem 0 0.9rem', maxWidth: '46rem' }}>{modeText}</p>

      {error ? <p className="error">{error}</p> : null}
      {loading && !payload ? <p className="muted">Loading {baseSymbol} and {compareSymbol}…</p> : null}

      {payload && aligned.length > 1 && series ? (
        <>
          <div className="pair-legend">
            <span><i className="swatch gold" /> {baseSymbol}{series.dualScale ? ' · right axis' : ''}</span>
            <span><i className="swatch silver" /> {compareSymbol}{series.dualScale ? ' · left axis' : ''}</span>
            <span className="muted">
              {aligned.length} bars · {spanLabel(aligned.map((row) => row.time), interval)}
            </span>
          </div>
          <div className="panel" style={{ padding: '0.4rem 0.2rem 0.2rem' }}>
            <PairChart series={series} intraday={interval !== '1d'} />
          </div>
          <p className="muted" style={{ margin: '0.55rem 0 0' }}>
            {baseSymbol} from the {sourceLabel(payload.base.source)}, {compareSymbol} from the {sourceLabel(payload.compare.source)}.
            {payload.truncated
              ? ` This candle size only keeps a short window on the free feed, so the chart is shorter than the range you picked.`
              : ''}
          </p>
          {report ? <Report report={report} base={baseSymbol} compare={compareSymbol} interval={interval} /> : null}
        </>
      ) : null}
      {payload && !loading && aligned.length < 2 && !error ? (
        <p className="error">Those symbols do not share enough bars to compare.</p>
      ) : null}
    </>
  );
}

function Report({
  report,
  base,
  compare,
  interval,
}: {
  report: PairReport;
  base: string;
  compare: string;
  interval: StudyInterval;
}) {
  const metal = base === 'XAUUSD' && compare === 'XAGUSD';
  const cards: { label: string; value: string; note: string; tip: string }[] = [
    {
      label: 'Return correlation',
      value: report.correlation == null ? '—' : formatNumber(report.correlation, 2),
      note: report.correlation == null ? 'Needs more bars.' : correlationReading(report.correlation),
      tip: 'Pearson correlation of the bar-to-bar log returns over this whole window. It runs from −1 to +1. Near +1, the bars tend to rise and fall together. Near 0, one bar’s move says little about the other. Near −1, they tend to move in opposite directions. This uses the changes, not the price levels. Two prices can both trend up and look related even when the day-to-day moves are not.',
    },
    {
      label: 'Recent correlation',
      value: report.recentCorrelation == null ? '—' : formatNumber(report.recentCorrelation, 2),
      note: report.recentWindow ? `Last ${report.recentWindow} bars` : 'Needs at least 20 bars.',
      tip: 'The same return correlation, measured only on the last 20 bars. Compare it with the full-window number. A much lower recent number means the link has loosened lately. A much higher one means they have been moving together more than they usually do in this window.',
    },
    {
      label: `Beta of ${compare}`,
      value: report.beta == null ? '—' : formatNumber(report.beta, 2),
      note: report.beta == null ? 'Needs more bars.' : `When ${base} moves 1% in a bar, ${compare} typically moves ${formatNumber(report.beta, 2)}%.`,
      tip: `How many percent ${compare} typically moves when ${base} moves 1% in a bar. It is the slope of a line fitted through the bar returns, with ${base} on the horizontal axis. Beta is the usual size of the move. Correlation is whether the moves happen together. A high beta with a low correlation means the swings are large but not reliable.`,
    },
    {
      label: 'Typical bar move',
      value: report.volRatio == null ? '—' : `${formatNumber(report.volRatio, 2)}×`,
      note: report.baseVol == null || report.compareVol == null
        ? 'Needs more bars.'
        : `${base} ${formatNumber(report.baseVol * 100, 2)}% · ${compare} ${formatNumber(report.compareVol * 100, 2)}%`,
      tip: `The size of a usual bar, as the standard deviation of log returns. The big number is ${compare} divided by ${base}. Above 1, ${compare} is the more violent series. That is why a raw price chart is hard to compare: the wilder symbol fills the picture. Indexed view keeps those bigger percentage moves. Z-score and vol-matched shrink them so you can see the path.`,
    },
    {
      label: `${base} / ${compare}`,
      value: report.ratioLast == null ? '—' : formatNumber(report.ratioLast, 2),
      note: report.ratioZ == null || report.ratioMean == null
        ? 'The ratio does not vary in this window.'
        : `z ${signed(report.ratioZ)} · average ${formatNumber(report.ratioMean, 2)}. ${ratioReading(report.ratioZ, base, compare)}`,
      tip: `The ${base} price divided by the ${compare} price.${metal ? ' For gold and silver this is the gold/silver ratio: how many ounces of silver buy one ounce of gold.' : ''} The z-score says where the latest ratio sits in this window. Zero is the average. Above +1, ${base} is rich relative to ${compare} for this window. Below −1, it is cheap. A stretch can close if the ratio comes back, but this window does not prove that it will.`,
    },
    {
      label: 'Performance gap',
      value: report.indexGap == null ? '—' : signed(report.indexGap),
      note: report.indexGap == null ? 'Needs more bars.' : performanceReading(report.indexGap, base, compare),
      tip: `Each series is rebased to 100 at the first bar. The gap is ${base} minus ${compare} at the last bar. A gap of +5 means ${base} has gained 5 percentage points more than ${compare} since the start of the window. It describes the whole window, not the last few bars.`,
    },
    {
      label: 'Path gap',
      value: report.pathGap == null ? '—' : signed(report.pathGap),
      note: report.pathGap == null ? 'One series is flat, so it has no z-score.' : pathReading(report.pathGap, base, compare),
      tip: `Each series is measured in its own standard deviations from its own average. The gap is the ${base} z-score minus the ${compare} z-score on the last bar. Near zero, they are in a similar part of their own ranges. A large gap means one has run ahead even after the wilder series is given a smaller ruler. This is the gap the z-score chart is drawing.`,
    },
    {
      label: 'Divergence spells',
      value: report.divergence ? String(report.divergence.spells) : '—',
      note: divergenceNote(report, interval),
      tip: `A bar counts as apart when the two z-scores differ by more than 1. A spell is a run of those bars. A spell comes back when a later bar pulls the gap back inside 1. The median is the middle length of the spells that did come back. The share is how much of the window was apart. An open spell has not come back by the last bar. Lengths are in ${INTERVAL_NAME[interval]} bars.`,
    },
    {
      label: 'Half-life',
      value: halfLifeValue(report),
      note: halfLifeNote(report, interval),
      tip: `Fitted to the log of the ${base}/${compare} ratio. Each bar, the fit asks how much of the gap from the balance the ratio tends to give back. The half-life is how many bars it takes to close half of a typical gap, if that same pull continues. A short half-life means stretches have been closing quickly in this window. No pullback means the ratio was drifting, not snapping back, so a far z-score is not something this window has been reverting. A half-life longer than the window is only a weak hint.`,
    },
  ];

  return (
    <section style={{ marginTop: '1.2rem' }}>
      <h2 style={{ margin: '0 0 0.7rem', fontSize: '1.05rem' }}>This window</h2>
      <div className="stat-grid">
        {cards.map((card) => (
          <article key={card.label} className="panel stat">
            <div className="stat-label">
              <span>{card.label}</span>
              <InfoTip text={card.tip} />
            </div>
            <p className="stat-value num">{card.value}</p>
            <p className="stat-note">{card.note}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function correlationReading(value: number): string {
  const size = Math.abs(value);
  if (size >= 0.8) return value >= 0 ? 'Bars move together tightly.' : 'Bars move opposite, tightly.';
  if (size >= 0.5) return value >= 0 ? 'Bars usually move together.' : 'Bars usually move opposite.';
  if (size >= 0.2) return 'A loose link between the bars.';
  return 'No steady link between the bars.';
}

function ratioReading(z: number, base: string, compare: string): string {
  const size = Math.abs(z);
  if (size < 0.5) return 'Close to the usual mix for this window.';
  if (size < 1) return 'A normal departure from the usual mix.';
  if (size < 2) return z > 0 ? `${base} is stretched rich versus ${compare}.` : `${base} is stretched cheap versus ${compare}.`;
  return z > 0 ? `${base} is far rich versus ${compare}.` : `${base} is far cheap versus ${compare}.`;
}

function performanceReading(gap: number, base: string, compare: string): string {
  if (Math.abs(gap) < 1) return 'Almost the same percentage path.';
  return gap > 0
    ? `${base} is ahead since the first bar.`
    : `${compare} is ahead since the first bar.`;
}

function pathReading(gap: number, base: string, compare: string): string {
  if (Math.abs(gap) < 0.5) return 'In a similar part of their own ranges.';
  if (Math.abs(gap) < 1) return 'A modest difference in where they sit.';
  return gap > 0
    ? `${base} sits higher in its own range.`
    : `${compare} sits higher in its own range.`;
}

function divergenceNote(report: PairReport, interval: StudyInterval): string {
  const stats = report.divergence;
  if (!stats) return 'Needs a series that actually varies.';
  const share = `${formatNumber(stats.share * 100, 0)}% of bars apart.`;
  const back = stats.medianBars == null ? 'None of the spells have come back yet.' : `Came back in a median of ${barsText(stats.medianBars, interval)}.`;
  const open = stats.open ? ` Open now for ${barsText(stats.openBars, interval)}.` : ' Not apart on the last bar.';
  return `${share} ${back}${open}`;
}

function halfLifeValue(report: PairReport): string {
  const life = report.halfLife;
  if (!life) return '—';
  if (life.bars == null) return life.phi >= 0 ? 'None' : '< 1';
  return formatNumber(life.bars, life.bars >= 10 ? 0 : 1);
}

function halfLifeNote(report: PairReport, interval: StudyInterval): string {
  const life = report.halfLife;
  if (!life) return 'Needs at least 30 bars.';
  if (life.bars == null && life.phi >= 0) return 'The ratio is not pulling back in this window.';
  if (life.bars == null) return 'It has been closing inside a single bar.';
  if (life.bars > report.bars) return `${barsText(life.bars, interval)}. Longer than this window, so treat it as a weak hint.`;
  return `${barsText(life.bars, interval)} to close half of a typical gap.`;
}
