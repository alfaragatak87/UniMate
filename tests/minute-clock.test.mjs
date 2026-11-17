import assert from 'node:assert/strict';
import test from 'node:test';
import { msUntilNextMinute } from '../src/hooks/useMinuteClock.js';

test('msUntilNextMinute: tepat di awal menit menunggu satu menit penuh ditambah padding', () => {
  assert.equal(msUntilNextMinute(new Date(2026, 10, 17, 10, 15, 0, 0)), 60_050);
});

test('msUntilNextMinute: menghitung sisa detik dan milidetik sampai batas menit', () => {
  assert.equal(msUntilNextMinute(new Date(2026, 10, 17, 10, 15, 30, 0)), 30_050);
  assert.equal(msUntilNextMinute(new Date(2026, 10, 17, 10, 15, 59, 900)), 150);
});

test('msUntilNextMinute: selalu positif dan tidak lebih dari satu menit ditambah padding', () => {
  for (let second = 0; second < 60; second += 7) {
    for (const millis of [0, 1, 499, 999]) {
      const wait = msUntilNextMinute(new Date(2026, 0, 1, 0, 0, second, millis));
      assert.ok(wait > 0 && wait <= 60_050, `detik ${second} ms ${millis} menghasilkan ${wait}`);
    }
  }
});
