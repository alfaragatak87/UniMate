/*
 * Mengubah status kuota lokal (preferenceStatus.quota dari gateway) menjadi meter siap tampil.
 * Hanya batas yang benar-benar dilacak: permintaan per menit, token masukan per menit, dan permintaan per hari.
 * Angka bersifat hitungan lokal dari permintaan lewat UniMate, bukan sisa kuota resmi penyedia.
 */
export const USAGE_WARN_RATIO = 0.8;

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_SECONDS = 24 * 60 * 60;

const numberFormat = new Intl.NumberFormat('id-ID');
const clockFormat = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });

export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < MINUTE_MS) return 'kurang dari 1 menit';
  const hours = Math.floor(ms / HOUR_MS);
  const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS);
  if (hours === 0) return `${minutes} menit`;
  return minutes === 0 ? `${hours} jam` : `${hours} jam ${minutes} menit`;
}

// Sisa waktu sampai tengah malam di zona waktu kuota (hari kuota mengikuti zona itu, bukan zona perangkat).
export function msUntilNextQuotaDay(now, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(now));
    const value = type => Number(parts.find(part => part.type === type)?.value ?? 0);
    const elapsedSeconds = value('hour') * 3600 + value('minute') * 60 + value('second');
    return (DAY_SECONDS - elapsedSeconds) * SECOND_MS;
  } catch {
    return null;
  }
}

function toneFor(ratio) {
  if (ratio >= 1) return 'full';
  if (ratio >= USAGE_WARN_RATIO) return 'warn';
  return 'ok';
}

function createMeter({ id, label, used, limit, resetText, compactReset }) {
  const ratio = limit > 0 ? used / limit : 0;
  return Object.freeze({
    id,
    label,
    used,
    limit,
    ratio,
    percent: Math.min(100, Math.round(ratio * 100)),
    tone: toneFor(ratio),
    valueText: `${numberFormat.format(used)} / ${numberFormat.format(limit)}`,
    resetText,
    compactReset,
  });
}

export function buildUsageMeters(quota, now = Date.now()) {
  if (!quota?.limits || !quota?.locallyObserved) return [];
  const { limits, locallyObserved } = quota;

  const untilReset = msUntilNextQuotaDay(now, quota.periodTimezone);
  const dayReset = untilReset === null
    ? 'Direset setiap hari.'
    : `Direset dalam ${formatDuration(untilReset)} (sekitar pukul ${clockFormat.format(new Date(now + untilReset))} waktu perangkat).`;

  return Object.freeze([
    createMeter({
      id: 'requests-minute',
      label: 'Permintaan per menit',
      used: locallyObserved.requestsThisMinute,
      limit: limits.requestsPerMinute,
      resetText: 'Jendela 60 detik, kosong kembali bertahap.',
      compactReset: false,
    }),
    createMeter({
      id: 'tokens-minute',
      label: 'Token masukan per menit',
      used: locallyObserved.inputTokensThisMinute,
      limit: limits.inputTokensPerMinute,
      resetText: 'Jendela 60 detik, kosong kembali bertahap.',
      compactReset: false,
    }),
    createMeter({
      id: 'requests-day',
      label: 'Permintaan hari ini',
      used: locallyObserved.requestsToday,
      limit: limits.requestsPerDay,
      resetText: dayReset,
      compactReset: true,
    }),
  ]);
}

// Meter yang paling mendekati atau melewati batas; null bila belum ada yang mencapai ambang peringatan.
export function worstUsageMeter(meters) {
  const flagged = meters.filter(meter => meter.tone !== 'ok');
  if (flagged.length === 0) return null;
  return flagged.reduce((worst, meter) => (meter.ratio > worst.ratio ? meter : worst));
}
