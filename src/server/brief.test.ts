import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Catalyst } from '@/lib/types';
import { canonicalUrl, composeTickerAgenda, pairGlobalBriefs, pairSymbolBriefs, parseBrief, prepareBrief, selectSessionCatalysts, selectSessionLead, selectTickerCatalysts, selectWatchCatalysts } from './brief';

const today = '2026-12-09';

function upcoming(overrides: Record<string, unknown> = {}) {
  return {
    symbol: 'nvda',
    url: 'https://www.sec.gov/Archives/example',
    title: '10-Q filing due',
    kind: 'filing',
    status: 'upcoming',
    date: '2026-12-09',
    source: 'SEC',
    fact: 'The quarterly report is due today.',
    impact: 'high',
    scenarios: [
      { result: 'Files clean', pricing: 'A small relief bid.' },
      { result: 'Misses the deadline', pricing: 'Often gaps down.' },
    ],
    ...overrides,
  };
}

function stored(overrides: Partial<Catalyst> = {}): Catalyst {
  return {
    id: '1',
    tickerId: 't',
    title: '10-Q filing due',
    kind: 'filing',
    status: 'upcoming',
    date: '2026-12-09',
    source: 'SEC',
    url: 'https://www.sec.gov/Archives/example',
    fact: 'The quarterly report is due today.',
    impact: 'high',
    scenarios: [],
    links: [],
    match: '',
    briefedAt: 0,
    ...overrides,
  };
}

test('an upcoming item needs two results and a real date', () => {
  assert.throws(() => parseBrief({ items: [upcoming({ scenarios: [{ result: 'Files clean', pricing: 'Relief.' }] })] }), /two to four/);
  assert.throws(() => parseBrief({ items: [upcoming({ date: '2026-02-31' })] }), /YYYY-MM-DD/);
  assert.throws(() => parseBrief({ items: [upcoming({ url: 'note://local' })] }), /http/);
});

test('tracking parameters do not create a second row', () => {
  const payload = parseBrief({
    items: [
      upcoming({ fact: 'First read.', url: 'https://WWW.sec.gov/Archives/example/?utm_source=news' }),
      upcoming({ fact: 'Updated read.', url: 'https://www.sec.gov/Archives/example' }),
    ],
  });
  const prepared = prepareBrief(payload, ['NVDA']);
  assert.equal(prepared.items.length, 1);
  assert.equal(prepared.items[0].fact, 'Updated read.');
  assert.equal(prepared.items[0].symbol, 'NVDA');
  assert.equal(canonicalUrl('https://WWW.sec.gov/Archives/example/?utm_source=news'), 'https://www.sec.gov/Archives/example');
});

test('unknown symbols are skipped and a checked symbol is briefed with no new items', () => {
  const payload = parseBrief({ checked: ['AAPL', 'NOPE'], items: [upcoming({ symbol: 'MSFT' })] });
  const prepared = prepareBrief(payload, ['NVDA', 'AAPL']);
  assert.deepEqual(prepared.items, []);
  assert.deepEqual(prepared.briefed, ['AAPL']);
  assert.deepEqual(prepared.skipped, ['MSFT', 'NOPE']);
});

test('a finished event can stand without scenarios', () => {
  const payload = parseBrief({
    items: [upcoming({ status: 'happened', scenarios: [], date: '2026-12-08' })],
  });
  assert.equal(payload.items[0].scenarios.length, 0);
});

test('the watch lists upcoming news, including an undated one, and a fresh report', () => {
  const chips = selectWatchCatalysts(
    [
      stored({ id: 'due', date: today }),
      stored({ id: 'later', title: 'Investor day', date: '2027-02-01' }),
      stored({ id: 'open', title: 'NDA filing', date: '' }),
      stored({ id: 'fresh', title: 'DOJ indictment', status: 'happened', date: '2026-12-08' }),
      stored({ id: 'old', title: 'Old case', status: 'happened', date: '2026-11-01' }),
      stored({ id: 'distant', title: 'Far conference', date: '2027-08-01' }),
    ],
    today,
  );
  assert.deepEqual(
    chips.map((chip) => chip.text),
    ['10-Q filing due today', 'Investor day Feb 1', 'NDA filing', 'DOJ indictment'],
  );
  assert.equal(chips[0].urgent, true);
  assert.equal(chips[1].urgent, false);
});

