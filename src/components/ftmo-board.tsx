'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import {
  TRIPLE_SWAP_DAY,
  annualSwapPercent,
  formatPerThousand,
  formatPoints,
  formatRate,
  type FtmoPayload,
  type FtmoRow,
} from '@/lib/ftmo';
import { formatAgo, formatPrice } from '@/lib/format';
import { InfoTip } from './info-tip';

const COMMISSION_TIP =
  'Round trip, as FTMO lists it on the symbols page. Half is charged when the trade opens and half when it closes. Dollars are per $1,000 of position.';

const SWAP_TIP =
  'Annual rate, so names compare. Point swaps are FTMO’s nightly quote, turned into a percent of the position with the latest watch price, then multiplied by 360. A percentage swap is already that annual rate; the platform charges it divided by 360 each night. Wednesday night is charged three times.';

const HOURS_TIP =
  'This week’s sessions from FTMO, shown in Czech time. On a Standard account or an Instant account, close before any break longer than 2 hours. Challenge, Verification, and Swing accounts may hold through it.';

function money(rate: { percent: number } | null, raw: number | null, swapType: string | null): string {
  if (rate) return `${formatRate(annualSwapPercent(rate.percent))} a year`;
  if (raw == null) return '—';
  if (swapType === 'percentage') return `${formatPoints(raw)}% a year`;
  return `${formatPoints(raw)} points`;
}

function night(rate: { percent: number } | null): string | null {
  if (!rate) return null;
  return `${formatRate(rate.percent)} a night`;
}

function triple(rate: { percent: number } | null, raw: number | null, swapType: string | null): string {
  if (rate) return `${TRIPLE_SWAP_DAY} ×3 · ${formatRate(rate.percent * 3)}`;
  if (raw == null) return TRIPLE_SWAP_DAY;
  if (swapType === 'percentage') return `${TRIPLE_SWAP_DAY} ×3 · ${formatPoints(raw)}% a year`;
  return `${TRIPLE_SWAP_DAY} ×3 · ${formatPoints(raw * 3)} points`;
}

function rawSwap(raw: number | null, swapType: string | null): string | null {
  if (raw == null || swapType !== 'points') return null;
  return `FTMO ${formatPoints(raw)} points`;
}

function Facts({ row }: { row: FtmoRow }) {
  if (!row.listed) {
    return <p className="ftmo-sub">Not listed on FTMO. There is no matching CFD.</p>;
  }
  return (
    <div className="ftmo-grid">
      <span className="k">Hours</span>
      <span>
        {row.hours.map((line) => (
          <span className="ftmo-sub" key={line} style={{ color: 'inherit' }}>
            {line}
          </span>
        ))}
        {row.breaks.map((line) => (
          <span className="ftmo-sub" key={line}>
            {line}
          </span>
        ))}
        {row.holding ? <span className="ftmo-sub">{row.holding}</span> : null}
      </span>
      <span className="k">Commission</span>
      <span>
        {row.commission ? (
          <>
            {formatRate(row.commission.percent)} round trip · {formatPerThousand(row.commission.perThousand)} / $1,000
            <span className="ftmo-sub">
              {formatRate(row.commission.percent / 2)} per side
              {row.commissionPerLot != null && row.lotNoun
                ? ` · ≈ ${formatPrice(row.commissionPerLot)} / ${row.lotNoun}`
                : ''}
            </span>
          </>
        ) : (
          '—'
        )}
      </span>
      <span className="k">Swap long</span>
      <span>
        {money(row.swapLong, row.swapLongRaw, row.swapType)}
        {night(row.swapLong) ? <span className="ftmo-sub">{night(row.swapLong)}</span> : null}
        <span className="ftmo-sub">{triple(row.swapLong, row.swapLongRaw, row.swapType)}</span>
        {rawSwap(row.swapLongRaw, row.swapType) ? <span className="ftmo-sub">{rawSwap(row.swapLongRaw, row.swapType)}</span> : null}
      </span>
      <span className="k">Swap short</span>
      <span>
        {money(row.swapShort, row.swapShortRaw, row.swapType)}
        {night(row.swapShort) ? <span className="ftmo-sub">{night(row.swapShort)}</span> : null}
        <span className="ftmo-sub">{triple(row.swapShort, row.swapShortRaw, row.swapType)}</span>
        {rawSwap(row.swapShortRaw, row.swapType) ? <span className="ftmo-sub">{rawSwap(row.swapShortRaw, row.swapType)}</span> : null}
      </span>
      <span className="k">Also</span>
      <span>
        {row.leverage}
        {row.marginPercent != null ? ` · margin ${formatRate(row.marginPercent).replace('−', '')}` : ''}
        <span className="ftmo-sub">
          {row.contract}
          {row.orderLimit ? ` · max ${row.orderLimit}` : ''}
        </span>
        {row.priceNote ? <span className="ftmo-sub">{row.priceNote}</span> : null}
        {row.inactive ? <span className="ftmo-sub">Inactive on FTMO.</span> : null}
      </span>
    </div>
  );
}

