import { useEffect, useState } from 'react';

const MINUTE_MS = 60 * 1000;
// Jeda kecil setelah batas menit agar waktu yang dibaca sudah berganti menit (timer bisa terpicu sedikit lebih awal).
const BOUNDARY_PADDING_MS = 50;

// Milidetik sampai awal menit berikutnya (selalu > 0 dan <= 60.000 + padding).
export function msUntilNextMinute(date) {
  const sinceMinuteStart = date.getSeconds() * 1000 + date.getMilliseconds();
  return MINUTE_MS - sinceMinuteStart + BOUNDARY_PADDING_MS;
}

/*
 * Waktu sekarang yang diperbarui tepat di batas menit (bukan tiap detik, bukan 60 detik dari saat mount),
 * dan dihitung ulang saat tab kembali terlihat atau jendela difokuskan karena timer di latar belakang tertahan.
 */
export function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer = null;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, msUntilNextMinute(new Date()));
    };
    const resync = () => {
      if (document.visibilityState === 'hidden') return;
      setNow(new Date());
      schedule();
    };

    schedule();
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
    };
  }, []);

  return now;
}