test('a global brief lands on the headline release, not the core print', () => {
  assert.throws(
    () =>
      parseBrief({
        items: [],
        global: [
          {
            url: 'https://www.bls.gov/schedule/news_release/cpi.htm',
            title: 'November CPI',
            status: 'upcoming',
            date: '2026-12-10',
            source: 'BLS',
            fact: 'The November CPI prints Thursday.',
            impact: 'high',
            scenarios: [{ result: 'Hot', pricing: 'Yields rise.' }],
          },
        ],
      }),
    /two to four/,
  );
  const pairs = pairGlobalBriefs(
    [
      { id: 'core', name: 'Core CPI', day: '2026-12-10' },
      { id: 'cpi', name: 'CPI (Consumer Price Index)', day: '2026-12-10' },
      { id: 'fed', name: 'FOMC Rate Decision', day: '2026-12-09' },
    ],
    [{ id: 'g1', date: '2026-12-10', match: 'CPI' }],
  );
  assert.deepEqual(pairs, [{ eventId: 'cpi', briefId: 'g1' }]);
});

test('two releases on the same schedule page both stay', () => {
  const payload = parseBrief({
    items: [],
    global: [
      {
        url: 'https://www.bls.gov/schedule/news_release/cpi.htm',
        title: 'November CPI',
        status: 'upcoming',
        date: '2026-12-10',
        match: 'CPI',
        source: 'BLS',
        fact: 'November prints December 10.',
        impact: 'high',
        scenarios: [
          { result: 'Hot', pricing: 'Yields rise.' },
          { result: 'Cool', pricing: 'Yields fall.' },
        ],
      },
      {
        url: 'https://www.bls.gov/schedule/news_release/cpi.htm',
        title: 'December CPI',
        status: 'upcoming',
        date: '2027-01-13',
        match: 'CPI',
        source: 'BLS',
        fact: 'December prints January 13.',
        impact: 'high',
        scenarios: [
          { result: 'Hot', pricing: 'Yields rise.' },
          { result: 'Cool', pricing: 'Yields fall.' },
        ],
      },
    ],
  });
  const prepared = prepareBrief(payload, []);
  assert.deepEqual(
    prepared.global?.map((item) => item.title),
    ['November CPI', 'December CPI'],
  );
  assert.equal(prepared.global?.[0].url, 'https://www.bls.gov/schedule/news_release/cpi.htm');
});

test('an earnings brief replaces that date and is not listed twice', () => {
  const pairs = pairSymbolBriefs(
    [
      { id: 'ex', date: '2026-12-23', title: 'Ex-dividend' },
      { id: 'pay', date: '2026-12-23', title: 'Dividend pay' },
    ],
    [{ id: 'b1', date: '2026-12-23', match: 'Dividend' }],
  );
  assert.deepEqual(pairs, [{ dateId: 'pay', briefId: 'b1' }]);
  const agenda = composeTickerAgenda(
    [
      {
        id: 'earn',
        kind: 'earnings',
        date: '2027-02-23',
        when: 'after_close',
        estimated: false,
        detail: 'EPS est. 2.94',
        title: 'Earnings',
        timing: 'After the close',
        days: 76,
        about: 'Generic.',
        affects: 'Generic move.',
        report: null,
      },
    ],
    [
      {
        id: 'b',
        title: 'Q4 earnings',
        kind: 'guidance',
        status: 'upcoming',
        date: '2027-02-23',
        source: 'Company',
        url: 'https://example.test/ir',
        fact: 'The call is after the close.',
        impact: 'high',
        scenarios: [],
        links: [{ label: 'Replay', url: 'https://example.test/replay' }],
        match: 'Earnings',
        timing: 'In 76 days',
      },
      {
        id: 'other',
        title: 'Filing',
        kind: 'filing',
        status: 'upcoming',
        date: '',
        source: 'SEC',
        url: 'https://example.test/sec',
        fact: 'A filing is due.',
        impact: 'med',
        scenarios: [],
        links: [],
        match: '',
        timing: '',
      },
    ],
  );
  assert.equal(agenda.length, 2);
  const earnings = agenda.find((item) => item.title === 'Earnings');
  const filing = agenda.find((item) => item.title === 'Filing');
  assert.equal(earnings?.brief?.fact, 'The call is after the close.');
  assert.equal(earnings?.about, '');
  assert.equal(filing?.news, true);
});

