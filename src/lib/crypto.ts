import type { SearchHit } from '@/lib/types';

/** Spot bitcoin in dollars. Yahoo prices it around the clock, with no API key. */
export const CRYPTO: { symbol: string; name: string; aliases: string[] }[] = [
  { symbol: 'BTC-USD', name: 'Bitcoin', aliases: ['bitcoin', 'btc', 'xbt'] },
];

export function isCrypto(symbol: string): boolean {
  return CRYPTO.some((item) => item.symbol === symbol);
}

export function matchCrypto(query: string): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  return CRYPTO.filter(
    (item) =>
      item.symbol.toLowerCase().includes(needle) ||
      item.name.toLowerCase().includes(needle) ||
      item.aliases.some((alias) => alias.startsWith(needle) || needle.startsWith(alias)),
  ).map((item) => ({ symbol: item.symbol, description: item.name, type: 'Crypto' }));
}