export function FtmoBoard() {
  const [payload, setPayload] = useState<FtmoPayload | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stop = false;
    api<FtmoPayload>('/api/ftmo')
      .then((next) => {
        if (!stop) setPayload(next);
      })
      .catch((err) => {
        if (!stop) setError(err instanceof Error ? err.message : 'Could not load FTMO symbols.');
      });
    return () => {
      stop = true;
    };
  }, []);

  const rows = payload?.rows ?? [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>FTMO</h1>
          <p className="ftmo-lead">
            The watch list, on the FTMO CFD each name actually trades. Hours are Czech time. Commission is a percent of
            the position and dollars per $1,000. Swap is an annual percent. Point swaps use the latest watch price.
            {payload?.updatedAt ? ` Specs ${formatAgo(payload.updatedAt)}.` : ''}
          </p>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}
      {payload?.error ? <div className="banner">{payload.error}</div> : null}

      {!payload && !error ? <p className="muted">Loading FTMO specs…</p> : null}

      {payload ? (
        <>
          <div className="panel table-scroll ftmo-table">
            <table className="data ftmo">
              <thead>
                <tr>
                  <th>Watch</th>
                  <th>FTMO</th>
                  <th>
                    Hours <InfoTip text={HOURS_TIP} />
                  </th>
                  <th>
                    Commission <InfoTip text={COMMISSION_TIP} />
                  </th>
                  <th>
                    Swap long <InfoTip text={SWAP_TIP} />
                  </th>
                  <th>Swap short</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.watchSymbol}>
                    <td>
                      <div className="sym num">{row.watchSymbol}</div>
                      <span className="ftmo-sub">{row.watchName}</span>
                      {row.price != null ? <span className="ftmo-sub num">{formatPrice(row.price)}</span> : null}
                    </td>
                    <td>
                      {row.listed && row.symbol ? (
                        <>
                          <a className="sym num" href={row.href ?? undefined} target="_blank" rel="noreferrer">
                            {row.symbol}
                          </a>
                          <span className="ftmo-sub">{row.assetClass}</span>
                          <span className="ftmo-sub">
                            {row.contract}
                            {row.marginPercent != null ? ` · margin ${row.marginPercent}%` : ''}
                          </span>
                          <span className="ftmo-sub">{row.leverage}</span>
                          {row.orderLimit ? <span className="ftmo-sub">max {row.orderLimit}</span> : null}
                          {row.priceNote ? <span className="ftmo-sub">{row.priceNote}</span> : null}
                          {row.holding ? <span className="tag">{row.holding}</span> : null}
                        </>
                      ) : (
                        <span className="muted">Not listed</span>
                      )}
                    </td>
                    <td>
                      {row.listed ? (
                        <>
                          {row.hours.map((line) => (
                            <span className="ftmo-line" key={line}>
                              {line}
                            </span>
                          ))}
                          {row.breaks.map((line) => (
                            <span className="ftmo-sub" key={line}>
                              {line}
                            </span>
                          ))}
                        </>
                      ) : (
                        <span className="muted">No FTMO equivalent.</span>
                      )}
                    </td>
                    <td>
                      {row.commission ? (
                        <>
                          <span className="num">{formatRate(row.commission.percent)}</span>
                          <span className="ftmo-sub num">{formatPerThousand(row.commission.perThousand)} / $1,000</span>
                          <span className="ftmo-sub">
                            {formatRate(row.commission.percent / 2)} per side
                            {row.commissionPerLot != null && row.lotNoun
                              ? ` · ≈ ${formatPrice(row.commissionPerLot)} / ${row.lotNoun}`
                              : ''}
                          </span>
                        </>
                      ) : row.listed ? (
                        '—'
                      ) : null}
                    </td>
                    <td>{row.listed ? <SwapCell rate={row.swapLong} raw={row.swapLongRaw} swapType={row.swapType} /> : null}</td>
                    <td>{row.listed ? <SwapCell rate={row.swapShort} raw={row.swapShortRaw} swapType={row.swapType} /> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel ftmo-cards">
            {rows.map((row) => (
              <article className="ftmo-card" key={row.watchSymbol}>
                <div className="row-between">
                  <div>
                    <div className="sym num">{row.watchSymbol}</div>
                    <span className="ftmo-sub">{row.watchName}</span>
                  </div>
                  {row.listed && row.symbol ? (
                    <a className="num" href={row.href ?? undefined} target="_blank" rel="noreferrer">
                      {row.symbol}
                    </a>
                  ) : (
                    <span className="muted">Not listed</span>
                  )}
                </div>
                <Facts row={row} />
              </article>
            ))}
          </div>

          <p className="ftmo-lead" style={{ marginTop: '0.9rem' }}>
            Hours are this week’s FTMO sessions in Czech time. A Standard or Instant account has to be flat before a
            break longer than 2 hours. Challenge, Verification, and Swing accounts can hold through it. Commission is
            the round trip FTMO lists, split half on open and half on close. Swap is an annual percent. Point swaps are
            FTMO’s nightly charge, scaled to the watch price and multiplied by 360. A percentage swap is the annual
            rate FTMO quotes, charged as that rate divided by 360 each night. Wednesday night is charged three times.
            FTMO’s feed does not include that weekday, so the triple day follows their own swap note. Spreads are
            variable and are not
            published. Holiday hours and maintenance can differ from the week shown here.
          </p>
        </>
      ) : null}
    </>
  );
}

function SwapCell({
  rate,
  raw,
  swapType,
}: {
  rate: { percent: number } | null;
  raw: number | null;
  swapType: string | null;
}) {
  return (
    <>
      <span className="num">{money(rate, raw, swapType)}</span>
      {night(rate) ? <span className="ftmo-sub">{night(rate)}</span> : null}
      <span className="ftmo-sub">{triple(rate, raw, swapType)}</span>
      {rawSwap(raw, swapType) ? <span className="ftmo-sub">{rawSwap(raw, swapType)}</span> : null}
    </>
  );
}