test('the ticker keeps upcoming events ahead of older news', () => {
  const items = selectTickerCatalysts(
    [
      stored({ id: 'old', title: 'Old case', status: 'happened', date: '2026-11-01' }),
      stored({ id: 'later', title: 'Investor day', date: '2027-02-01' }),
      stored({ id: 'due', date: today }),
    ],
    today,
  );
  assert.deepEqual(
    items.map((item) => item.title),
    ['10-Q filing due', 'Investor day', 'Old case'],
  );
  assert.equal(items[0].timing, 'Today');
  assert.equal(items[1].timing, 'In 54 days');
});

test('the session sheet keeps today, the next week, and open stories from the last three sessions', () => {
  const day = '2026-12-10';
  const items = selectSessionCatalysts(
    [
      named({ id: 'today-med', title: 'Court ruling', impact: 'med', status: 'happened', date: day }),
      named({
        id: 'soon',
        title: 'Results',
        status: 'upcoming',
        impact: 'high',
        date: '2026-12-14',
        scenarios: [
          { result: 'Beat', pricing: 'Up.' },
          { result: 'Miss', pricing: 'Down.' },
        ],
      }),
      named({ id: 'far', title: 'Far day', status: 'upcoming', impact: 'high', date: '2026-12-20' }),
      named({
        id: 'tue',
        title: 'Filing',
        status: 'happened',
        impact: 'high',
        date: '2026-12-08',
        scenarios: [{ result: 'Stands', pricing: 'Relief.' }],
      }),
      named({
        id: 'mon',
        title: 'Old hike',
        status: 'happened',
        impact: 'high',
        date: '2026-12-07',
        scenarios: [{ result: 'Sticks', pricing: 'Heavy.' }],
      }),
      named({ id: 'closed', title: 'Closed story', status: 'happened', impact: 'high', date: '2026-12-09', scenarios: [] }),
      named({ id: 'med-old', title: 'Small probe', status: 'happened', impact: 'med', date: '2026-12-09' }),
      named({ id: 'open', title: 'Cybercab', status: 'upcoming', impact: 'high', date: '', symbol: 'TSLA' }),
    ],
    day,
  );
  assert.deepEqual(
    items.map((item) => item.title),
    ['Court ruling', 'Filing', 'Results'],
  );
  assert.equal(selectSessionLead(items, day)?.title, 'Results');
});

test('the lead is the high-impact item still ahead today', () => {
  const day = '2026-12-10';
  const items = selectSessionCatalysts(
    [
      named({
        id: 'hear',
        title: 'Hearing',
        status: 'upcoming',
        impact: 'high',
        date: day,
        scenarios: [
          { result: 'Quiet', pricing: 'Fades.' },
          { result: 'News', pricing: 'Gaps.' },
        ],
      }),
      named({
        id: 'file',
        title: 'Filing',
        status: 'happened',
        impact: 'high',
        date: '2026-12-09',
        scenarios: [{ result: 'Stands', pricing: 'Relief.' }],
      }),
    ],
    day,
  );
  assert.equal(selectSessionLead(items, day)?.title, 'Hearing');
});

test('a session read is kept and a missing one is left alone', () => {
  const prepared = prepareBrief(
    parseBrief({
      items: [],
      session: {
        date: '2026-12-10',
        read: 'The tape is heavy.',
        paths: [
          { result: 'It stays heavy', pricing: 'Growth names stay offered.' },
          { result: 'It fades', pricing: 'Growth names bounce.' },
        ],
      },
    }),
    [],
  );
  assert.equal(prepared.session?.date, '2026-12-10');
  assert.equal(prepareBrief(parseBrief({ items: [] }), []).session, undefined);
});

function named(overrides: Partial<Catalyst> & { symbol?: string } = {}) {
  const { symbol = 'NVDA', ...rest } = overrides;
  return { ...stored(rest), symbol };
}
