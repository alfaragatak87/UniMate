import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUsageMeters,
  formatDuration,
  msUntilNextQuotaDay,
  worstUsageMeter,
} from '../src/services/aiUsageMeters.js';

function quota(observed = {}, limits = {}) {
  return {
    modelId: 'sintetis',
    verifiedAt: '2026-10-21',
    realtime: false,
    periodTimezone: 'America/Los_Angeles',
    limits: { requestsPerMinute: 10, inputTokensPerMinute: 250_000, requestsPerDay: 250, ...limits },
    locallyObserved: { requestsThisMinute: 0, inputTokensThisMinute: 0, requestsToday: 0, ...observed },
  };
}

// 2026-11-17T20:00:00Z = 12.00 PST (UTC-8), jadi 12 jam sampai tengah malam Pasifik.
const NOON_PACIFIC = Date.parse('2026-11-17T20:00:00Z');

test('tanpa data kuota tidak ada meter', () => {
  assert.deepEqual(buildUsageMeters(null), []);
  assert.deepEqual(buildUsageMeters({}), []);
});

test('meter memuat tiga batas asli dengan persen dan teks nilai', () => {
  const meters = buildUsageMeters(quota({ requestsThisMinute: 4, inputTokensThisMinute: 50_000, requestsToday: 100 }), NOON_PACIFIC);
  assert.deepEqual(meters.map(meter => meter.id), ['requests-minute', 'tokens-minute', 'requests-day']);
  assert.deepEqual(meters.map(meter => meter.percent), [40, 20, 40]);
  assert.equal(meters[0].valueText, '4 / 10');
  assert.ok(meters.every(meter => meter.tone === 'ok'));
});

test('ambang waspada 80 persen dan penuh 100 persen', () => {
  const meters = buildUsageMeters(quota({ requestsThisMinute: 8, requestsToday: 250, inputTokensThisMinute: 249_999 }), NOON_PACIFIC);
  assert.equal(meters[0].tone, 'warn');
  assert.equal(meters[1].tone, 'warn');
  assert.equal(meters[2].tone, 'full');
  assert.equal(meters[2].percent, 100);
});

test('pemakaian melebihi batas tetap dibatasi 100 persen untuk bilah', () => {
  const [meter] = buildUsageMeters(quota({ requestsThisMinute: 25 }), NOON_PACIFIC);
  assert.equal(meter.percent, 100);
  assert.equal(meter.tone, 'full');
});

test('batas nol tidak menghasilkan pembagian nol', () => {
  const [meter] = buildUsageMeters(quota({ requestsThisMinute: 3 }, { requestsPerMinute: 0 }), NOON_PACIFIC);
  assert.equal(meter.percent, 0);
  assert.equal(meter.tone, 'ok');
});

test('reset harian dihitung dari tengah malam zona waktu kuota', () => {
  assert.equal(msUntilNextQuotaDay(NOON_PACIFIC, 'America/Los_Angeles'), 12 * 60 * 60 * 1000);
  const meters = buildUsageMeters(quota(), NOON_PACIFIC);
  assert.match(meters[2].resetText, /^Direset dalam 12 jam \(sekitar pukul \d{2}[.:]\d{2} waktu perangkat\)\.$/u);
  assert.equal(meters[2].compactReset, true);
  assert.equal(meters[0].compactReset, false);
});

test('zona waktu tidak valid memakai teks reset umum tanpa galat', () => {
  assert.equal(msUntilNextQuotaDay(NOON_PACIFIC, 'Zona/Tidak-Ada'), null);
  const meters = buildUsageMeters({ ...quota(), periodTimezone: 'Zona/Tidak-Ada' }, NOON_PACIFIC);
  assert.equal(meters[2].resetText, 'Direset setiap hari.');
});

test('format durasi untuk menit, jam, dan sisa kurang dari semenit', () => {
  assert.equal(formatDuration(30_000), 'kurang dari 1 menit');
  assert.equal(formatDuration(45 * 60_000), '45 menit');
  assert.equal(formatDuration(2 * 3_600_000), '2 jam');
  assert.equal(formatDuration(5 * 3_600_000 + 12 * 60_000), '5 jam 12 menit');
  assert.equal(formatDuration(Number.NaN), 'kurang dari 1 menit');
});

test('meter terburuk dipilih dari yang melewati ambang, null bila semua aman', () => {
  const safe = buildUsageMeters(quota({ requestsThisMinute: 1 }), NOON_PACIFIC);
  assert.equal(worstUsageMeter(safe), null);

  const mixed = buildUsageMeters(quota({ requestsThisMinute: 9, requestsToday: 250 }), NOON_PACIFIC);
  assert.equal(worstUsageMeter(mixed).id, 'requests-day');
});
