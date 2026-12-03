import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCrypto, matchCrypto } from '@/lib/crypto';
import { isSymbol } from '@/server/schemas';

test('bitcoin is a symbol, and another coin is not on the list', () => {
  assert.equal(isCrypto('BTC-USD'), true);
  assert.equal(isCrypto('ETH-USD'), false);
  assert.equal(isSymbol('BTC-USD'), true);
});

test('search finds bitcoin by name or ticker', () => {
  assert.deepEqual(
    matchCrypto('bitcoin').map((item) => item.symbol),
    ['BTC-USD'],
  );
  assert.deepEqual(
    matchCrypto('btc').map((item) => item.symbol),
    ['BTC-USD'],
  );
  assert.equal(matchCrypto('b').length, 0);
});
