import { repo } from '@/db';
import {
  breakLine,
  catalogFromApi,
  commissionPerLot,
  commissionRate,
  contractLabel,
  formatLeverage,
  ftmoDisplay,
  ftmoHash,
  holdingLine,
  matchFtmoCode,
  orderLimit,
  summarizeHours,
  swapRate,
  type FtmoCatalog,
  type FtmoPayload,
  type FtmoRow,
  type FtmoSpec,
} from '@/lib/ftmo';

const SOURCE = 'https://ftmo.com/wp-json/ftmo/symbols';
const TTL_MS = 30 * 60 * 1000;

type Cache = { at: number; catalog: FtmoCatalog };

let cache: Cache | null = null;

async function loadCatalog(): Promise<FtmoCatalog> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.catalog;
  try {
    const response = await fetch(SOURCE, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`FTMO symbols returned ${response.status}.`);
    const catalog = catalogFromApi(await response.json());
    if (catalog.symbols.length === 0) throw new Error('FTMO symbols came back empty.');
    cache = { at: Date.now(), catalog };
    return catalog;
  } catch (err) {
    if (cache) return cache.catalog;
    throw err;
  }
}

function lotNoun(spec: FtmoSpec): string {
  return spec.assetClass === 'Equities CFD' ? 'share' : 'lot';
}

function priceNote(symbol: string, price: number | null, spec: FtmoSpec): string | null {
  if (spec.swapType === 'points' && (price == null || price <= 0)) {
    return 'No watch price yet, so the nightly swap stays in FTMO points.';
  }
  if (symbol.endsWith('=F')) return 'Dollars use the futures price on the watch list.';
  return null;
}

function emptyRow(watchSymbol: string, watchName: string, price: number | null): FtmoRow {
  return {
    watchSymbol,
    watchName,
    price,
    listed: false,
    symbol: null,
    name: null,
    assetClass: null,
    href: null,
    hours: [],
    breaks: [],
    holding: null,
    commission: null,
    commissionPerLot: null,
    lotNoun: null,
    swapLong: null,
    swapShort: null,
    swapLongRaw: null,
    swapShortRaw: null,
    swapType: null,
    leverage: null,
    marginPercent: null,
    contract: null,
    orderLimit: null,
    priceNote: null,
    inactive: false,
  };
}

function listedRow(watchSymbol: string, watchName: string, price: number | null, spec: FtmoSpec, sessions: FtmoCatalog['sessions'][string]): FtmoRow {
  const hours = summarizeHours(sessions ?? []);
  return {
    watchSymbol,
    watchName,
    price,
    listed: true,
    symbol: ftmoDisplay(spec.displayCode || spec.code),
    name: spec.name,
    assetClass: spec.assetClass.replace(/ CFD$/, ''),
    href: `https://ftmo.com/en/symbols/#${ftmoHash(spec.code)}`,
    hours: hours.lines,
    breaks: hours.breaks.map(breakLine),
    holding: holdingLine(hours),
    commission: commissionRate(spec, price),
    commissionPerLot: commissionPerLot(spec, price),
    lotNoun: lotNoun(spec),
    swapLong: swapRate(spec.swapLong, spec, price),
    swapShort: swapRate(spec.swapShort, spec, price),
    swapLongRaw: spec.swapLong,
    swapShortRaw: spec.swapShort,
    swapType: spec.swapType,
    leverage: `${formatLeverage(spec.leverageStandard)} standard · ${formatLeverage(spec.leverageSwing)} swing`,
    marginPercent: spec.marginPercent,
    contract: contractLabel(spec),
    orderLimit: orderLimit(spec),
    priceNote: priceNote(watchSymbol, price, spec),
    inactive: !spec.active,
  };
}

export async function listFtmo(): Promise<FtmoPayload> {
  const tickers = repo.listTickers();
  const snapshots = new Map(repo.allSnapshots().map((snapshot) => [snapshot.tickerId, snapshot.price]));
  let catalog: FtmoCatalog | null = null;
  let error: string | null = null;
  let updatedAt: number | null = null;
  try {
    catalog = await loadCatalog();
    updatedAt = cache?.at ?? null;
  } catch (err) {
    error = err instanceof Error ? err.message : 'Could not load FTMO symbols.';
  }

  const codes = catalog?.symbols.map((spec) => spec.code) ?? [];
  const byCode = new Map(catalog?.symbols.map((spec) => [spec.code, spec]) ?? []);
  const rows = tickers.map((ticker) => {
    const price = snapshots.get(ticker.id) ?? null;
    if (!catalog) return emptyRow(ticker.symbol, ticker.name, price);
    const code = matchFtmoCode(ticker.symbol, codes);
    const spec = code ? byCode.get(code) : undefined;
    if (!spec) return emptyRow(ticker.symbol, ticker.name, price);
    return listedRow(ticker.symbol, ticker.name, price, spec, catalog.sessions[spec.code] ?? []);
  });

  return { updatedAt, error, rows };
}
