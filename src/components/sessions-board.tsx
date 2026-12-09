'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { buildSessionChart, type SessionChart, type SessionRow } from '@/lib/sessions';

const GROUPS = ['Gold', 'US stocks', 'Indexes'];
const HOURS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];

export function SessionsBoard() {
  const [now, setNow] = useState<Date | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  const chart = buildSessionChart(now ?? new Date());
  const shown: SessionChart = now
    ? chart
    : { ...chart, nowMinutes: null, rows: chart.rows.map((row) => ({ ...row, active: false })) };

  useEffect(() => {
    const node = scroller.current;
    const minutes = shown.nowMinutes;
    if (scrolled.current || minutes == null || !node) return;
    const plot = node.querySelector('.sess-hours');
    if (!plot || plot.clientWidth === 0) return;
    const target = (minutes / 1440) * plot.clientWidth - node.clientWidth * 0.33;
    node.scrollLeft = Math.max(0, target);
    scrolled.current = true;
  }, [shown.nowMinutes]);
  const clock = now ? zoneClock(now, 'Europe/Prague') : null;
  const eet = now ? zoneClock(now, 'Europe/Helsinki') : null;
  const active = shown.rows.filter((row) => row.active);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Sessions</h1>
          <p className="muted" style={{ margin: '0.3rem 0 0' }}>
            {shown.live ? shown.dateLabel : `${shown.dateLabel} · next trading day`}. Gold, US stocks, and US indexes
            on one weekday. Czech time is the top axis. EET, one hour ahead, is the lower axis.
          </p>
        </div>
      </div>

      {shown.mismatch ? (
        <div className="banner">
          This week the US and Europe are on different daylight-saving settings, so New York hours are one hour earlier
          on Czech and EET clocks.
        </div>
      ) : null}

      <section className="panel sess">
        <div className="sess-status">
          {clock && eet ? (
            <p className="num">
              {clock} Czech · {eet} EET
            </p>
          ) : (
            <p className="muted">Loading the clock…</p>
          )}
          <div className="tags">
            {active.map((row) => (
              <span className="tag" key={row.id}>
                {row.group} · {row.label}
              </span>
            ))}
            {clock && active.length === 0 ? (
              <span className="tag">{shown.live ? 'Between sessions' : `Closed until ${shown.dateLabel}`}</span>
            ) : null}
          </div>
        </div>

        <div className="sess-scroll" ref={scroller}>
          <div className="sess-grid">
            <div className="sess-side sess-axis-label">
              <span>Czech</span>
              <span className="muted">EET</span>
            </div>
            <Axis chart={shown} />
            {GROUPS.map((group) => (
              <Fragment key={group}>
                <div className="sess-side sess-group kicker">{group}</div>
                <div className="sess-group-line" />
                {shown.rows
                  .filter((row) => row.group === group)
                  .map((row) => (
                    <Row key={row.id} row={row} chart={shown} />
                  ))}
              </Fragment>
            ))}
          </div>
        </div>

        <ul className="sess-marks">
          {shown.marks.map((mark) => (
            <li key={mark.id}>
              <span className="num">{mark.czech}</span>
              <span className="muted num"> · {mark.eet} EET</span>
              <span> {mark.label}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="ftmo-lead">
        Gold and index futures run from Monday 00:00 through Friday 23:00 Czech time (Monday 01:00 through Saturday
        00:00 EET). The gap at the end of Open and Futures is the nightly break. US stocks and cash indexes are Monday
        to Friday. Tokyo is one hour later on this clock in summer. London, New York, stocks, and index cash keep
        these times aside from about three weeks in March and late October, when the chart shows the earlier New York
        hours.
      </p>
    </>
  );
}

function Row({ row, chart }: { row: SessionRow; chart: SessionChart }) {
  return (
    <>
      <div className={row.active ? 'sess-side on' : 'sess-side'} title={row.hint}>
        <div className="sess-label">{row.label}</div>
        <div className="sess-time num">{row.czech}</div>
        <div className="sess-time num muted">EET {row.eet}</div>
      </div>
      <div className="sess-lane" title={`${row.hint} ${row.czech} Czech · ${row.eet} EET.`}>
        {row.spans.map((span) => (
          <i
            key={`${span.start}-${span.end}`}
            className={row.active ? `sess-bar ${row.tone} on` : `sess-bar ${row.tone}`}
            style={{ left: pct(span.start), width: pct(span.end - span.start) }}
          />
        ))}
        {chart.nowMinutes != null ? <i className="sess-now" style={{ left: pct(chart.nowMinutes) }} /> : null}
      </div>
    </>
  );
}

function Axis({ chart }: { chart: SessionChart }) {
  return (
    <div className="sess-hours">
      {HOURS.map((hour) => (
        <span key={hour} style={edge(hour)}>
          {pad(hour)}
        </span>
      ))}
      {HOURS.map((hour) => (
        <span className="eet" key={`eet-${hour}`} style={edge(hour)}>
          {pad(hour === 24 ? 1 : (hour + 1) % 24)}
        </span>
      ))}
      {chart.nowMinutes != null ? <i className="sess-now" style={{ left: pct(chart.nowMinutes) }} title="Now" /> : null}
    </div>
  );
}

function edge(hour: number): { left?: string | number; right?: number; transform?: string } {
  if (hour === 0) return { left: 0, transform: 'none' };
  if (hour === 24) return { right: 0, transform: 'none' };
  return { left: pct(hour * 60) };
}

function pct(minutes: number): string {
  return `${(minutes / 1440) * 100}%`;
}

function pad(hour: number): string {
  return String(hour).padStart(2, '0');
}

function zoneClock(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}
